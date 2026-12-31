import type { DevEcoQuotaData, DevEcoQuotaRow } from '@/types';
import { isRecord } from '@/utils/helpers';
import { apiClient } from './client';

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

function parseWindow(raw: unknown): DevEcoQuotaRow | null {
  if (!isRecord(raw)) return null;
  const { name, unit, balance, used, total, resets_at: reset } = raw;
  if (unit === 'credits' && name === 'Credits' && finite(balance)) {
    return {
      id: 'credits',
      balance,
      used: finite(used) ? used : undefined,
      total: finite(total) ? total : undefined,
    };
  }
  if (unit !== 'tokens' || !finite(used) || !finite(total) || used < 0 || total < 0) return null;
  if (name !== 'Hourly' && name !== 'Weekly' && name !== 'Monthly') return null;
  const id = name === 'Hourly' ? 'hourly' : name === 'Weekly' ? 'weekly' : 'monthly';
  const resetAtMs = typeof reset === 'string' ? Date.parse(reset) : NaN;
  return {
    id,
    labelKey: `deveco_quota.${id}`,
    used,
    total,
    resetAtMs: finite(resetAtMs) ? resetAtMs : undefined,
    // A calendar month has no fixed duration. Display its reset without projecting repeats.
    periodHours: id === 'hourly' ? 1 : id === 'weekly' ? 168 : undefined,
  };
}

export function parseDevEcoQuota(input: unknown): DevEcoQuotaData | null {
  if (!isRecord(input) || input.provider !== 'deveco' || !Array.isArray(input.windows)) return null;
  const observedAtMs = typeof input.observed_at === 'string' ? Date.parse(input.observed_at) : NaN;
  if (!finite(observedAtMs)) return null;
  const rows: DevEcoQuotaRow[] = [];
  for (const item of input.windows) {
    const row = parseWindow(item);
    if (row) rows.push(row);
  }
  return rows.length ? { observedAtMs, rows } : null;
}

export const devEcoQuotaApi = {
  async fetchQuota(authIndex: string) {
    const response = await apiClient.get<unknown>('/deveco-quota', {
      params: { auth_index: authIndex },
    });
    return parseDevEcoQuota(response);
  },
};
