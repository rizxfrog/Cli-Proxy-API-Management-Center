import { describe, expect, test } from 'bun:test';
import { createInstance } from 'i18next';
import { buildCodeArtsQuotaRows, CODEARTS_CONFIG } from '@/features/quota/providers/codearts/data';
import { parseCodeArtsQuotaPayload } from '@/services/api/codeArtsQuota';
import { QUOTA_ADAPTERS } from '@/features/quota/providers';
import { resolveQuotaProviderType } from '@/features/quota/logic';
import { QUOTA_TAB_ORDER } from '@/features/quota/constants';
import { buildTimelineLane } from '@/features/quota/quotaTimelineModel';
import { collectQuotaRowInstants } from '@/features/quota/resetSchedule';
import { getAuthFileIcon, getTypeLabel } from '@/features/authFiles/constants';
import en from '@/i18n/locales/en.json';
import zhCN from '@/i18n/locales/zh-CN.json';
import zhTW from '@/i18n/locales/zh-TW.json';
import ru from '@/i18n/locales/ru.json';
import type { AuthFileItem } from '@/types';

const t = (() => {
  const instance = createInstance();
  instance.init({ lng: 'en', resources: { en: { translation: en } } });
  return instance.t.bind(instance);
})();

/** Shape captured from GET /v0/management/codearts-quota. */
const payload = () => ({
  channel: 'codearts',
  total_quota: 10000000,
  total_balance: 9998929,
  used_amount: 1071,
  daily_token_limit: 10000000,
  daily_tokens_used: 1071,
  monthly_token_limit: 0,
  monthly_tokens_used: 1071,
  expire_time: 0,
});

describe('parseCodeArtsQuotaPayload', () => {
  test('reads the aggregate balance and windows', () => {
    const parsed = parseCodeArtsQuotaPayload(payload());
    expect(parsed?.total_quota).toBe(10000000);
    expect(parsed?.total_balance).toBe(9998929);
    expect(parsed?.used_amount).toBe(1071);
    expect(parsed?.daily_token_limit).toBe(10000000);
    expect(parsed?.monthly_token_limit).toBe(0);
  });

  test('rejects a payload with neither quota nor balance', () => {
    expect(parseCodeArtsQuotaPayload(null)).toBeNull();
    expect(parseCodeArtsQuotaPayload({})).toBeNull();
    expect(parseCodeArtsQuotaPayload({ channel: 'codearts' })).toBeNull();
  });

  test('tolerates numeric strings from the wire', () => {
    const parsed = parseCodeArtsQuotaPayload({ total_quota: '100', total_balance: '42' });
    expect(parsed?.total_quota).toBe(100);
    expect(parsed?.total_balance).toBe(42);
  });
});

describe('buildCodeArtsQuotaRows', () => {
  test('does not present legacy credit-plan chat statistics as a daily allowance', () => {
    for (const daily_tokens_used of [70611027, 46037827]) {
      const rows = buildCodeArtsQuotaRows(
        {
          credits_known: true,
          total_quota: 50,
          total_balance: 18,
          used_amount: 90,
          daily_tokens_used,
          daily_token_limit: 1,
        },
        t
      );
      expect(rows).toMatchObject([{ id: 'total', used: 32, total: 50 }]);
      expect(rows).toHaveLength(1);
    }
  });

  test('distinguishes credit expiry from resets and projects the real daily window', () => {
    const reset = Date.parse('2027-01-01T00:00:00+08:00');
    const parsed = parseCodeArtsQuotaPayload({
      credits_known: true,
      total_quota: 50,
      total_balance: '18.25',
      credit_reset_at: reset + 86400000,
      packages: [
        { kind: 'basic', total: 20, used: 10 },
        { kind: 'bonus', total: 30, used: 21.75, expires_at: reset - 10, expires_amount: 8.25 },
        { kind: 'ondemand', total: 10, used: 0, expiring_amount: 5 },
      ],
      daily_token_limit: 1000,
      daily_tokens_used: 1400,
      daily_reset_at: reset,
    });
    const rows = buildCodeArtsQuotaRows(parsed!, t);
    expect(rows.map((row) => row.id)).toEqual(['basic', 'bonus', 'ondemand', 'total', 'daily']);
    expect(rows[1]).toMatchObject({ lapseAtMs: reset - 10, expiresAmount: 8.25, resetAtMs: null });
    expect(rows[2].expiringAmount).toBe(5);
    expect(rows[3]).toMatchObject({ used: 31.75, resetAtMs: reset + 86400000 });
    expect(rows[4]).toMatchObject({ used: 1000, total: 1000, resetAtMs: reset });
    const quota = { status: 'success', rows };
    expect(collectQuotaRowInstants('codearts', quota).map((item) => item.rowId)).toEqual([
      'basic',
      'total',
      'daily',
    ]);
    expect(
      buildTimelineLane({ name: 'a', displayName: 'a', provider: 'codearts', quota })
    ).toMatchObject({ anchorMs: reset, periodHours: 24, remaining: 0 });
  });

  test('shows token-only plans for the subscription period without inventing credits', () => {
    const start = Date.parse('2026-11-01T00:00:00+08:00');
    const end = start + 30 * 86400000;
    const parsed = parseCodeArtsQuotaPayload({
      period_start: start,
      period_end: end,
      packages: [{ kind: 'tokens', total: '5000000', used: 250000 }],
    });
    expect(buildCodeArtsQuotaRows(parsed!, t)).toEqual([
      {
        id: 'tokens-0',
        label: 'Plan tokens',
        used: 250000,
        total: 5000000,
        resetAtMs: end,
        periodHours: 720,
      },
    ]);
  });
  test('emits aggregate and daily rows, skipping the unlimited monthly window', () => {
    const rows = buildCodeArtsQuotaRows(payload() as never, t);
    const ids = rows.map((row) => row.id);
    // monthly_token_limit is 0 (unlimited) and must not produce a row.
    expect(ids).toEqual(['total', 'daily']);
    const total = rows[0];
    expect(total.used).toBe(1071);
    expect(total.total).toBe(10000000);
  });

  test('derives used from the balance when used_amount is absent', () => {
    const p = { total_quota: 1000, total_balance: 250 } as never;
    const rows = buildCodeArtsQuotaRows(p, t);
    expect(rows[0].used).toBe(750);
  });

  test('keeps an expire_time on the aggregate row only when positive', () => {
    const withExpiry = buildCodeArtsQuotaRows(
      { ...payload(), expire_time: 1800000000000 } as never,
      t
    );
    expect(withExpiry[0].resetAtMs).toBe(1800000000000);
    const noExpiry = buildCodeArtsQuotaRows(payload() as never, t);
    expect(noExpiry[0].resetAtMs).toBeNull();
  });
});

