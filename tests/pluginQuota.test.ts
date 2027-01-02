import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test';
import type { Mock } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import i18n from '@/i18n';
import { authFilesApi, normalizeAuthFilesResponse } from '@/services/api/authFiles';
import { resolveAuthFileQuotaType } from '@/features/authFiles/logic';
import {
  classifyQuotaFiles,
  filterEntriesBySearch,
  resolveQuotaProviderType,
} from '@/features/quota/logic';
import { QUOTA_ADAPTERS } from '@/features/quota/providers';
import { PluginQuotaBody } from '@/features/quota/providers/plugin/PluginQuotaBody';
import { QUOTA_CLASS_KEYS, bindQuotaClasses } from '@/features/quota/types';
import type { PluginListEntry, PluginListResponse, PluginQuotaState } from '@/types';
import { pluginsApi } from '@/services/api/plugins';
import { getQuotaCacheFileName, getQuotaCacheKey } from '@/utils/quota/identity';
import { apiClient } from '@/services/api/client';
import {
  BUILT_IN_QUOTA_PROVIDERS,
  buildAntigravityQuotaGroups,
  isPluginQuotaFile,
} from '@/utils/quota';
import { QUOTA_TAB_ORDER } from '@/features/quota/constants';
import {
  fetchPluginQuota,
  normalizePluginQuotaSummary,
  resetPluginQuotaRouteCache,
  resolveQuotaPluginId,
} from '@/features/quota/providers/plugin/data';

const quotaPlugin = (overrides: Partial<PluginListEntry> = {}): PluginListEntry => ({
  id: 'kiro-quota',
  path: '/plugins/kiro-quota',
  configured: true,
  registered: true,
  enabled: true,
  effectiveEnabled: true,
  supportsOAuth: false,
  supportsQuota: true,
  quotaProvider: 'kiro',
  logo: '',
  configFields: [],
  menus: [],
  metadata: null,
  ...overrides,
});

const pluginList = (plugins: PluginListEntry[]): PluginListResponse => ({
  pluginsEnabled: true,
  pluginsDir: 'plugins',
  plugins,
});

const classes = bindQuotaClasses(
  Object.fromEntries(QUOTA_CLASS_KEYS.map((key) => [key, key])),
  'test'
);
const renderQuota = (quota: PluginQuotaState) =>
  renderToStaticMarkup(createElement(PluginQuotaBody, { quota, classes }));

const magpieCredential = {
  name: 'shared.json',
  id: 'account-1.json',
  type: 'magpie-loomy',
  provider: 'magpie-loomy',
  magpie_instance: 'Package-Loomy',
  supports_quota: true,
  quota_provider: 'magpie-loomy',
  quota_plugin_id: 'Package-Loomy',
  auth_index: 'index-1',
};

