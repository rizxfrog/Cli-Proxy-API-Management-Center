import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { ToggleSwitch } from '@/components/ui/ToggleSwitch';
import { IconRefreshCw } from '@/components/ui/icons';
import { MagpieLoginDialog } from '@/features/oauth/components/MagpieLoginDialog';
import { apiClient } from '@/services/api/client';
import { pluginsApi } from '@/services/api/plugins';
import {
  pluginRuntimesApi,
  type PluginRuntimeReport,
  type MagpieInstance,
} from '@/services/api/pluginRuntimes';
import { useAuthStore, useConfigStore, useNotificationStore } from '@/stores';
import type { PluginListResponse } from '@/types';
import { waitForPluginState } from '../pluginPolling';
import { notifyPluginResourcesChanged } from '../pluginResources';
import styles from '../PluginsPage.module.scss';

interface RuntimeProps {
  filter: string;
  refreshKey: PluginListResponse | null;
  disabled: boolean;
  reload: () => Promise<void>;
}

export function MagpieRuntimePanel(props: RuntimeProps) {
  const apiBase = useAuthStore((s) => s.apiBase);
  const managementKey = useAuthStore((s) => s.managementKey);
  const revision = apiClient.getConnectionRevision();
  const [result, setResult] = useState<{
    revision: number;
    report: PluginRuntimeReport | null;
  } | null>(null);
  useEffect(() => {
    let current = true;
    void pluginRuntimesApi.list().then(
      (report) => {
        if (current) setResult({ revision, report });
      },
      () => {
        if (current) setResult({ revision, report: null });
      }
    );
    return () => {
      current = false;
    };
  }, [props.refreshKey, apiBase, managementKey, revision]);
  const { t } = useTranslation();
  if (!result || result.revision !== revision) return null;
  if (!result.report)
    return props.refreshKey?.plugins.some((p) => p.runtime === 'bun') ? (
      <div className={styles.warningBox}>{t('magpie_runtime.unavailable')}</div>
    ) : null;
  return <RuntimeList {...props} key={revision} report={result.report} revision={revision} />;
}

