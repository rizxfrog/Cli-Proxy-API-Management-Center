import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiClient } from '@/services/api/client';
import { captureMagpieStore, pluginsApi } from '@/services/api/plugins';
import { pluginRuntimesApi } from '@/services/api/pluginRuntimes';
import { useConfigStore, useNotificationStore } from '@/stores';
import { waitForPluginState } from './pluginPolling';
import { notifyPluginResourcesChanged } from './pluginResources';
import type { MagpieCatalog, MagpieInstallation, MagpieStoreApi } from '@/services/api/magpieStore';
import { buildMagpieRows, type MagpieRow } from './magpieCatalog';

// Store and local instances share the parent switch, even when several children register routes.
export function useMagpieToggle(reload: () => Promise<void>, bunEnabled?: boolean) {
  const { t } = useTranslation();
  const clearCache = useConfigStore((s) => s.clearCache);
  const notify = useNotificationStore((s) => s.showNotification);
  const [toggling, setToggling] = useState(false);
  const revision = apiClient.getConnectionRevision();
  const current = () => apiClient.getConnectionRevision() === revision;
  const toggle = async (parent: string, enabled: boolean) => {
    if (toggling || !current()) return;
    setToggling(true);
    try {
      await pluginsApi.updateEnabled(parent, enabled);
      if (!current()) return;
      clearCache();
      const bunDisabled =
        enabled &&
        !(
          bunEnabled ??
          (await pluginRuntimesApi.list()).runtimes.some((r) => r.runtime === 'bun' && r.enabled)
        );
      if (!current()) return;
      const { timedOut, response } = await waitForPluginState(parent, (item, result) => {
        const active = result.plugins.some((p) => p.runtimeParent === parent && p.effectiveEnabled);
        return (
          item.enabled === enabled && (active === enabled || !result.pluginsEnabled || bunDisabled)
        );
      });
      if (!current()) return;
      notifyPluginResourcesChanged();
      if (enabled && !response.pluginsEnabled) {
        notify(t('plugin_management.global_disabled_hint'), 'warning');
      } else if (bunDisabled) {
        notify(`Bun · ${t('magpie_runtime.disabled')}`, 'warning');
      } else {
        notify(
          t(timedOut ? 'plugin_management.runtime_pending' : 'plugin_management.toggle_success'),
          timedOut ? 'warning' : 'success'
        );
      }
    } catch {
      if (current()) notify(t('plugin_management.toggle_failed'), 'error');
    } finally {
      if (current()) await reload();
      setToggling(false);
    }
  };
  return { toggle, toggling };
}

export interface MagpieStore {
  api: MagpieStoreApi | null;
  catalog: MagpieCatalog | null;
  rows: MagpieRow[];
  catalogLoading: boolean;
  installationsLoading: boolean;
  catalogFailed: boolean;
  installationsFailed: boolean;
  loadCatalog(refresh?: boolean): Promise<void>;
  loadInstallations(): Promise<void>;
}

// The route is keyed by connection revision. Refresh resources independently so slow or failed
// discovery never hides a local snapshot, including during a manual catalog refresh.
export function useMagpieStore(active: boolean, refreshKey?: object): MagpieStore {
  const api = useMemo(() => (active ? captureMagpieStore() : null), [active]);
  const [catalog, setCatalog] = useState<MagpieCatalog | null>(null);
  const [installations, setInstallations] = useState<MagpieInstallation[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(active);
  const [installationsLoading, setInstallationsLoading] = useState(active);
  const [catalogFailed, setCatalogFailed] = useState(false);
  const [installationsFailed, setInstallationsFailed] = useState(false);
  const requests = useRef({ catalog: 0, installations: 0 });

  const loadCatalog = useCallback(
    async (refresh = false) => {
      if (!api?.isCurrent()) return;
      const seq = ++requests.current.catalog;
      setCatalogLoading(true);
      try {
        const data = await api.catalog(refresh);
        if (seq === requests.current.catalog) {
          setCatalog(data);
          setCatalogFailed(false);
        }
      } catch {
        if (api.isCurrent() && seq === requests.current.catalog) setCatalogFailed(true);
      } finally {
        if (seq === requests.current.catalog) setCatalogLoading(false);
      }
    },
    [api]
  );

  const loadInstallations = useCallback(async () => {
    if (!api?.isCurrent()) return;
    const seq = ++requests.current.installations;
    setInstallationsLoading(true);
    try {
      const data = await api.installations();
      if (seq === requests.current.installations) {
        setInstallations(data);
        setInstallationsFailed(false);
      }
    } catch {
      if (api.isCurrent() && seq === requests.current.installations) setInstallationsFailed(true);
    } finally {
      if (seq === requests.current.installations) setInstallationsLoading(false);
    }
  }, [api]);

  useEffect(() => {
    const pending = requests.current;
    void loadCatalog();
    void loadInstallations();
    return () => {
      pending.catalog++;
      pending.installations++;
    };
  }, [loadCatalog, loadInstallations, refreshKey]);

  const rows = useMemo(() => buildMagpieRows(catalog, installations), [catalog, installations]);
  return {
    api,
    catalog,
    rows,
    catalogLoading,
    installationsLoading,
    catalogFailed,
    installationsFailed,
    loadCatalog,
    loadInstallations,
  };
}
