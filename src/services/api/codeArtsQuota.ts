/**
 * CodeArts credit balance service.
 *
 * Unlike the bearer-token providers, CodeArts signs every upstream call with a
 * Huawei Cloud SDK-HMAC-SHA256 signature, so the balance request cannot go
 * through the generic /api-call forwarder. The proxy exposes a dedicated
 * management endpoint that resolves the credential, rotates the temporary
 * AK/SK/security-token triple when needed, and returns the balance.
 */

import { apiClient } from './client';
import { isRecord } from '@/utils/helpers';

interface CodeArtsPackage {
  kind: 'basic' | 'bonus' | 'ondemand' | 'tokens';
  total: number;
  used: number;
  expiring_amount?: number;
  expires_at?: number;
  expires_amount?: number;
}

/** Shape returned by GET /v8/management/codearts-quota. */
export interface CodeArtsQuotaPayload {
  channel?: string;
  packages?: CodeArtsPackage[];
  period_start?: number;
  period_end?: number;
  credit_reset_at?: number;
  daily_reset_at?: number;
  total_quota?: number;
  total_balance?: number;
  used_amount?: number;
  daily_token_limit?: number;
  daily_tokens_used?: number;
  monthly_token_limit?: number;
  monthly_tokens_used?: number;
  expire_time?: number;
  /**
   * True when the figures came from the credit ledger. A package that has spent
   * its credits reports all zeros, so this flag is what separates "no credits
   * left" from "the ledger could not be read".
   */
  credits_known?: boolean;
  /** Credit expiring inside the current window. */
  expiring_amount?: number;
  /** Subscription name, e.g. "Trial". */
  package?: string;
  /** Upstream package code, e.g. "codearts.agent.individual.trial". */
  spec_code?: string;
}

const readNumber = (value: unknown): number | undefined => {
  const n = typeof value === 'string' && value.trim() ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
};

function parsePackages(input: unknown): CodeArtsPackage[] {
  const packages: CodeArtsPackage[] = [];
  if (!Array.isArray(input)) return packages;
  for (const item of input) {
    if (!isRecord(item)) continue;
    const kind = item.kind;
    if (kind !== 'basic' && kind !== 'ondemand' && kind !== 'bonus' && kind !== 'tokens') continue;
    const total = readNumber(item.total);
    const used = readNumber(item.used);
    if (total === undefined || total <= 0 || used === undefined) continue;
    packages.push({
      kind,
      total,
      used,
      expiring_amount: readNumber(item.expiring_amount),
      expires_at: readNumber(item.expires_at),
      expires_amount: readNumber(item.expires_amount),
    });
  }
  return packages;
}

/** A zero-credit ledger, a token plan and a standalone gateway pool are all valid. */
export function parseCodeArtsQuotaPayload(input: unknown): CodeArtsQuotaPayload | null {
  if (!isRecord(input)) return null;
  const total = readNumber(input.total_quota);
  const balance = readNumber(input.total_balance);
  const creditsKnown = input.credits_known === true;
  const packages = parsePackages(input.packages);
  const daily = readNumber(input.daily_token_limit);
  const monthly = readNumber(input.monthly_token_limit);
  if (
    total === undefined &&
    balance === undefined &&
    !creditsKnown &&
    !packages.length &&
    !(daily && daily > 0) &&
    !(monthly && monthly > 0)
  )
    return null;
  return {
    channel: typeof input.channel === 'string' ? input.channel : undefined,
    total_quota: total,
    total_balance: balance,
    used_amount: readNumber(input.used_amount),
    packages,
    period_start: readNumber(input.period_start),
    period_end: readNumber(input.period_end),
    credit_reset_at: readNumber(input.credit_reset_at),
    daily_reset_at: readNumber(input.daily_reset_at),
    daily_token_limit: daily,
    daily_tokens_used: readNumber(input.daily_tokens_used),
    monthly_token_limit: monthly,
    monthly_tokens_used: readNumber(input.monthly_tokens_used),
    expire_time: readNumber(input.expire_time),
    credits_known: creditsKnown,
    expiring_amount: readNumber(input.expiring_amount),
    package:
      typeof input.package === 'string' && input.package.trim() !== '' ? input.package : undefined,
    spec_code: typeof input.spec_code === 'string' ? input.spec_code : undefined,
  };
}

export const codeArtsQuotaApi = {
  fetchQuota: async (authIndex: string): Promise<CodeArtsQuotaPayload> => {
    const response = await apiClient.get<unknown>('/codearts-quota', {
      params: { auth_index: authIndex },
    });
    const payload = parseCodeArtsQuotaPayload(response);
    if (!payload) {
      throw new Error('empty_data');
    }
    return payload;
  },
};
