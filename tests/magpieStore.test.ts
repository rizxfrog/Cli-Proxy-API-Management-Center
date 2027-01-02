import { afterEach, expect, spyOn, test } from 'bun:test';
import { createInstance } from 'i18next';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { MagpieCards, MagpieSources } from '@/features/plugins/components/MagpieStore';
import { MagpiePlanDetails } from '@/features/plugins/components/MagpiePlanDialog';
import {
  buildMagpieRows,
  filterMagpieRows,
  isExactMagpieVersion,
} from '@/features/plugins/magpieCatalog';
import type { MagpieStore } from '@/features/plugins/useMagpieStore';
import en from '@/i18n/locales/en.json';
import { apiClient } from '@/services/api/client';
import { captureMagpieStore } from '@/services/api/plugins';
import {
  normalizeMagpieCatalog,
  normalizeMagpieInstallation,
  normalizeMagpiePlan,
  type MagpieRequest,
} from '@/services/api/magpieStore';

const spies: Array<{ mockRestore(): void }> = [];
afterEach(() => {
  for (const spy of spies.splice(0)) spy.mockRestore();
});

function setup() {
  const client = apiClient.captureConnection();
  const capture = spyOn(apiClient, 'captureConnection').mockReturnValue(client);
  const get = spyOn(client, 'get').mockRejectedValue(new Error('Unexpected read'));
  const post = spyOn(client, 'post').mockRejectedValue(new Error('Unexpected write'));
  const put = spyOn(client, 'put').mockRejectedValue(new Error('Unexpected source edit'));
  const remove = spyOn(client, 'delete').mockRejectedValue(new Error('Unexpected uninstall'));
  spies.push(capture, get, post, put, remove);
  return { api: captureMagpieStore(), get, post, put, remove };
}

async function render(child: ReactElement) {
  const i18n = createInstance();
  await i18n.init({ lng: 'en', resources: { en: { translation: en } } });
  return renderToStaticMarkup(createElement(I18nextProvider, { i18n }, child));
}

const grant = {
  instance: 'js-example',
  source: 'community',
  package: '@org/example',
  providers: { test: 'magpie-demo' },
};
const entry = {
  package: grant.package,
  name: '<img src="untrusted">',
  kind: 'provider',
  latest: '1.10.0',
  summary: { en: '<a href="https://example.invalid">Hello</a>' },
  providers: ['test'],
};
const source = {
  id: grant.source,
  type: 'community',
  enabled: true,
  entries: [entry],
  stale: true,
  error: 'network',
  checked_at: '2026-01-01T00:00:00Z',
};
const release = {
  source: grant.source,
  package: grant.package,
  version: '1.9.0',
  origin: 'npm',
  integrity: 'sha512-archive',
  digest: 'old-digest',
  entry: 'index.js',
  providers: grant.providers,
  permissions: ['catalog'],
  dependencies: null,
  compatibility: 'unverified',
  platform: 'linux/amd64',
};
const installed = normalizeMagpieInstallation({
  instance: grant.instance,
  revision: 8,
  enabled: true,
  ready: true,
  current: release,
  previous: { ...release, version: '1.8.0', digest: 'previous-digest' },
});
const request: MagpieRequest = {
  action: 'update',
  source: grant.source,
  package: grant.package,
  instance: grant.instance,
  version: entry.latest,
};
const plan = {
  id: 'plan-123',
  approval: 'approval-for-test-only',
  action: 'update',
  instance: grant.instance,
  revision: 8,
  expires_at: '2099-10-10T10:10:10Z',
  current: release,
  next: {
    ...release,
    version: entry.latest,
    origin: 'dist',
    digest: 'review-tree-digest',
    dependencies: [{ package: 'dep', version: '1.1.0', integrity: 'sha512-dependency' }],
    permissions: ['catalog', 'accounts'],
  },
  conflicts: null,
  changes: ['+accounts', 'source_changed'],
};

function view(data: unknown, offline = false): MagpieStore {
  const catalog = normalizeMagpieCatalog(data);
  return {
    api: null,
    catalog,
    rows: buildMagpieRows(catalog, offline ? [installed] : []),
    catalogLoading: false,
    installationsLoading: false,
    catalogFailed: offline,
    installationsFailed: false,
    loadCatalog: async () => {
      throw new Error('Unexpected refresh');
    },
    loadInstallations: async () => {
      throw new Error('Unexpected refresh');
    },
  };
}