describe('CodeArts quota wiring', () => {
  test('registers an adapter and tab order entry', () => {
    expect(QUOTA_ADAPTERS.codearts).toBeDefined();
    expect(QUOTA_TAB_ORDER).toContain('codearts');
    expect(CODEARTS_CONFIG.storeSetter).toBe('setCodeArtsQuota');
  });

  test('classifies a codearts auth file as a quota entry', () => {
    const file = { name: 'codearts-x.json', type: 'codearts' } as unknown as AuthFileItem;
    expect(resolveQuotaProviderType(file)).toBe('codearts');
  });

  test('does not classify a disabled codearts file', () => {
    const file = {
      name: 'codearts-x.json',
      type: 'codearts',
      disabled: true,
    } as unknown as AuthFileItem;
    expect(resolveQuotaProviderType(file)).toBeNull();
  });

  test('resolves the tab label and icon', () => {
    expect(getTypeLabel(t, 'codearts')).toBe('CodeArts (Huawei)');
    expect(getAuthFileIcon('codearts', 'light')).toBeTruthy();
  });

  test('translates the quota strings in all four locales', () => {
    const keys = [
      'title',
      'empty_title',
      'empty_desc',
      'loading',
      'invalid_credential',
      'no_package',
      'plan_label',
      'basic',
      'bonus',
      'ondemand',
      'plan_tokens',
      'pool_tokens',
      'expiring',
      'expires_at',
      'resets',
      'total_credits',
      'daily_tokens',
      'monthly_tokens',
    ];
    for (const locale of [en, zhCN, zhTW, ru]) {
      for (const key of keys) {
        expect((locale.codearts_quota as Record<string, string>)[key]?.trim()).toBeTruthy();
      }
    }
  });
});

describe('credit ledger reads', () => {
  /**
   * Captured from the live account on 2026-11-10: the Trial package has a
   * credit ledger, and every bucket is zero because nothing has been granted.
   * That is a real answer, not a failed read.
   */
  const zeroLedger = () => ({
    channel: '',
    total_quota: 0,
    total_balance: 0,
    used_amount: 0,
    daily_token_limit: 1,
    daily_tokens_used: 0,
    monthly_token_limit: 0,
    monthly_tokens_used: 0,
    expire_time: 0,
    credits_known: true,
    package: 'Trial',
    spec_code: 'codearts.agent.individual.trial',
  });

  test('keeps an all-zero ledger instead of discarding it', () => {
    const parsed = parseCodeArtsQuotaPayload(zeroLedger());
    expect(parsed).not.toBeNull();
    expect(parsed?.credits_known).toBe(true);
    expect(parsed?.package).toBe('Trial');
  });

  test('still rejects a body that proves nothing', () => {
    expect(parseCodeArtsQuotaPayload({ channel: 'codearts' })).toBeNull();
    expect(parseCodeArtsQuotaPayload({ channel: 'codearts', credits_known: false })).toBeNull();
  });

  test('renders a zero-credit package as a real row rather than an empty page', () => {
    const rows = buildCodeArtsQuotaRows(zeroLedger() as never, t);
    const total = rows.find((row) => row.id === 'total');
    expect(total).toBeDefined();
    expect(total?.total).toBe(0);
    expect(total?.used).toBe(0);
  });

  test('names the subscription the credits belong to', () => {
    const parsed = parseCodeArtsQuotaPayload(zeroLedger());
    expect(parsed?.spec_code).toBe('codearts.agent.individual.trial');
  });

  test('keeps the generic billing label when the ledger did not answer', () => {
    const parsed = parseCodeArtsQuotaPayload({
      total_quota: 100,
      total_balance: 40,
    });
    expect(parsed?.package).toBeUndefined();
    expect(parsed?.credits_known).toBe(false);
  });
});