function RuntimeList({
  filter,
  disabled,
  reload,
  report,
  revision,
}: RuntimeProps & { report: PluginRuntimeReport; revision: number }) {
  const { t } = useTranslation();
  const notify = useNotificationStore((s) => s.showNotification);
  const clearCache = useConfigStore((s) => s.clearCache);
  const [login, setLogin] = useState<MagpieInstance | null>(null);
  const [pending, setPending] = useState('');
  const current = () => apiClient.getConnectionRevision() === revision;
  const busy = disabled || Boolean(pending);
  const label = (code: string) =>
    code === 'refresh' ? t('common.refresh') : t(`magpie_runtime.${code}`, { defaultValue: code });
  const query = filter.trim().toLowerCase();
  const groups = new Map<string, MagpieInstance[]>();
  for (const row of report.instances) {
    if (
      query &&
      ![row.id, row.parent, row.package, row.jsProvider, row.provider, row.version].some((v) =>
        v.toLowerCase().includes(query)
      )
    )
      continue;
    const group = groups.get(row.parent);
    if (group) group.push(row);
    else groups.set(row.parent, [row]);
  }
  const toggle = async (parent: string, enabled: boolean) => {
    if (busy || !current()) return;
    setPending(parent);
    try {
      await pluginsApi.updateEnabled(parent, enabled);
      if (!current()) return;
      clearCache();
      const { timedOut } = await waitForPluginState(parent, (item, response) => {
        const active = response.plugins.some(
          (p) => p.runtimeParent === parent && p.effectiveEnabled
        );
        return (
          !current() ||
          (item.enabled === enabled &&
            (active === enabled ||
              !response.pluginsEnabled ||
              !report.runtimes.find((r) => r.runtime === 'bun')?.enabled))
        );
      });
      if (!current()) return;
      notifyPluginResourcesChanged();
      notify(
        t(timedOut ? 'plugin_management.runtime_pending' : 'plugin_management.toggle_success'),
        timedOut ? 'warning' : 'success'
      );
      await reload();
    } catch {
      if (current()) notify(t('plugin_management.toggle_failed'), 'error');
    } finally {
      setPending('');
    }
  };
  const refresh = async (id: string) => {
    if (busy || !current()) return;
    setPending(id);
    try {
      const count = await pluginRuntimesApi.refreshModels(id);
      notify(t('magpie_runtime.refreshed', { count }), 'success');
      await reload();
    } catch {
      if (current()) notify(t('magpie_runtime.unavailable'), 'error');
    } finally {
      setPending('');
    }
  };
  const activeLogin =
    login &&
    report.instances.some(
      (i) =>
        i.id === login.id &&
        i.ready &&
        i.generation === login.generation &&
        i.capabilities.includes('accounts')
    );
  return (
    <section className={styles.runtimePanel} aria-label={t('magpie_runtime.title')}>
      <div className={styles.runtimeLine}>
        <strong>{t('magpie_runtime.title')}</strong>
        {report.runtimes.map((r) => (
          <span key={r.runtime} className={r.ready ? styles.badgeSuccess : styles.badgeMuted}>
            {r.runtime === 'native' ? 'Native ABI' : 'Bun'} {r.version} ·{' '}
            {label(r.ready ? 'ready' : r.reason || 'unavailable')}
          </span>
        ))}
      </div>
      {[...groups].map(([parent, children]) => {
        const first = children[0];
        return (
          <article className={styles.runtimeGroup} key={parent}>
            <div className={styles.runtimeLine}>
              <strong>
                {first.package || parent}
                {first.version && ` @ ${first.version}`}
              </strong>
              <span className={styles.badge}>Magpie · {t('magpie_runtime.local')}</span>
              <code>{parent}</code>
              <ToggleSwitch
                checked={first.enabled}
                disabled={busy}
                ariaLabel={`${t('plugin_management.enabled')}: ${parent}`}
                onChange={(enabled) => void toggle(parent, enabled)}
              />
            </div>
            {children.map((row) => (
              <div key={row.id} className={styles.runtimeChild}>
                <div className={styles.runtimeLine}>
                  <span className={row.ready ? styles.badgeSuccess : styles.badgeWarning}>
                    {label(row.ready ? 'ready' : row.reason || 'unavailable')}
                  </span>
                  {row.id !== parent && <code>{row.id}</code>}
                  {row.provider && (
                    <strong>
                      {row.jsProvider} → {row.provider}
                    </strong>
                  )}
                  {row.ready && (
                    <div className={styles.runtimeActions}>
                      {row.capabilities.includes('accounts') && (
                        <Button size="sm" disabled={busy} onClick={() => setLogin(row)}>
                          {t('common.login')}
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => void refresh(row.id)}
                      >
                        <IconRefreshCw size={14} />
                        {t('magpie_runtime.refresh')}
                      </Button>
                    </div>
                  )}
                </div>
                {row.capabilities.length > 0 && (
                  <div className={styles.badgeRow}>
                    {row.capabilities.map((c) => (
                      <span key={c} className={styles.badge}>
                        {label(c)}
                      </span>
                    ))}
                  </div>
                )}
                {row.limitations.length > 0 && (
                  <span>{row.limitations.map(label).join(' · ')}</span>
                )}
                {row.generation > 0 && (
                  <details>
                    <summary>
                      {t('magpie_runtime.generation')} {row.generation} · SHA-256{' '}
                      {row.digest.slice(0, 12)}
                    </summary>
                    <code>{row.digest}</code>
                    {row.metrics && (
                      <>
                        <p>{t('magpie_runtime.process')}</p>
                        <div className={styles.runtimeLine}>
                          {Object.entries(row.metrics).map(([key, value]) => (
                            <code key={key}>
                              {key}: {value}
                            </code>
                          ))}
                        </div>
                      </>
                    )}
                  </details>
                )}
              </div>
            ))}
          </article>
        );
      })}
      {login && activeLogin && (
        <MagpieLoginDialog
          pluginId={login.id}
          onClose={() => setLogin(null)}
          onSuccess={notifyPluginResourcesChanged}
        />
      )}
    </section>
  );
}
