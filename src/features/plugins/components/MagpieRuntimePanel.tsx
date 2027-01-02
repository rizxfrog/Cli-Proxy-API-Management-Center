import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { ToggleSwitch } from '@/components/ui/ToggleSwitch';
import { IconRefreshCw } from '@/components/ui/icons';
import { MagpieLoginDialog } from '@/features/oauth/components/MagpieLoginDialog';
import { apiClient } from '@/services/api/client';
import {
  pluginRuntimesApi,
  type PluginRuntimeReport,
  type MagpieInstance,
} from '@/services/api/pluginRuntimes';
import { useAuthStore, useNotificationStore } from '@/stores';
import type { PluginListResponse } from '@/types';
import { notifyPluginResourcesChanged } from '../pluginResources';
import { useMagpieStore, useMagpieToggle } from '../useMagpieStore';
import { filterMagpieRows } from '../magpieCatalog';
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
  const navigate = useNavigate();
  const bun = report.runtimes.find((r) => r.runtime === 'bun');
  const store = useMagpieStore(Boolean(bun?.supported), report);
  const { toggle, toggling } = useMagpieToggle(reload, Boolean(bun?.enabled));
  const notify = useNotificationStore((s) => s.showNotification);
  const [login, setLogin] = useState<MagpieInstance | null>(null);
  const [pending, setPending] = useState('');
  const current = () => apiClient.getConnectionRevision() === revision;
  const busy = disabled || toggling || Boolean(pending);
  const label = (code: string) =>
    code === 'refresh' ? t('common.refresh') : t(`magpie_runtime.${code}`, { defaultValue: code });
  const query = filter.trim().toLowerCase();
  const groups = new Map<string, MagpieInstance[]>();
  const installed = new Map(
    filterMagpieRows(store.rows, 'installed', '').map((row) => [row.target!.instance, row])
  );
  const matched = query
    ? new Map(
        filterMagpieRows(store.rows, 'installed', query).map((row) => [row.target!.instance, row])
      )
    : installed;
  for (const row of report.instances) {
    if (
      query &&
      !matched.has(row.parent) &&
      ![row.id, row.parent, row.package, row.jsProvider, row.provider, row.version].some((v) =>
        v.toLowerCase().includes(query)
      )
    )
      continue;
    const group = groups.get(row.parent);
    if (group) group.push(row);
    else groups.set(row.parent, [row]);
  }
  for (const parent of matched.keys()) {
    if (!groups.has(parent)) groups.set(parent, []);
  }
  const refresh = async (id: string) => {
    if (busy || !current()) return;
    setPending(id);
    try {
      const count = await pluginRuntimesApi.refreshModels(id);
      if (!current()) return;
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
      {store.installationsFailed && (
        <div className={styles.warningBox}>{t('magpie_store.installations_failed')}</div>
      )}
      {store.catalogFailed && installed.size > 0 && (
        <div className={styles.warningBox}>{t('magpie_store.catalog_failed')}</div>
      )}
      {[...groups].map(([parent, children]) => {
        const first = children[0];
        const item = installed.get(parent);
        const release = item?.target?.current;
        return (
          <article className={styles.runtimeGroup} key={parent}>
            <div className={styles.runtimeLine}>
              <strong>
                {release?.package || first?.package || parent}
                {(first?.version || release?.version) && ` @ ${first?.version || release?.version}`}
              </strong>
              <span className={styles.badge}>
                Magpie
                {release
                  ? ` · ${release.source} (${release.origin})`
                  : !store.installationsFailed &&
                    !store.installationsLoading &&
                    ` · ${t('magpie_runtime.local')}`}
              </span>
              <span className={styles.badgeMuted}>{t('magpie_store.unverified')}</span>
              <code>{parent}</code>
              {first && (
                <ToggleSwitch
                  checked={first.enabled}
                  disabled={busy}
                  ariaLabel={`${t('plugin_management.enabled')}: ${parent}`}
                  onChange={(enabled) => void toggle(parent, enabled)}
                />
              )}
            </div>
            {release && (
              <div className={styles.runtimeLine}>
                {!first && (
                  <span className={styles.badgeWarning}>{t('magpie_runtime.not_registered')}</span>
                )}
                {item?.update && (
                  <span className={styles.badgeWarning}>
                    {t('plugin_store.badge_update')} · {item.entry?.latest}
                  </span>
                )}
                {store.catalog?.sources.some(
                  (source) => source.id === release.source && source.stale
                ) && <span className={styles.badgeWarning}>{t('magpie_store.stale')}</span>}
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => navigate(`/plugin-store?instance=${encodeURIComponent(parent)}`)}
                >
                  {t('plugin_store.manage')}
                </Button>
              </div>
            )}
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
