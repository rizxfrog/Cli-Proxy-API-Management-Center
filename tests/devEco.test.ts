import { afterEach, describe, expect, spyOn, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { createInstance } from 'i18next';
import { resolveAuthFileQuotaType } from '@/features/authFiles/logic';
import { OAuthFlowDialog } from '@/features/oauth/components/OAuthFlowDialog';
import type { ProviderFlowState } from '@/features/oauth/hooks/useOAuthFlows';
import { OAUTH_PROVIDERS, supportsManualCallback } from '@/features/oauth/providers';
import { classifyQuotaFiles, filterEntriesByTab } from '@/features/quota/logic';
import { DEVECO_CONFIG } from '@/features/quota/providers/deveco/data';
import { DevEcoQuotaBody } from '@/features/quota/providers/deveco/DevEcoQuotaBody';
import { buildTimelineLane } from '@/features/quota/quotaTimelineModel';
import { nextRecoveryMs } from '@/features/quota/resetSchedule';
import { QUOTA_CLASS_KEYS, bindQuotaClasses } from '@/features/quota/types';
import en from '@/i18n/locales/en.json';
import { apiClient } from '@/services/api/client';
import { parseDevEcoQuota } from '@/services/api/devEcoQuota';
import { oauthApi } from '@/services/api/oauth';
import type { DevEcoQuotaState } from '@/types';

const i18n = createInstance();
await i18n.init({ lng: 'en', resources: { en: { translation: en } } });
const classes = bindQuotaClasses(Object.fromEntries(QUOTA_CLASS_KEYS.map((k) => [k, k])), 'test');
const render = (child: React.ReactElement) =>
  renderToStaticMarkup(createElement(I18nextProvider, { i18n }, child));
const renderQuota = (quota: DevEcoQuotaState) => render(createElement(DevEcoQuotaBody, { quota, classes }));
const authFile = { name: 'test.json', type: 'deveco', authIndex: 'file-id', supportsQuota: true };
const snapshot = (windows: unknown[]) => ({
  provider: 'deveco',
  observed_at: '2026-08-01T00:00:00Z',
  windows,
});

const originalGet = apiClient.get;
const originalPost = apiClient.post;
afterEach(() => {
  apiClient.get = originalGet;
  apiClient.post = originalPost;
});

function dialog(state: ProviderFlowState) {
  const card = OAUTH_PROVIDERS.find((item) => item.id === 'deveco')!;
  const noop = () => {};
  return render(
    createElement(OAuthFlowDialog, {
      providerId: card.id,
      open: true,
      heading: { title: i18n.t(card.titleKey), caption: en.auth_login.method_browser, icon: '' },
      text: (suffix: string) => i18n.t(`auth_login.deveco_${suffix}`),
      state,
      supportsCallback: supportsManualCallback(card),
      onDevEcoLogin: noop,
      onStart: noop,
      onCancel: noop,
      onCallbackChange: noop,
      onCallbackSubmit: noop,
      onViewAuthFiles: noop,
      onClose: noop,
    })
  );
}

describe('DevEco Code login', () => {
  test('both sign-in methods require consent and the JWT stays masked', () => {
    const markup = dialog({});
    expect(markup).toContain('account suspension');
    expect(markup).toContain('product agreements');
    expect(markup).toContain('type="checkbox"');
    expect(markup).toContain('type="password"');
    expect(markup).toMatch(/<button[^>]*disabled[^>]*>Start browser sign-in/);
    expect(markup).toMatch(/<button[^>]*disabled[^>]*>Sign in with JWT/);
  });

  test('waiting for loopback offers cancellation and no pasted callback', () => {
    const markup = dialog({ status: 'waiting', url: 'https://example.invalid/login', state: 's' });
    expect(markup).toContain('127.0.0.1');
    expect(markup).toContain(en.auth_login.deveco_oauth_cancel);
    expect(markup).not.toContain('<input');
    expect(markup).not.toContain('auth_login.');
    expect(dialog({ status: 'waiting', jwtSubmitting: true })).toContain('Checking JWT');
  });

  test('uses generic OAuth status and a separate body-only JWT request', async () => {
    const get = spyOn(apiClient, 'get')
      .mockResolvedValueOnce({ url: 'https://example.invalid/login', state: 's' })
      .mockResolvedValueOnce({ status: 'wait' });
    const post = spyOn(apiClient, 'post').mockResolvedValueOnce({ status: 'ok' });
    const signal = new AbortController().signal;
    const start = await oauthApi.startAuth('deveco', signal);
    expect(get).toHaveBeenCalledWith('/oauth/auth-url', { params: { provider: 'deveco' }, signal });
    await oauthApi.getAuthStatus(start.state!, signal);
    expect(get).toHaveBeenCalledWith('/oauth/status', { params: { state: 's' }, signal });
    await oauthApi.loginDevEco(' synthetic.jwt.input ', signal);
    expect(post).toHaveBeenCalledWith('/deveco-login', { jwt: 'synthetic.jwt.input' }, { signal });
  });
});

describe('DevEco quota', () => {
  test('both pages use the native provider, not a plugin or a disabled file', () => {
    expect(resolveAuthFileQuotaType(authFile, 'all')).toBe('deveco');
    expect(resolveAuthFileQuotaType(authFile, 'codearts')).toBeNull();
    const entries = classifyQuotaFiles([authFile, { ...authFile, name: 'off', disabled: true }]);
    expect(filterEntriesByTab(entries, 'deveco')).toEqual([{ file: authFile, type: 'deveco' }]);
  });

  test('a balance without a total is not a percentage or a zero limit', async () => {
    const get = spyOn(apiClient, 'get').mockResolvedValueOnce(
      snapshot([{ name: 'Credits', unit: 'credits', balance: 7.125 }])
    );
    const data = await DEVECO_CONFIG.fetchQuota(authFile, i18n.t);
    expect(get).toHaveBeenCalledWith('/deveco-quota', { params: { auth_index: 'file-id' } });
    const markup = renderQuota(DEVECO_CONFIG.buildSuccessState(data));
    expect(markup).toContain('Credit balance');
    expect(markup).toContain('7.125');
    expect(markup).toContain('Checked:');
    expect(markup).not.toContain('%');
    expect(markup).not.toContain('Used:');
  });

  test('credit meters use the reported balance rather than treating usage as remaining', () => {
    const data = parseDevEcoQuota(snapshot([
      { name: 'Credits', unit: 'credits', balance: 12, used: 28, total: 40 },
    ]))!;
    const markup = renderQuota(DEVECO_CONFIG.buildSuccessState(data));
    expect(markup).toContain('Used: 28 / 40');
    expect(markup).toContain('width:30%');
    expect(markup).not.toContain('width:70%');
  });

  test('missing auth index prevents dispatch and HTTP failures retain status', async () => {
    const failure = Object.assign(new Error('Denied'), { status: 403 });
    const get = spyOn(apiClient, 'get').mockRejectedValue(failure);
    await expect(DEVECO_CONFIG.fetchQuota({ ...authFile, authIndex: '' }, i18n.t))
      .rejects.toThrow(en.deveco_quota.missing_auth_index);
    expect(get).not.toHaveBeenCalled();
    await expect(DEVECO_CONFIG.fetchQuota(authFile, i18n.t)).rejects.toMatchObject({ status: 403 });
  });

  test('token windows show used amounts, remaining percentages, and real reset instants', () => {
    const data = parseDevEcoQuota(snapshot([
      { name: 'Hourly', unit: 'tokens', used: 7, total: 10, resets_at: '2026-08-01T09:00:00+08:00' },
      { name: 'Weekly', unit: 'tokens', used: 21, total: 100, resets_at: '2026-08-03T00:00:00Z' },
      { name: 'Monthly', unit: 'tokens', used: 44, total: 500 },
    ]))!;
    const quota = DEVECO_CONFIG.buildSuccessState(data);
    const markup = renderQuota(quota);
    expect(markup).toContain('Used: 7 / 10');
    expect(markup).toContain('30%');
    expect(markup).toContain('Weekly tokens');
    expect(markup).toContain('Monthly tokens');
    const reset = Date.parse('2026-08-01T01:00:00Z');
    expect(nextRecoveryMs('deveco', quota, data.observedAtMs)).toBe(reset);
    expect(buildTimelineLane({
      name: 'demo', displayName: 'Demo', provider: 'deveco', quota, maxPeriodHours: 24,
    })).toMatchObject({ anchorMs: reset, remaining: 30 });
  });

  test('missing observations stay unavailable; zero credits remain measurable', () => {
    expect(parseDevEcoQuota(snapshot([]))).toBeNull();
    expect(parseDevEcoQuota(snapshot([{ name: 'Credits', unit: 'credits' }]))).toBeNull();
    expect(parseDevEcoQuota(snapshot([{ name: 'Weekly', unit: 'tokens', total: 42 }]))).toBeNull();
    const quota = parseDevEcoQuota(snapshot([{ name: 'Credits', unit: 'credits', balance: 0 }]));
    expect(quota?.rows[0]).toMatchObject({ balance: 0 });
  });
});
