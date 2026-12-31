/**
 * CodeArts credits data layer.
 * React-free / SCSS-free -- consumed directly by tests.
 *
 * The balance comes from the proxy's dedicated /codearts-quota endpoint, which
 * signs the ledger, credit batch and free token pool requests.
 */

import type { TFunction } from 'i18next';
import type { AuthFileItem, CodeArtsQuotaRow, CodeArtsQuotaState } from '@/types';
import { codeArtsQuotaApi, type CodeArtsQuotaPayload } from '@/services/api/codeArtsQuota';
import { isCodeArtsFile, isDisabledAuthFile } from '@/utils/quota';
import { normalizeAuthIndex } from '@/utils/authIndex';
import type { QuotaProviderData } from '../types';

export type CodeArtsQuotaData = {
  plan: string | null;
  rows: CodeArtsQuotaRow[];
};

const statusOf = (error: unknown): number | undefined => {
  if (error && typeof error === 'object' && 'status' in error) {
    const status = (error as { status?: unknown }).status;
    return typeof status === 'number' ? status : undefined;
  }
  return undefined;
};

/** Credit packages break down the aggregate; only the gateway reports daily tokens. */
export function buildCodeArtsQuotaRows(
  payload: CodeArtsQuotaPayload,
  t: TFunction
): CodeArtsQuotaRow[] {
  const rows: CodeArtsQuotaRow[] = [];
  const end = payload.period_end || null;
  const start = payload.period_start;
  const periodHours = end && start && end > start ? (end - start) / 3600000 : null;
  const creditReset = payload.credit_reset_at || end;
  const packages = payload.packages ?? [];
  for (const pkg of packages) {
    if (pkg.kind === 'tokens') continue;
    rows.push({
      id: pkg.kind,
      label: t(`codearts_quota.${pkg.kind}`),
      used: pkg.used,
      total: pkg.total,
      resetAtMs: pkg.kind === 'basic' ? creditReset : null,
      expiringAmount: pkg.expiring_amount,
      lapseAtMs: pkg.expires_at,
      expiresAmount: pkg.expires_amount,
    });
  }

  const total = payload.total_quota ?? 0;
  if (payload.credits_known || total > 0) {
    const used =
      payload.total_balance !== undefined
        ? Math.max(0, total - payload.total_balance)
        : (payload.used_amount ?? 0);
    rows.push({
      id: 'total',
      label: t(
        payload.credits_known ? 'codearts_quota.total_credits' : 'codearts_quota.pool_tokens'
      ),
      used,
      total,
      expiringAmount: payload.expiring_amount,
      resetAtMs: payload.credits_known ? creditReset : payload.expire_time || null,
    });
  }

  let tokenIndex = 0;
  for (const pkg of packages) {
    if (pkg.kind !== 'tokens') continue;
    rows.push({
      id: `tokens-${tokenIndex++}`,
      label: t('codearts_quota.plan_tokens'),
      used: pkg.used,
      total: pkg.total,
      resetAtMs: end,
      periodHours,
    });
  }

  // Older servers mislabelled package statistics as a daily pool on ledger reads.
  const daily = payload.daily_token_limit ?? 0;
  if (daily > 0 && (!payload.credits_known || payload.daily_reset_at)) {
    rows.push({
      id: 'daily',
      label: t('codearts_quota.daily_tokens'),
      used: Math.max(0, Math.min(daily, payload.daily_tokens_used ?? 0)),
      total: daily,
      resetAtMs: payload.daily_reset_at || null,
      periodHours: 24,
    });
  }
  if (payload.monthly_token_limit && payload.monthly_token_limit > 0) {
    rows.push({
      id: 'monthly',
      label: t('codearts_quota.monthly_tokens'),
      used: payload.monthly_tokens_used ?? 0,
      total: payload.monthly_token_limit,
      resetAtMs: null,
    });
  }
  return rows;
}

const fetchCodeArtsQuota = async (file: AuthFileItem, t: TFunction): Promise<CodeArtsQuotaData> => {
  const rawAuthIndex = file['auth_index'] ?? file.authIndex;
  const authIndex = normalizeAuthIndex(rawAuthIndex);
  if (!authIndex) {
    throw new Error(t('codearts_quota.missing_auth_index'));
  }

  let payload: CodeArtsQuotaPayload;
  try {
    payload = await codeArtsQuotaApi.fetchQuota(authIndex);
  } catch (error: unknown) {
    const status = statusOf(error);
    if (status === 401 || status === 403) {
      const err = new Error(t('codearts_quota.invalid_credential')) as Error & { status?: number };
      err.status = status;
      throw err;
    }
    const message =
      error instanceof Error && error.message ? error.message : t('codearts_quota.quota_error');
    const err = new Error(message) as Error & { status?: number };
    err.status = status;
    throw err;
  }

  const rows = buildCodeArtsQuotaRows(payload, t);
  if (rows.length === 0) {
    throw new Error(t('codearts_quota.no_package'));
  }

  const plan = payload.package ?? payload.spec_code ?? null;
  return { plan, rows };
};

export const CODEARTS_CONFIG: QuotaProviderData<CodeArtsQuotaState, CodeArtsQuotaData> = {
  type: 'codearts',
  i18nPrefix: 'codearts_quota',
  filterFn: (file) => isCodeArtsFile(file) && !isDisabledAuthFile(file),
  fetchQuota: fetchCodeArtsQuota,
  storeSelector: (state) => state.codeArtsQuota,
  storeSetter: 'setCodeArtsQuota',
  buildLoadingState: () => ({ status: 'loading', rows: [], plan: null }),
  buildSuccessState: (data) => ({ status: 'success', rows: data.rows, plan: data.plan }),
  buildErrorState: (message, status) => ({
    status: 'error',
    rows: [],
    plan: null,
    error: message,
    errorStatus: status,
  }),
};
