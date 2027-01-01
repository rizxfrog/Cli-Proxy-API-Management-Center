import { describe, expect, spyOn, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { buildLoomyQuotaData } from '@/features/quota/providers/loomy/data';
import { LoomyQuotaBody } from '@/features/quota/providers/loomy/LoomyQuotaBody';
import { buildTimelineLane } from '@/features/quota/quotaTimelineModel';
import { bindQuotaClasses, QUOTA_CLASS_KEYS } from '@/features/quota/types';
import en from '@/i18n/locales/en.json';
import { apiClient } from '@/services/api/client';
import { loomyApi, parseLoomyQuotaPayload } from '@/services/api/loomy';

describe('loomy quota payload parsing', () => {
  test('normalizes a full payload', () => {
    expect(
      parseLoomyQuotaPayload({
        permanent: 15000,
        daily: 4992,
        total: 19992,
        daily_quota: 5000,
        daily_consumed: 8,
        daily_cycle_date: '2026-10-20',
      })
    ).toEqual({
      permanent: 15000,
      daily: 4992,
      total: 19992,
      daily_quota: 5000,
      daily_consumed: 8,
      daily_cycle_date: '2026-10-20',
    });
  });

  test('keeps the pools when the daily window is not reported', () => {
    expect(parseLoomyQuotaPayload({ permanent: 15000, daily: 4992, total: 19992 })).toEqual({
      permanent: 15000,
      daily: 4992,
      total: 19992,
      daily_quota: undefined,
      daily_consumed: undefined,
      daily_cycle_date: undefined,
    });
  });

  test('accepts either wallet alone, including a measured zero', () => {
    const daily = parseLoomyQuotaPayload({ daily: 0 });
    expect(daily?.daily).toBe(0);
    expect(daily?.permanent).toBeUndefined();
    const permanent = parseLoomyQuotaPayload({ permanent: 15000, daily: ' ' });
    expect(permanent?.total).toBe(15000);
    expect(permanent?.daily).toBeUndefined();
  });

  test('rejects a payload without a measured wallet', () => {
    expect(parseLoomyQuotaPayload({ total: 0, daily: null, permanent: 'bad' })).toBeNull();
    expect(parseLoomyQuotaPayload(null)).toBeNull();
    expect(parseLoomyQuotaPayload('nope')).toBeNull();
  });

  test('reads numeric strings', () => {
    expect(parseLoomyQuotaPayload({ permanent: '15000', daily: '4992', total: '19992' })).toEqual({
      permanent: 15000,
      daily: 4992,
      total: 19992,
      daily_quota: undefined,
      daily_consumed: undefined,
      daily_cycle_date: undefined,
    });
  });
});

describe('loomy quota view model', () => {
  test('carries the optional daily window through unchanged', () => {
    expect(
      buildLoomyQuotaData({
        permanent: 15000,
        daily: 4992,
        total: 19992,
        daily_quota: 5000,
        daily_consumed: 8,
        daily_cycle_date: '2026-10-20',
      })
    ).toEqual({
      permanent: 15000,
      daily: 4992,
      total: 19992,
      dailyQuota: 5000,
      dailyConsumed: 8,
      dailyCycleDate: '2026-10-20',
    });
  });

  test('omits absent daily fields instead of substituting zero', () => {
    const data = buildLoomyQuotaData({ permanent: 15000, daily: 4992, total: 19992 });
    expect(data.dailyQuota).toBeUndefined();
    expect(data.dailyConsumed).toBeUndefined();
    expect('dailyQuota' in data).toBe(false);
    expect('dailyConsumed' in data).toBe(false);
  });

  test('uses Beijing midnight and reports the remaining share, not the used share', () => {
    const payload = parseLoomyQuotaPayload({
      daily: 20,
      daily_consumed: 80,
      daily_quota: 100,
      daily_reset_at: '2027-01-01T16:00:00Z',
      observed_at: '2027-01-01T15:30:00Z',
      web_session_configured: false,
    });
    if (!payload) throw new Error('Missing wallet');
    const quota = { status: 'success' as const, ...buildLoomyQuotaData(payload) };
    expect(quota.webSessionConfigured).toBe(false);
    const input = { provider: 'loomy' as const, name: 'a', displayName: 'a', quota };
    expect(buildTimelineLane(input)).toMatchObject({
      periodHours: 24,
      anchorMs: Date.parse('2027-01-02T00:00:00+08:00'),
      remaining: 20,
    });
    const zeroCap = { ...quota, dailyQuota: 0 };
    expect(buildTimelineLane({ ...input, quota: zeroCap }).remaining).toBeNull();

    const classes = bindQuotaClasses(
      Object.fromEntries(QUOTA_CLASS_KEYS.map((key) => [key, key])),
      'loomyQuota.test'
    );
    const i18n = createInstance();
    i18n.init({ lng: 'en', resources: { en: { translation: en } } });
    const markup = renderToStaticMarkup(
      createElement(I18nextProvider, { i18n }, createElement(LoomyQuotaBody, { quota, classes }))
    );
    expect(markup).toContain('2027-01-02 00:00');
    expect(markup).toContain('2027-01-01 23:30');
    expect(markup).toContain('>Unknown<');
    expect(markup).toContain('>20<');
    expect(markup).toContain('>20%<');
    expect(markup).toContain('>80<');
    expect(markup).toContain('>100<');
  });
});

describe('Loomy account actions', () => {
  test('keeps check-in explicit and the web cookie out of check-in and quota requests', async () => {
    const client = apiClient.captureConnection();
    using capture = spyOn(apiClient, 'captureConnection').mockReturnValue(client);
    using get = spyOn(apiClient, 'get').mockResolvedValue({ permanent: 0, total: 0 });
    using post = spyOn(client, 'post')
      .mockResolvedValueOnce({ status: 'ok', web_session_configured: true })
      .mockResolvedValueOnce({ status: 'done', business_date: '2027-01-02' })
      .mockResolvedValueOnce({ status: 'ok', web_session_configured: false });
    await loomyApi.updateWebSession('a', 'synthetic');
    await loomyApi.fetchQuota('a');
    expect(get).toHaveBeenCalledWith('/loomy-quota', { params: { auth_index: 'a' } });
    expect(post).toHaveBeenCalledTimes(1);
    expect(await loomyApi.checkIn('a')).toBe('2027-01-02');
    await loomyApi.updateWebSession('a', '');
    expect(post.mock.calls).toEqual([
      ['/loomy-web-session', { auth_index: 'a', web_session: 'synthetic' }],
      ['/loomy-checkin', { auth_index: 'a' }],
      ['/loomy-web-session', { auth_index: 'a', web_session: '' }],
    ]);
  });

  test('does not announce a grant from an ambiguous success response', async () => {
    const client = apiClient.captureConnection();
    using capture = spyOn(apiClient, 'captureConnection').mockReturnValue(client);
    using post = spyOn(client, 'post').mockResolvedValue({ status: 'ok' });
    await expect(loomyApi.checkIn('a')).rejects.toThrow('invalid_checkin_response');
  });
});
