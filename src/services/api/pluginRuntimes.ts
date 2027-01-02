import { apiClient } from './client';
import { guardConfigConnection } from './configValue';
import { isRecord } from '@/utils/helpers';

export interface PluginRuntime {
  runtime: 'native' | 'bun';
  supported: boolean;
  enabled: boolean;
  ready: boolean;
  version: string;
  generation: number;
  reason: string;
}

export interface MagpieInstance {
  id: string;
  parent: string;
  package: string;
  version: string;
  generation: number;
  digest: string;
  provider: string;
  jsProvider: string;
  enabled: boolean;
  ready: boolean;
  reason: string;
  capabilities: string[];
  limitations: string[];
  metrics?: Record<string, number>;
}

export interface PluginRuntimeReport {
  runtimes: PluginRuntime[];
  instances: MagpieInstance[];
}

const text = (v: unknown) => (typeof v === 'string' ? v : '');
const count = (v: unknown) => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : 0);
const capabilities = ['catalog', 'accounts', 'import', 'refresh', 'models', 'quota', 'execution'];
const limitations = ['trusted_code', 'no_accounts', 'no_execution', 'unsigned_json'];
const reasons = [
  'disabled',
  'unsupported',
  'not_registered',
  'unavailable',
  'idle',
  'restarting',
  'retired',
  'failed',
  'fused',
];
const metrics = [
  'restarts',
  'active_rpc',
  'active_streams',
  'callbacks',
  'queue_peak',
  'frames',
  'bytes',
  'credit_wait_ns',
  'frame_rejections',
  'cancellations',
  'write_rejections',
  'denials',
];
const reason = (v: unknown) => (reasons.includes(text(v)) ? text(v) : '');
const labels = (v: unknown, allowed: string[]): string[] =>
  Array.isArray(v) ? allowed.filter((s) => v.includes(s)) : [];
const providerID = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const logicalID = /^[a-z0-9][a-z0-9_-]{0,63}(?:\.[a-z0-9][a-z0-9_-]{0,63})?$/;

export function normalizePluginRuntimes(data: unknown): PluginRuntimeReport {
  const runtimes: PluginRuntime[] = [];
  const instances: MagpieInstance[] = [];
  if (!isRecord(data) || !Array.isArray(data.runtimes) || !Array.isArray(data.instances)) {
    throw new Error('Invalid plugin runtime response');
  }
  for (const r of data.runtimes) {
    if (!isRecord(r) || (r.runtime !== 'native' && r.runtime !== 'bun')) continue;
    runtimes.push({
      runtime: r.runtime,
      supported: r.supported === true,
      enabled: r.enabled === true,
      ready: r.supported === true && r.enabled === true && r.ready === true,
      reason: reason(r.reason),
      version: text(r.version),
      generation: count(r.generation),
    });
  }
  const bun = runtimes.find((r) => r.runtime === 'bun');
  for (const row of data.instances) {
    if (!isRecord(row)) continue;
    const id = text(row.id),
      parent = text(row.parent),
      jsProvider = text(row.js_provider);
    if (
      !logicalID.test(id) ||
      !providerID.test(parent) ||
      (id !== parent && id !== `${parent}.${jsProvider}`)
    )
      continue;
    const provider = text(row.provider),
      generation = count(row.generation);
    const ready = Boolean(
      bun?.ready &&
      row.enabled === true &&
      row.ready === true &&
      generation &&
      providerID.test(jsProvider) &&
      providerID.test(provider) &&
      provider.startsWith('magpie-')
    );
    instances.push({
      id,
      parent,
      jsProvider,
      provider,
      ready,
      generation,
      enabled: row.enabled === true,
      package: text(row.package),
      version: text(row.version),
      digest: text(row.digest),
      reason: reason(row.reason),
      capabilities: labels(row.capabilities, capabilities),
      limitations: labels(row.limitations, limitations),
      metrics: isRecord(row.process_metrics)
        ? Object.fromEntries(
            Object.entries(row.process_metrics)
              .filter(([key]) => metrics.includes(key))
              .map(([key, value]) => [key, count(value)])
          )
        : undefined,
    });
  }
  return { runtimes, instances };
}

export const pluginRuntimesApi = {
  async list(): Promise<PluginRuntimeReport> {
    const current = guardConfigConnection();
    const data = await apiClient.get('/plugin-runtimes');
    current();
    return normalizePluginRuntimes(data);
  },
  async refreshModels(id: string) {
    if (!logicalID.test(id)) throw new Error('Invalid plugin ID');
    const current = guardConfigConnection();
    const result = await apiClient.post(`/plugins/${encodeURIComponent(id)}/models/refresh`, {});
    current();
    if (!isRecord(result) || result.status !== 'ok' || result.plugin_id !== id)
      throw new Error('Invalid refresh response');
    return count(result.registered_models);
  },
};