test('multiple grants and identically named packages do not transfer installed state across sources', () => {
  const catalog = normalizeMagpieCatalog({
    supported: true,
    sources: [source, { ...source, id: 'mirror' }],
    grants: [grant, { ...grant, instance: 'other' }, { ...grant, source: 'mirror' }],
  });
  const rows = buildMagpieRows(catalog, [installed]);
  expect(filterMagpieRows(rows, 'native', '')).toEqual([]);
  expect(filterMagpieRows(rows, 'installed', 'Magpie-Demo').map((row) => row.source)).toEqual([
    'community',
  ]);
  expect(filterMagpieRows(rows, 'updates', '').map((row) => row.grant?.instance)).toEqual([
    'js-example',
  ]);
  expect(filterMagpieRows(rows, 'notInstalled', 'js-example')).toMatchObject([
    { source: 'mirror', installed: false, update: false, target: { instance: 'js-example' } },
  ]);
  expect(filterMagpieRows(rows, 'magpie', 'other').map((row) => row.grant?.instance)).toEqual([
    'other',
  ]);
});

test.each([
  ['1.8.1', false],
  ['1.9.0-beta.2', false],
  ['1.9.0+build', false],
  ['1.10.0', true],
])('installed version 1.9.0 compared with %s', (latest, update) => {
  const catalog = normalizeMagpieCatalog({
    supported: true,
    grants: [grant],
    sources: [{ ...source, entries: [{ ...entry, latest }] }],
  });
  expect(buildMagpieRows(catalog, [installed])[0].update).toBe(update);
});

test('manual pin requires an exact npm version', () => {
  expect(isExactMagpieVersion('1.0.3-rc.1+build.2')).toBe(true);
  for (const value of ['latest', '^1.0.0', '1.2', 'v1.0.0', '1.2.03', 'https://example.invalid']) {
    expect(isExactMagpieVersion(value)).toBe(false);
  }
});

test('a disabled source and failed discovery leave local rollback and uninstall available', async () => {
  const store = view(
    { supported: true, grants: [grant], sources: [{ ...source, enabled: false }] },
    true
  );
  const html = await render(createElement(MagpieCards, { store, rows: store.rows }));
  expect(html).toContain('Roll back');
  expect(html).toContain('1.8.0');
  expect(html).toContain('Uninstall');
  expect(html).not.toContain('Pin version');
  expect(html).not.toContain('1.10.0');
  expect(buildMagpieRows(null, [installed])[0]).toMatchObject({
    installed: true,
    target: installed,
  });
});

test('the unconfigured deployment hint is distinct from unsupported builds and stale catalogs', async () => {
  const store = view({ supported: false, sources: null, grants: null });
  const empty = await render(createElement(MagpieSources, { store }));
  expect(empty).toContain('CLIPROXY_BUN_POLICY');
  expect(empty).not.toContain(en.magpie_runtime.unsupported);
  const stale = await render(
    createElement(MagpieSources, { store: view({ supported: true, sources: [source] }) })
  );
  expect(stale).toContain(en.magpie_store.stale);
  expect(stale).toContain('2026-01-01T00:00:00Z');
  expect(stale).toContain('network');
});

test('discovery alone cannot authorize an installation or load catalog HTML and links', async () => {
  const store = view({ supported: true, grants: null, sources: [source] });
  const html = await render(createElement(MagpieCards, { store, rows: store.rows }));
  expect(html).toContain(en.magpie_store.no_grant);
  expect(html).not.toContain('<button');
  expect(html).not.toContain('<img');
  expect(html).not.toContain('<a ');
  expect(html).toContain('&lt;img');
});

test('preview exposes exact artifact changes and local approval instructions, never the approval token', async () => {
  const preview = normalizeMagpiePlan(
    { ...plan, conflicts: ['local_approval_required', 'provider_in_use:magpie-demo'] },
    request
  );
  const html = await render(createElement(MagpiePlanDetails, { plan: preview }));
  for (const expected of [
    'npm',
    'dist',
    'sha512-dependency',
    'review-tree-digest',
    '+accounts',
    'provider_in_use:magpie-demo',
    'SHA-256',
    'digests',
    en.magpie_store.switch,
  ]) {
    expect(html).toContain(expected);
  }
  expect(html).not.toContain(plan.approval);
});