describe('generic plugin quota', () => {
  let list: Mock<typeof pluginsApi.list>;
  beforeEach(() => {
    resetPluginQuotaRouteCache();
    list = spyOn(pluginsApi, 'list').mockResolvedValue(pluginList([quotaPlugin()]));
  });
  afterEach(() => {
    list.mockRestore();
    resetPluginQuotaRouteCache();
  });

  test('isolates duplicate names by native owner, child instance, account ID and quota index', () => {
    const { files } = normalizeAuthFilesResponse({
      files: [
        { name: 'shared.json', type: 'loomy', auth_index: 'index-1' },
        magpieCredential,
        { ...magpieCredential, id: 'account-2.json' },
        { ...magpieCredential, auth_index: 'index-2' },
        { ...magpieCredential, magpie_instance: 'Child-B', quota_plugin_id: 'Child-B' },
      ],
    });
    const entries = classifyQuotaFiles(files);
    expect(entries.map(({ type }) => type)).toEqual([
      'loomy',
      'plugin',
      'plugin',
      'plugin',
      'plugin',
    ]);
    const keys = files.map(getQuotaCacheKey);
    expect(new Set(keys).size).toBe(5);
    expect(keys.every((key) => getQuotaCacheFileName(key) === 'shared.json')).toBe(true);
    const [other] = filterEntriesBySearch(entries, 'child-b');
    expect(other.file.magpieInstance).toBe('Child-B');
    expect(resolveAuthFileQuotaType(other.file, 'loomy')).toBeNull();
    expect(resolveAuthFileQuotaType(other.file, 'magpie-loomy')).toBe('plugin');
    expect(resolveAuthFileQuotaType(entries[0].file, 'all')).toBe('loomy');
  });

  test('never probes a different plugin or native fallback when account ownership is unavailable', async () => {
    const post = spyOn(apiClient, 'post').mockResolvedValue({});
    try {
      for (const attrs of [
        { quota_plugin_id: 'Package' },
        { quota_provider: 'loomy' },
        { requires_sign_in: true },
        { disabled: true },
        { quota_plugin_id: undefined },
        { quota_plugin_id: undefined, magpie_instance: undefined },
        { provider: 'loomy', type: 'loomy', supports_quota: false },
      ]) {
        const [file] = normalizeAuthFilesResponse({
          files: [{ ...magpieCredential, ...attrs }],
        }).files;
        expect(resolveQuotaProviderType(file)).toBeNull();
        expect(resolveAuthFileQuotaType(file, 'all')).toBeNull();
        await expect(fetchPluginQuota(file, i18n.t)).rejects.toThrow(
          i18n.t('magpie_login.quota_unknown')
        );
      }
      expect(post).not.toHaveBeenCalled();
      expect(list).not.toHaveBeenCalled();
    } finally {
      post.mockRestore();
    }
  });

  test('renders observed and expiration instants without deriving a balance, but preserves actual zero', async () => {
    const [file] = normalizeAuthFilesResponse({ files: [magpieCredential] }).files;
    const at = Date.UTC(2031, 5, 7, 12);
    const summary = [
      { key: 'observed_at', label: 'Observed (Unix)', value: at, unit: 'ms' },
      { key: 'plan_until', label: 'Plan expires (Unix)', value: at + 60000, unit: 'ms' },
    ];
    const post = spyOn(apiClient, 'post')
      .mockResolvedValueOnce({
        subscription: { plan: '<img src=x>' },
        summary,
        groups: [{ buckets: [{ window: 'Unavailable', remainingFraction: null }] }],
      })
      .mockResolvedValueOnce({
        summary: [
          ...summary,
          { key: 'window_1_balance', label: 'Wallet', value: 0, unit: 'credits' },
          {
            key: 'window_1_reset_at',
            label: 'Wallet reset (Unix)',
            value: at + 120000,
            unit: 'ms',
          },
        ],
        groups: [{ buckets: [{ window: 'Spent', remainingFraction: 0 }] }],
      });
    try {
      const unknown = renderQuota({ status: 'success', ...(await fetchPluginQuota(file, i18n.t)) });
      expect(post.mock.calls[0]).toEqual([
        '/plugins/Package-Loomy/quota',
        { auth_index: 'index-1' },
      ]);
      expect(list).not.toHaveBeenCalled();
      expect(unknown).not.toContain('<img');
      expect(unknown).not.toContain('Unix');
      expect(unknown).toContain(new Date(at).toLocaleString(i18n.language));
      expect(unknown).toContain(new Date(at + 60000).toLocaleString(i18n.language));
      expect(unknown).toContain(i18n.t('magpie_login.quota_unknown'));
      expect(unknown).not.toContain(i18n.t('plugin_quota.remaining_percent', { percent: 0 }));
      const zero = renderQuota({ status: 'success', ...(await fetchPluginQuota(file, i18n.t)) });
      expect(zero).not.toContain(i18n.t('magpie_login.quota_unknown'));
      expect(zero).toContain('0 credits');
      expect(zero).toContain(new Date(at + 120000).toLocaleString(i18n.language));
      expect(zero).toContain(i18n.t('plugin_quota.remaining_percent', { percent: 0 }));
    } finally {
      post.mockRestore();
    }
  });

  test('requests the logical instance and stable auth ID, distinguishing empty from unavailable catalogs', async () => {
    const [file] = normalizeAuthFilesResponse({ files: [magpieCredential] }).files;
    const get = spyOn(apiClient, 'get')
      .mockResolvedValueOnce({ models: ['native/one'] })
      .mockResolvedValueOnce({ models: [] })
      .mockResolvedValueOnce({ models: [null] })
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error('catalog_unavailable'));
    try {
      const models = () =>
        authFilesApi.getModelsForAuthFile(file.name, file.magpieInstance, file.id);
      expect(await models()).toEqual([{ id: 'native/one' }]);
      expect(await models()).toEqual([]);
      await expect(models()).rejects.toThrow('Invalid model ID');
      await expect(models()).rejects.toThrow('Catalog unavailable');
      await expect(models()).rejects.toThrow('catalog_unavailable');
      await expect(
        authFilesApi.getModelsForAuthFile(file.name, file.magpieInstance)
      ).rejects.toThrow('Invalid account identity');
      expect(get.mock.calls).toEqual(
        Array(5).fill(['/plugins/Package-Loomy/accounts/account-1.json/models'])
      );
    } finally {
      get.mockRestore();
    }
  });

  test('keeps built-in quota cards when a plugin also advertises quota', () => {
    const builtIns = QUOTA_TAB_ORDER.filter((type) => type !== 'plugin');
    expect([...BUILT_IN_QUOTA_PROVIDERS].sort()).toEqual([...builtIns].sort());
    for (const type of builtIns) {
      for (const capability of [
        { quota_probe: { url: 'https://quota.example.test/usage' } },
        { quota_provider: type },
        {},
      ]) {
        const raw = {
          name: `${type}.json`,
          type,
          supports_quota: true,
          auth_index: '7',
          ...capability,
        };
        const file = normalizeAuthFilesResponse({ files: [raw] }).files[0];
        for (const candidate of [raw, file]) {
          expect(isPluginQuotaFile(candidate)).toBe(false);
          expect(resolveQuotaProviderType(candidate)).toBe(type);
          expect(resolveAuthFileQuotaType(candidate, 'all')).toBe(type);
          expect(resolveAuthFileQuotaType(candidate, type)).toBe(type);
          expect(resolveAuthFileQuotaType(candidate, 'plugin')).toBeNull();
        }
        expect(getQuotaCacheKey(file)).toBe(
          type === 'devin' ? `${type}.json${String.fromCharCode(0)}7` : `${type}.json`
        );
        expect(classifyQuotaFiles([file]).map((entry) => entry.type)).toEqual([type]);
      }
    }
  });

  test('routes advertised quotas for providers without a built-in card', async () => {
    const post = spyOn(apiClient, 'post').mockResolvedValue({});
    try {
      for (const capability of [
        { quota_probe: { url: 'https://quota.example.test/usage' } },
        { quota_provider: 'kiro' },
      ]) {
        post.mockClear();
        const raw = {
          name: 'kiro.json',
          type: 'kiro',
          supports_quota: true,
          auth_index: '7',
          ...capability,
        };
        const file = normalizeAuthFilesResponse({ files: [raw] }).files[0];
        for (const candidate of [raw, file]) {
          expect(resolveQuotaProviderType(candidate)).toBe('plugin');
          expect(resolveAuthFileQuotaType(candidate, 'all')).toBe('plugin');
          expect(resolveAuthFileQuotaType(candidate, 'kiro')).toBe('plugin');
          expect(resolveAuthFileQuotaType(candidate, 'plugin')).toBe('plugin');
          expect(resolveAuthFileQuotaType(candidate, 'unrelated')).toBeNull();
          expect(resolveAuthFileQuotaType(candidate, null)).toBeNull();
          expect(classifyQuotaFiles([{ ...candidate, disabled: true }])).toEqual([]);
        }
        const [entry] = classifyQuotaFiles([file]);
        const fetched = QUOTA_ADAPTERS[entry.type].fetchQuota(file, i18n.t);
        if (capability.quota_provider) {
          await fetched;
          expect(post.mock.calls).toEqual([['/plugins/kiro-quota/quota', { auth_index: '7' }]]);
        } else {
          await expect(fetched).rejects.toThrow(i18n.t('plugin_quota.probe_unsupported'));
          expect(post).not.toHaveBeenCalled();
        }
      }
      for (const supportsQuota of [undefined, false]) {
        const file = { name: 'kiro.json', type: 'kiro', supportsQuota };
        expect(resolveQuotaProviderType(file)).toBeNull();
        expect(resolveAuthFileQuotaType(file, 'all')).toBeNull();
      }
    } finally {
      post.mockRestore();
    }
  });

  test('normalizes the backend-selected quota plugin ID without changing its case', () => {
    for (const fields of [
      { quota_plugin_id: ' Healthy-Quota ' },
      { quotaPluginId: ' Healthy-Quota ' },
      { quota_plugin_id: ' Healthy-Quota ', quotaPluginId: 'wrong' },
    ]) {
      const [file] = normalizeAuthFilesResponse({
        files: [{ name: 'foo.json', ...fields }],
      }).files;
      expect(file.quotaPluginId).toBe('Healthy-Quota');
    }
    for (const value of [undefined, null, '', '  ', 42, {}]) {
      const [file] = normalizeAuthFilesResponse({
        files: [{ name: 'foo.json', quota_plugin_id: value }],
      }).files;
      expect(file.quotaPluginId).toBeUndefined();
    }
  });

  test('uses the host-selected plugin without discovery or a provider match', async () => {
    const post = spyOn(apiClient, 'post').mockResolvedValue({});
    list.mockRejectedValue(new Error('plugin discovery unavailable'));
    try {
      for (const quotaProvider of ['kiro', 'multi-provider-alias', undefined]) {
        const [file] = normalizeAuthFilesResponse({
          files: [
            {
              name: 'foo.json',
              type: 'foo',
              auth_index: '7',
              supports_quota: true,
              quota_provider: quotaProvider,
              quota_plugin_id: 'Healthy/Quota',
            },
          ],
        }).files;
        expect(resolveQuotaProviderType(file)).toBe('plugin');
        await fetchPluginQuota(file, i18n.t);
      }
      expect(list).not.toHaveBeenCalled();
      expect(post.mock.calls).toEqual(
        Array(3).fill(['/plugins/Healthy%2FQuota/quota', { auth_index: '7' }])
      );
    } finally {
      post.mockRestore();
    }
  });

  test('does not substitute another plugin when the selected plugin fails', async () => {
    const post = spyOn(apiClient, 'post').mockRejectedValue(new Error('plugin unavailable'));
    try {
      await expect(
        fetchPluginQuota(
          {
            name: 'foo.json',
            authIndex: '7',
            quotaProvider: 'kiro',
            quotaPluginId: 'selected',
          },
          i18n.t
        )
      ).rejects.toThrow('plugin unavailable');
      expect(post).toHaveBeenCalledTimes(1);
      expect(list).not.toHaveBeenCalled();
    } finally {
      post.mockRestore();
    }
  });

  test('does not advertise probe-only credentials from the new v8 response', () => {
    const [file] = normalizeAuthFilesResponse({
      files: [{ name: 'probe.json', type: 'custom', auth_index: '7' }],
    }).files;
    expect(isPluginQuotaFile(file)).toBe(false);
    expect(classifyQuotaFiles([file])).toEqual([]);
    expect(resolveAuthFileQuotaType(file, 'all')).toBeNull();
  });

  test('renders an empty state only without usable summary, subscription or buckets', async () => {
    const post = spyOn(apiClient, 'post');
    try {
      for (const payload of [
        {
          summary: [
            { key: 'balance', label: 'Balance', value: 42, format: 'currency', currency: 'USD' },
          ],
        },
        { summary: [{ key: 'balance', label: 'Balance', value: 0 }] },
        { subscription: { plan: 'Pro' } },
        { subscription: { tierName: 'Premium' } },
        { subscription: { tierId: 'team' } },
        {},
        { subscription: { plan: '  ' }, summary: [{ key: '', label: 'Invalid', value: 42 }] },
      ]) {
        post.mockResolvedValue(payload);
        const data = await fetchPluginQuota(
          { name: 'quota.json', authIndex: '7', quotaProvider: 'kiro' },
          i18n.t
        );
        const markup = renderQuota({ status: 'success', ...data });
        const hasData =
          data.summary.length > 0 || Object.values(data.subscription ?? {}).some(Boolean);
        expect(markup.includes(i18n.t('plugin_quota.empty_data'))).toBe(!hasData);
        for (const metric of data.summary) {
          expect(markup).toContain('>Balance</span>');
          expect(markup).toContain(metric.value === 42 ? '$42.00' : '>0</span>');
        }
      }
    } finally {
      post.mockRestore();
    }
  });

  test('uses readable bucket labels without changing their distinct cache IDs', async () => {
    const post = spyOn(apiClient, 'post').mockResolvedValue({
      groups: [
        {
          displayName: 'Kiro credits',
          buckets: [
            { window: 'monthly', description: ' Base credits ', remainingFraction: 0.8 },
            { window: 'monthly', description: 'Bonus credits', remainingFraction: 0.2 },
            { window: 'daily', description: ' ', remainingFraction: 0.5 },
            {
              window: 'weekly',
              displayName: 'Explicit label',
              description: 'Details',
              remainingFraction: 0,
            },
          ],
        },
      ],
    });
    try {
      const data = await fetchPluginQuota(
        { name: 'kiro.json', authIndex: '7', quotaProvider: 'kiro' },
        i18n.t
      );
      const buckets = data.groups[0].buckets;
      expect(buckets.find((bucket) => bucket.id === 'kiro-credits-monthly-1')?.label).toBe(
        'Base credits'
      );
      expect(buckets.find((bucket) => bucket.id === 'kiro-credits-monthly-2')?.label).toBe(
        'Bonus credits'
      );
      const markup = renderQuota({ status: 'success', ...data });
      for (const label of ['Base credits', 'Bonus credits', 'daily', 'Explicit label']) {
        expect(markup).toContain(`>${label}</span>`);
      }
      expect(markup).not.toContain('kiro-credits-monthly-');
      expect(markup).not.toContain(i18n.t('plugin_quota.empty_data'));
    } finally {
      post.mockRestore();
    }
  });

  test('accepts capability-only declarative quota probes', () => {
    expect(
      isPluginQuotaFile({ name: 'kiro-a.json', supportsQuota: true, quotaProvider: 'kiro' })
    ).toBe(true);
    expect(isPluginQuotaFile({ name: 'kiro-a.json', supportsQuota: true })).toBe(true);
    expect(getQuotaCacheKey({ name: 'kiro-a.json', supportsQuota: true, authIndex: '7' })).toBe(
      'kiro-a.json' + String.fromCharCode(0) + '7'
    );
  });

  test('keeps only typed, finite summary metrics', () => {
    expect(
      normalizePluginQuotaSummary([
        { key: 'credits_used', label: 'Credits used', value: 1740.28, unit: 'credits' },
        { key: 'charged', label: 'Charged', value: 29.61, format: 'currency', currency: 'USD' },
        { key: 'bad', label: 'Bad', value: Number.NaN },
        { key: '', label: 'Missing key', value: 1 },
      ])
    ).toEqual([
      {
        key: 'credits_used',
        label: 'Credits used',
        value: 1740.28,
        unit: 'credits',
        format: undefined,
        currency: undefined,
      },
      {
        key: 'charged',
        label: 'Charged',
        value: 29.61,
        unit: undefined,
        format: 'currency',
        currency: 'USD',
      },
    ]);
  });

  test('keeps buckets with the same window distinct when plugins omit bucket IDs', () => {
    const groups = buildAntigravityQuotaGroups({
      groups: [
        {
          displayName: 'Kiro credits',
          buckets: [
            { window: 'monthly', remainingFraction: 0.8 },
            { window: 'monthly', remainingFraction: 0.2 },
          ],
        },
      ],
    });

    expect(groups[0]?.buckets.map((bucket) => bucket.id)).toEqual([
      'kiro-credits-monthly-1',
      'kiro-credits-monthly-2',
    ]);
  });

  test('reports probe-only quotas as unsupported without calling removed v0 routes', async () => {
    const post = spyOn(apiClient, 'post').mockResolvedValue({});
    try {
      await expect(
        fetchPluginQuota({ name: 'kiro-a.json', supportsQuota: true, authIndex: '7' }, i18n.t)
      ).rejects.toThrow(i18n.t('plugin_quota.probe_unsupported'));
      expect(post).not.toHaveBeenCalled();
      expect(list).not.toHaveBeenCalled();
    } finally {
      post.mockRestore();
    }
  });

  test('requires an unambiguous legacy match and never guesses a Magpie child', () => {
    const plugins = [
      quotaPlugin({ id: 'unregistered', quotaProvider: 'kiro', registered: false }),
      quotaPlugin({ id: 'oauth-match', quotaProvider: 'other', oauthProvider: 'kiro' }),
      quotaPlugin({ id: 'kiro', quotaProvider: 'other-2' }),
      quotaPlugin({ id: 'quota-match', quotaProvider: 'kiro' }),
      quotaPlugin({ id: 'no-quota', quotaProvider: 'kiro', supportsQuota: false }),
    ];
    expect(resolveQuotaPluginId(plugins, ' Kiro ')).toBe('quota-match');
    expect(resolveQuotaPluginId(plugins.slice(0, 3), 'kiro')).toBe('kiro');
    expect(resolveQuotaPluginId(plugins.slice(0, 2), 'kiro')).toBe('oauth-match');
    expect(resolveQuotaPluginId(plugins, 'unknown')).toBeNull();
    expect(resolveQuotaPluginId([quotaPlugin({ id: 'only', quotaProvider: 'x' })], 'y')).toBeNull();
    expect(resolveQuotaPluginId([...plugins, quotaPlugin()], 'kiro')).toBeNull();
    expect(
      resolveQuotaPluginId([quotaPlugin({ quotaProvider: 'magpie-foo' })], 'magpie-foo')
    ).toBeNull();
    expect(
      resolveQuotaPluginId([quotaPlugin({ id: 'foo', quotaProvider: 'magpie-foo' })], 'foo')
    ).toBeNull();
    expect(resolveQuotaPluginId(plugins, '')).toBeNull();
  });

  test('shares the plugin list across credentials and reports a missing plugin', async () => {
    const post = spyOn(apiClient, 'post').mockResolvedValue({});
    try {
      await Promise.all(
        ['1', '2', '3'].map((authIndex) =>
          fetchPluginQuota(
            { name: `kiro-${authIndex}.json`, authIndex, quotaProvider: 'kiro' },
            i18n.t
          )
        )
      );
      expect(list).toHaveBeenCalledTimes(1);
      expect(post.mock.calls.map((call) => call[0])).toEqual(
        Array(3).fill('/plugins/kiro-quota/quota')
      );

      resetPluginQuotaRouteCache();
      list.mockResolvedValue(
        pluginList([quotaPlugin({ id: 'a', quotaProvider: 'a' }), quotaPlugin({ id: 'b' })])
      );
      post.mockClear();
      await expect(
        fetchPluginQuota({ name: 'z.json', authIndex: '9', quotaProvider: 'zed' }, i18n.t)
      ).rejects.toThrow(i18n.t('plugin_quota.plugin_not_found', { provider: 'zed' }));
      expect(post).not.toHaveBeenCalled();
    } finally {
      post.mockRestore();
    }
  });

  test('normalizes plugin quota capabilities from the plugin list', async () => {
    list.mockRestore();
    const get = spyOn(apiClient, 'get').mockResolvedValue({
      plugins: [
        { id: 'a', registered: true, supports_quota: true, quota_provider: ' Kiro ' },
        { id: 'b', registered: true },
      ],
    });
    try {
      const { plugins } = await pluginsApi.list();
      expect(
        plugins.map(({ supportsQuota, quotaProvider }) => ({ supportsQuota, quotaProvider }))
      ).toEqual([
        { supportsQuota: true, quotaProvider: 'kiro' },
        { supportsQuota: false, quotaProvider: undefined },
      ]);
    } finally {
      get.mockRestore();
    }
  });

  test('drops a failed plugin list so the next refresh retries', async () => {
    const post = spyOn(apiClient, 'post').mockResolvedValue({});
    try {
      list.mockRejectedValueOnce(new Error('offline'));
      const file = { name: 'kiro.json', authIndex: '7', quotaProvider: 'kiro' };
      await expect(fetchPluginQuota(file, i18n.t)).rejects.toThrow('offline');
      await fetchPluginQuota(file, i18n.t);
      expect(list).toHaveBeenCalledTimes(2);
      expect(post).toHaveBeenCalledTimes(1);
    } finally {
      post.mockRestore();
    }
  });
});
