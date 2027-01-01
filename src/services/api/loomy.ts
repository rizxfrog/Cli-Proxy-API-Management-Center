/** Loomy SMS login, points wallets and explicit website check-in. */

import { apiClient } from './client';
import { isRecord } from '@/utils/helpers';

export interface LoomySMSCodeResponse {
  status: 'ok';
  flow: 'sms';
  msg_id: string;
}

export interface LoomyLoginResponse {
  status: 'ok';
  provider: string;
  /** Auth file name the backend persisted. */
  id: string;
  /** Display label (phone number or account id). */
  label?: string;
}

export interface LoomyQuotaPayload {
  /** Permanent points balance. */
  permanent?: number;
  /** Daily allowance balance remaining today. */
  daily?: number;
  /** Sum of the reported wallets only. */
  total: number;
  /**
   * Daily allowance cap. Omitted when the read endpoint did not report one;
   * absence means unknown, not zero.
   */
  daily_quota?: number;
  /** Points consumed from the daily pool today. Omitted when not reported. */
  daily_consumed?: number;
  /** Business day the daily pool belongs to (`YYYY-MM-DD`). */
  daily_cycle_date?: string;
  daily_reset_at?: string;
  observed_at?: string;
  web_session_configured?: boolean;
}

const readNumber = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
};

const readString = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value : undefined;

/** Either wallet can be absent. Never infer a missing balance from the total. */
export function parseLoomyQuotaPayload(input: unknown): LoomyQuotaPayload | null {
  if (!isRecord(input)) return null;
  const permanent = readNumber(input.permanent);
  const daily = readNumber(input.daily);
  if (permanent === null && daily === null) return null;
  return {
    permanent: permanent ?? undefined,
    daily: daily ?? undefined,
    total: readNumber(input.total) ?? (permanent ?? 0) + (daily ?? 0),
    daily_quota: readNumber(input.daily_quota) ?? undefined,
    daily_consumed: readNumber(input.daily_consumed) ?? undefined,
    daily_cycle_date: readString(input.daily_cycle_date),
    daily_reset_at: readString(input.daily_reset_at),
    observed_at: readString(input.observed_at),
    web_session_configured:
      typeof input.web_session_configured === 'boolean' ? input.web_session_configured : undefined,
  };
}

export const loomyApi = {
  /**
   * Ask the account service to deliver an SMS code. The returned msg_id must be
   * submitted with the code; it is not a credential.
   */
  requestSMSCode: (phone: string, signal?: AbortSignal) =>
    apiClient.post<LoomySMSCodeResponse>(
      '/loomy-sms-code',
      { phone: phone.trim() },
      { signal, timeout: 35_000 }
    ),

  /** Complete the SMS login; the backend persists the session. */
  login: (phone: string, code: string, msgId: string, signal?: AbortSignal) =>
    apiClient.post<LoomyLoginResponse>(
      '/loomy-login',
      { phone: phone.trim(), code: code.trim(), msg_id: msgId },
      { signal, timeout: 65_000 }
    ),

  updateWebSession: async (authIndex: string, webSession: string) => {
    const result = await apiClient.captureConnection().post<unknown>('/loomy-web-session', {
      auth_index: authIndex,
      web_session: webSession,
    });
    if (
      !isRecord(result) ||
      result.status !== 'ok' ||
      result.web_session_configured !== Boolean(webSession)
    ) {
      throw new Error('invalid_web_session_response');
    }
  },

  checkIn: async (authIndex: string): Promise<string> => {
    const result = await apiClient.captureConnection().post<unknown>('/loomy-checkin', {
      auth_index: authIndex,
    });
    if (
      !isRecord(result) ||
      result.status !== 'done' ||
      typeof result.business_date !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(result.business_date)
    ) {
      throw new Error('invalid_checkin_response');
    }
    return result.business_date;
  },

  fetchQuota: async (authIndex: string): Promise<LoomyQuotaPayload> => {
    const response = await apiClient.get<unknown>('/loomy-quota', {
      params: { auth_index: authIndex },
    });
    const payload = parseLoomyQuotaPayload(response);
    if (!payload) {
      throw new Error('empty_data');
    }
    return payload;
  },
};
