/** CN and AI use the same billing protocol on separate authentication domains. */

import type { TFunction } from 'i18next';
import type { AuthFileItem, CodeBuddyQuotaRow, CodeBuddyQuotaState } from '@/types';
import { apiCallApi, getApiCallErrorMessage } from '@/services/api';
import {
  CODEBUDDY_USAGE_URL,
  CODEBUDDY_REQUEST_HEADERS,
  CODEBUDDY_AI_USAGE_URL,
  CODEBUDDY_AI_REQUEST_HEADERS,
  parseCodeBuddyUsagePayload,
  buildCodeBuddyQuotaRows,
  createStatusError,
  isCodeBuddyCnFile,
  isCodeBuddyAiFile,
  isDisabledAuthFile,
} from '@/utils/quota';
import { normalizeAuthIndex } from '@/utils/authIndex';
import type { QuotaProviderData } from '../types';

export type CodeBuddyQuotaData = {
  plan: string | null;
  rows: CodeBuddyQuotaRow[];
};

const fetchCodeBuddyQuota = async (file: AuthFileItem, t: TFunction): Promise<CodeBuddyQuotaData> => {
  const rawAuthIndex = file['auth_index'] ?? file.authIndex;
  const authIndex = normalizeAuthIndex(rawAuthIndex);
  if (!authIndex) {
    throw new Error(t('codebuddy_quota.missing_auth_index'));
  }

  const isInternational = isCodeBuddyAiFile(file);
  const provider = isInternational ? 'CodeBuddy AI' : 'CodeBuddy CN';

  const result = await apiCallApi.request({
    authIndex,
    method: 'POST',
    url: isInternational ? CODEBUDDY_AI_USAGE_URL : CODEBUDDY_USAGE_URL,
    header: { ...(isInternational ? CODEBUDDY_AI_REQUEST_HEADERS : CODEBUDDY_REQUEST_HEADERS) },
    data: '{}',
  });

  if (result.statusCode === 401 || result.statusCode === 403) {
    throw createStatusError(t('codebuddy_quota.invalid_credential', { provider }), result.statusCode);
  }
  if (result.statusCode < 200 || result.statusCode >= 300) {
    throw createStatusError(getApiCallErrorMessage(result), result.statusCode);
  }

  const payload = parseCodeBuddyUsagePayload(result.body ?? result.bodyText);
  if (!payload) {
    throw new Error(t('codebuddy_quota.empty_data'));
  }
  if (payload.code !== 0) {
    const message = t('codebuddy_quota.quota_error', { provider });
    throw new Error(payload.msg ? `${message}: ${payload.msg}` : message);
  }

  const accounts = payload.data?.Response?.Data?.Accounts ?? [];
  if (accounts.length === 0) {
    throw new Error(t('codebuddy_quota.no_package'));
  }

  const basePkg = accounts[0] ?? {};
  const plan = basePkg.PackageName || basePkg.SubProductName || provider;

  return { plan, rows: buildCodeBuddyQuotaRows(accounts) };
};

type CodeBuddyConfig = QuotaProviderData<CodeBuddyQuotaState, CodeBuddyQuotaData>;

export const CODEBUDDY_CN_CONFIG: CodeBuddyConfig = {
  type: 'codebuddy-cn',
  i18nPrefix: 'codebuddy_quota',
  filterFn: (file) => isCodeBuddyCnFile(file) && !isDisabledAuthFile(file),
  fetchQuota: fetchCodeBuddyQuota,
  storeSelector: (state) => state.codebuddyCNQuota,
  storeSetter: 'setCodebuddyCNQuota',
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

export const CODEBUDDY_AI_CONFIG: CodeBuddyConfig = {
  ...CODEBUDDY_CN_CONFIG,
  type: 'codebuddy-ai',
  filterFn: (file) => isCodeBuddyAiFile(file) && !isDisabledAuthFile(file),
  storeSelector: (state) => state.codebuddyAIQuota,
  storeSetter: 'setCodebuddyAIQuota',
};
