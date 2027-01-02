import type { TFunction } from 'i18next';
import type {
  AntigravityQuotaSubscription,
  AntigravityQuotaSummaryPayload,
  AuthFileItem,
  PluginListEntry,
  PluginQuotaMetric,
  PluginQuotaState,
} from '@/types';
import { apiClient } from '@/services/api/client';
import { pluginsApi } from '@/services/api/plugins';
import { normalizeAuthIndex } from '@/utils/authIndex';
import {
  buildAntigravityQuotaGroups,
  getMagpieInstance,
  getQuotaPluginId,
  isDisabledAuthFile,
  isPluginQuotaFile,
  resolveAuthProvider,
} from '@/utils/quota';
import type { QuotaProviderData } from '../types';

type PluginQuotaPayload = AntigravityQuotaSummaryPayload & {
  subscription?: Partial<AntigravityQuotaSubscription> | null;
  summary?: Array<Partial<PluginQuotaMetric>>;
};

type PluginQuotaData = {
  groups: PluginQuotaState['groups'];
  subscription: AntigravityQuotaSubscription | null;
  summary: PluginQuotaMetric[];
  magpie?: boolean;
};

export const normalizePluginQuotaSummary = (
  summary: PluginQuotaPayload['summary']
): PluginQuotaMetric[] => {
  if (!Array.isArray(summary)) return [];
  return summary.flatMap((metric) => {
    if (!metric) return [];
    const key = typeof metric.key === 'string' ? metric.key.trim() : '';
    const label = typeof metric.label === 'string' ? metric.label.trim() : '';
    if (!key || !label || typeof metric.value !== 'number' || !Number.isFinite(metric.value))
      return [];
    const format =
      metric.format === 'currency' || metric.format === 'number' ? metric.format : undefined;
    const unit =
      typeof metric.unit === 'string' && metric.unit.trim() ? metric.unit.trim() : undefined;
    const currency =
      format === 'currency' &&
      typeof metric.currency === 'string' &&
      /^[A-Z]{3}$/.test(metric.currency)
        ? metric.currency
        : undefined;
    return [{ key, label, value: metric.value, unit, format, currency }];
  });
};

const normalizeSubscription = (
  subscription: PluginQuotaPayload['subscription']
): AntigravityQuotaSubscription | null => {
  if (!subscription) return null;
  const value = (field: unknown) =>
    typeof field === 'string' && field.trim() ? field.trim() : null;
  return {
    plan: value(subscription.plan),
    tierName: value(subscription.tierName),
    tierId: value(subscription.tierId),
  };
};

const normalizeProviderId = (value: unknown) =>
  typeof value === 'string' ? value.trim().toLowerCase() : '';

/**
 * Compatibility heuristic for older v8 credentials without quotaPluginId.
 * Resolve only a unique match at the best available precedence. A sole
 * unrelated plugin is not evidence that it owns this credential.
 */
export const resolveQuotaPluginId = (
  plugins: readonly PluginListEntry[],
  provider: string
): string | null => {
  const target = normalizeProviderId(provider);
  if (!target || target.startsWith('magpie-')) return null;
  let best = 0;
  let selected: string | null = null;
  for (const plugin of plugins) {
    if (!plugin.registered || !plugin.supportsQuota) continue;
    const quotaProvider = normalizeProviderId(plugin.quotaProvider);
    if (quotaProvider.startsWith('magpie-')) continue;
    const rank =
      quotaProvider === target
        ? 3
        : normalizeProviderId(plugin.id) === target
          ? 2
          : normalizeProviderId(plugin.oauthProvider) === target ||
              plugin.oauthProviders?.some((id) => normalizeProviderId(id) === target)
            ? 1
            : 0;
    if (rank > best) {
      best = rank;
      selected = plugin.id;
    } else if (rank === best && selected !== plugin.id) {
      selected = null;
    }
  }
  return selected;
};

const PLUGIN_LIST_TTL_MS = 30_000;
let pluginListCache: {
  revision: number;
  expiresAt: number;
  promise: Promise<PluginListEntry[]>;
} | null = null;

/** Refresh-all fans out per credential; share one plugin list per connection. */
const loadQuotaPlugins = (): Promise<PluginListEntry[]> => {
  const revision = apiClient.getConnectionRevision();
  const now = Date.now();
  if (pluginListCache && pluginListCache.revision === revision && pluginListCache.expiresAt > now) {
    return pluginListCache.promise;
  }
  const promise = pluginsApi.list().then((response) => response.plugins);
  const entry = { revision, expiresAt: now + PLUGIN_LIST_TTL_MS, promise };
  pluginListCache = entry;
  promise.catch(() => {
    if (pluginListCache === entry) pluginListCache = null;
  });
  return promise;
};

export const resetPluginQuotaRouteCache = () => {
  pluginListCache = null;
};

export const fetchPluginQuota = async (
  file: AuthFileItem,
  t: TFunction
): Promise<PluginQuotaData> => {
  const authIndex = normalizeAuthIndex(file.authIndex ?? file['auth_index']);
  if (!authIndex) throw new Error(t('plugin_quota.missing_auth_index'));

  const provider = String(file.quotaProvider ?? file['quota_provider'] ?? '').trim();
  // New v8 credentials carry the host's authoritative selection, including multi-provider
  // plugins and healthy alternatives. Do not re-resolve it against a stale plugin list.
  let pluginId = getQuotaPluginId(file);
  const magpie =
    Boolean(getMagpieInstance(file)) || resolveAuthProvider(file).startsWith('magpie-');
  if (magpie && (!isPluginQuotaFile(file) || !pluginId)) {
    throw new Error(t('magpie_login.quota_unknown'));
  }
  if (!pluginId) {
    // Older v8 servers may advertise declarative probes, which have no v8 quota route.
    if (!provider) throw new Error(t('plugin_quota.probe_unsupported'));
    pluginId = resolveQuotaPluginId(await loadQuotaPlugins(), provider) ?? undefined;
  }
  if (!pluginId) throw new Error(t('plugin_quota.plugin_not_found', { provider }));

  let payload: PluginQuotaPayload;
  try {
    payload = await apiClient.post<PluginQuotaPayload>(
      `/plugins/${encodeURIComponent(pluginId)}/quota`,
      { auth_index: authIndex }
    );
  } catch (error) {
    if (!magpie) throw error;
    // A failed probe is neither a zero balance nor a management login error.
    throw new Error(t('magpie_login.quota_unknown'));
  }
  return {
    ...(magpie ? { magpie } : {}),
    groups: buildAntigravityQuotaGroups(payload),
    subscription: normalizeSubscription(payload.subscription),
    summary: normalizePluginQuotaSummary(payload.summary),
  };
};

export const PLUGIN_CONFIG: QuotaProviderData<PluginQuotaState, PluginQuotaData> = {
  type: 'plugin',
  i18nPrefix: 'plugin_quota',
  filterFn: (file) => isPluginQuotaFile(file) && !isDisabledAuthFile(file),
  fetchQuota: fetchPluginQuota,
  storeSelector: (state) => state.pluginQuota,
  storeSetter: 'setPluginQuota',
  buildLoadingState: () => ({ status: 'loading', groups: [], subscription: null, summary: [] }),
  buildSuccessState: (data) => ({ status: 'success', ...data }),
  buildErrorState: (error, errorStatus) => ({
    status: 'error',
    groups: [],
    subscription: null,
    summary: [],
    error,
    errorStatus,
  }),
};