test('installed controls distinguish update, explicit pin and local rollback', async () => {
  const store = view({ supported: true, grants: [grant], sources: [source] });
  const rows = buildMagpieRows(store.catalog, [installed]);
  const html = await render(createElement(MagpieCards, { store, rows }));
  expect(html).toContain('Update · 1.10.0');
  expect(html).toContain(en.magpie_store.pin);
  expect(html).toContain('Roll back · 1.8.0');
  expect(html).toContain('Enabled: js-example');
  expect(html).not.toContain('>Install<');
});

test('rollback uses the installed snapshot, not a catalog version or an editable source', async () => {
  const { api, post } = setup();
  post.mockResolvedValueOnce({ ...plan, action: 'rollback', next: installed.previous });
  const rollback = await api.preview({ action: 'rollback', instance: installed.instance });
  expect(post.mock.calls[0][1]).toEqual({ action: 'rollback', instance: 'js-example' });
  expect(rollback.next.digest).toBe('previous-digest');
  expect(rollback.next.version).toBe('1.8.0');
});

test('an expired, conflicting, mismatched or cross-session preview cannot authorize an apply', async () => {
  const { api, post } = setup();
  post.mockResolvedValueOnce({ ...plan, expires_at: '2001-01-01T00:00:00Z' });
  await expect(api.apply(await api.preview(request))).rejects.toThrow();
  post.mockResolvedValueOnce({ ...plan, approval: '', conflicts: ['version_changed'] });
  await expect(api.apply(await api.preview(request))).rejects.toThrow();
  post.mockResolvedValueOnce({ ...plan, next: { ...plan.next, source: 'mirror' } });
  await expect(api.preview(request)).rejects.toThrow();
  post.mockResolvedValueOnce(plan);
  const preview = await api.preview(request);
  await expect(captureMagpieStore().apply(preview)).rejects.toThrow();
  expect(post.mock.calls.every(([path]) => path === '/magpie-store/plans')).toBe(true);
});

test('only the reviewed plan token is applied once; uninstall carries the installed revision', async () => {
  const { api, post, remove } = setup();
  post
    .mockResolvedValueOnce(plan)
    .mockResolvedValueOnce({ ...installed, revision: 9, current: plan.next });
  const preview = await api.preview(request);
  const result = await api.apply(preview);
  expect(result.current.origin).toBe('dist');
  await expect(api.apply(preview)).rejects.toThrow();
  expect(post.mock.calls.map(([path, body]) => [path, body])).toEqual([
    ['/magpie-store/plans', request],
    ['/magpie-store/plans/plan-123/apply', { approval: plan.approval }],
  ]);
  remove.mockResolvedValueOnce({ status: 'ok' });
  await api.uninstall(result);
  expect(remove).toHaveBeenCalledWith('/magpie-store/installations/js-example?revision=9');
});

test('manual discovery refresh and source control do not consult the native registry or send repository details', async () => {
  const { api, get, put } = setup();
  get.mockResolvedValueOnce({ supported: true, sources: [source], grants: [grant] });
  const catalog = await api.catalog(true);
  expect(get.mock.calls.map(([path]) => path)).toEqual(['/magpie-store/catalog?refresh=true']);
  await expect(api.setSourceEnabled('../other', false)).rejects.toThrow();
  put.mockResolvedValueOnce({ status: 'ok' });
  await api.setSourceEnabled(catalog.sources[0].id, false);
  expect(put.mock.calls).toEqual([['/magpie-store/sources/community', { enabled: false }]]);
});

test('late catalog reads and pending mutations are invalid after a connection switches away and back', async () => {
  const config = { apiBase: 'https://store.invalid', managementKey: 'test' };
  apiClient.setConfig(config);
  try {
    const { api, get, post, remove, put } = setup();
    post.mockResolvedValueOnce(plan);
    const preview = await api.preview(request);
    get.mockImplementationOnce(async () => {
      apiClient.setConfig({ ...config, managementKey: 'replacement' });
      apiClient.setConfig(config);
      return { supported: true, sources: [source], grants: [grant] };
    });
    await expect(api.catalog()).rejects.toMatchObject({ name: 'AbortError' });
    await expect(api.apply(preview)).rejects.toMatchObject({ name: 'AbortError' });
    await expect(api.uninstall(installed)).rejects.toMatchObject({ name: 'AbortError' });
    await expect(api.setSourceEnabled('community', false)).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(post).toHaveBeenCalledTimes(1);
    expect(remove).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
  } finally {
    apiClient.setConfig({ apiBase: '', managementKey: '' });
  }
});
