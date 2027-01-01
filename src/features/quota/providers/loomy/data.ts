/** Read-only wallet observations. A quota refresh never performs a check-in. */

import type { TFunction } from 'i18next';
import type { AuthFileItem, LoomyQuotaState } from '@/types';
import { loomyApi, type LoomyQuotaPayload } from '@/services/api/loomy';
import { isLoomyFile, isDisabledAuthFile, parseIsoToMs } from '@/utils/quota';
import { normalizeAuthIndex } from '@/utils/authIndex';
import type { QuotaProviderData } from '../types';

export type LoomyQuotaData = Omit<LoomyQuotaState, 'status' | 'error' | 'errorStatus'>;

/**
 * Map the management payload to the view model.
 *
 * The daily-window fields are carried through only when present; substituting
 * zero would claim a measured cap and a measured consumption that were never
 * reported.
 */
export function buildLoomyQuotaData(payload: LoomyQuotaPayload): LoomyQuotaData {
  return {
    permanent: payload.permanent,
    daily: payload.daily,
    total: payload.total,
    ...(payload.daily_quota === undefined ? {} : { dailyQuota: payload.daily_quota }),
    ...(payload.daily_consumed === undefined ? {} : { dailyConsumed: payload.daily_consumed }),
    ...(payload.daily_cycle_date ? { dailyCycleDate: payload.daily_cycle_date } : {}),
    dailyResetAtMs: parseIsoToMs(payload.daily_reset_at) ?? undefined,
    observedAtMs: parseIsoToMs(payload.observed_at) ?? undefined,
    webSessionConfigured: payload.web_session_configured,
  };
}

const statusOf = (error: unknown): number | undefined => {
  if (error && typeof error === 'object' && 'status' in error) {
    const status: unknown = error.status;
    return typeof status === 'number' ? status : undefined;
  }
  return undefined;
};

const fetchLoomyQuota = async (file: AuthFileItem, t: TFunction): Promise<LoomyQuotaData> => {
  const rawAuthIndex = file['auth_index'] ?? file.authIndex;
  const authIndex = normalizeAuthIndex(rawAuthIndex);
  if (!authIndex) {
    throw new Error(t('loomy_quota.missing_auth_index'));
  }

  try {
    return buildLoomyQuotaData(await loomyApi.fetchQuota(authIndex));
  } catch (error: unknown) {
    const status = statusOf(error);
    if (status === 401 || status === 403) {
      const err = new Error(t('loomy_quota.invalid_credential')) as Error & { status?: number };
      err.status = status;
      throw err;
    }
    const message =
      error instanceof Error && error.message ? error.message : t('loomy_quota.quota_error');
    const err = new Error(message) as Error & { status?: number };
    err.status = status;
    throw err;
  }
};

export const LOOMY_CONFIG: QuotaProviderData<LoomyQuotaState, LoomyQuotaData> = {
  type: 'loomy',
  i18nPrefix: 'loomy_quota',
  filterFn: (file) => isLoomyFile(file) && !isDisabledAuthFile(file),
  fetchQuota: fetchLoomyQuota,
  storeSelector: (state) => state.loomyQuota,
  storeSetter: 'setLoomyQuota',
  buildLoadingState: () => ({ status: 'loading' }),
  buildSuccessState: (data) => ({ status: 'success', ...data }),
  buildErrorState: (message, status) => ({
    status: 'error',
    error: message,
    errorStatus: status,
  }),
};
