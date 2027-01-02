import { useEffect, useState } from 'react';
import { apiClient } from '@/services/api/client';
import { pluginRuntimesApi, type MagpieInstance } from '@/services/api/pluginRuntimes';
import { useAuthStore } from '@/stores/useAuthStore';

/** Separate from the native /plugins OAuth entries. Probe /login-methods only on
 * open: enumerating every form here would instantiate each package on page load. */
export function useMagpieProviders() {
  const revision = useAuthStore((state) =>
    state.isAuthenticated && state.connectionStatus === 'connected'
      ? apiClient.getConnectionRevision()
      : null
  );
  const [providers, setProviders] = useState<{ revision: number; instances: MagpieInstance[] }>();
  useEffect(() => {
    if (revision === null) return;
    let active = true;
    pluginRuntimesApi
      .list()
      .then(({ instances }) => {
        if (!active || revision !== apiClient.getConnectionRevision()) return;
        setProviders({
          revision,
          instances: instances.filter(
            (instance) =>
              instance.enabled && instance.ready && instance.capabilities.includes('accounts')
          ),
        });
      })
      .catch(() => {
        // Older servers do not expose this optional API. Native OAuth stays available.
        if (active) setProviders(undefined);
      });
    return () => {
      active = false;
    };
  }, [revision]);
  return providers?.revision === revision ? providers.instances : [];
}
