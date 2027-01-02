import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { ToggleSwitch } from '@/components/ui/ToggleSwitch';
import { IconPlug } from '@/components/ui/icons';
import { useNotificationStore } from '@/stores';
import type { MagpieRow } from '../magpieCatalog';
import { useMagpieToggle, type MagpieStore } from '../useMagpieStore';
import { MagpiePlanDialog, ReleaseDetails, type MagpieSelection } from './MagpiePlanDialog';
import styles from '../PluginStorePage.module.scss';

export function MagpieSources({ store }: { store: MagpieStore }) {
  const { t, i18n } = useTranslation();
  const notify = useNotificationStore((s) => s.showNotification);
  const [pending, setPending] = useState(false);
  const { api, catalog } = store;
  const toggle = async (id: string, enabled: boolean) => {
    if (!api?.isCurrent() || pending) return;
    setPending(true);
    try {
      await api.setSourceEnabled(id, enabled);
      await store.loadCatalog();
    } catch {
      if (api.isCurrent()) notify(t('magpie_store.failed'), 'error');
    } finally {
      setPending(false);
    }
  };
  return (
    <section className={styles.sources} aria-label={t('magpie_store.sources')}>
      <div className={styles.cardActions}>
        <strong>{t('magpie_store.sources')}</strong>
        {catalog?.supported && (
          <span className={styles.badge}>
            {t('magpie_store.check')}: {t(catalog.check ? 'common.yes' : 'common.no')}
          </span>
        )}
        {store.catalogLoading && <span role="status">{t('common.loading')}</span>}
      </div>
      {store.catalogFailed && (
        <div role="alert" className={styles.warningBox}>
          {t('magpie_store.catalog_failed')}
        </div>
      )}
      {store.installationsFailed && (
        <div role="alert" className={styles.errorBox}>
          {t('magpie_store.installations_failed')}
        </div>
      )}
      {catalog &&
        (!catalog.supported || !catalog.sources.length ? (
          <span>{t('magpie_store.unconfigured')}</span>
        ) : (
          <>
            <span>{t('magpie_store.discovery')}</span>
            {catalog.sources.map((source) => (
              <div className={styles.source} key={source.id}>
                <div>
                  <div className={styles.cardActions}>
                    <strong>{source.id}</strong>
                    <code>
                      {[source.type, source.repository, source.ref, source.subdir]
                        .filter(Boolean)
                        .join(' · ')}
                    </code>
                    {source.enabled && (
                      <span className={styles.badge}>
                        {t('plugin_store.stat_available')}: {source.entries.length}
                      </span>
                    )}
                    {(source.stale || source.error) && (
                      <span role="status" className={styles.badgeWarning}>
                        {t('magpie_store.stale')} {source.error}
                      </span>
                    )}
                  </div>
                  {source.checkedAt && (
                    <div>
                      {t('magpie_store.checked')}:{' '}
                      <time dateTime={source.checkedAt}>
                        {new Date(source.checkedAt).toLocaleString(i18n.language)}
                      </time>
                    </div>
                  )}
                </div>
                <ToggleSwitch
                  checked={source.enabled}
                  ariaLabel={`${t('magpie_store.sources')}: ${source.id}`}
                  disabled={pending || store.catalogLoading}
                  onChange={(enabled) => void toggle(source.id, enabled)}
                />
              </div>
            ))}
          </>
        ))}
    </section>
  );
}

interface CardsProps {
  store: MagpieStore;
  rows: MagpieRow[];
}

export function MagpieCards({ store, rows }: CardsProps) {
  const { t, i18n } = useTranslation();
  const [selection, setSelection] = useState<MagpieSelection | null>(null);
  const { api, catalog } = store;
  const { toggle, toggling } = useMagpieToggle(store.loadInstallations);
  const disabled = toggling || store.installationsLoading || store.installationsFailed;

  return (
    <>
      {rows.map((row) => {
        const { source, entry, target, grant, installed, update } = row;
        const instance = target?.instance || grant?.instance;
        const providers = installed ? target?.current.providers : grant?.providers;
        const summary = entry?.summary;
        const description = i18n.language.startsWith('zh')
          ? summary?.zh || summary?.en
          : summary?.en || summary?.zh;
        const canPreview = Boolean(
          catalog?.supported && grant && entry?.kind === 'provider' && !store.catalogFailed
        );
        return (
          <article
            key={`magpie:${source}:${row.package}:${instance ?? ''}`}
            className={`${styles.card} ${styles.magpieCard}`}
          >
            <div className={styles.cardHeader}>
              <div className={styles.logoBox} aria-hidden="true">
                <IconPlug size={18} />
              </div>
              <div className={styles.cardTitleBlock}>
                <h2 className={styles.cardTitle}>
                  <bdi>{entry?.name || row.package}</bdi>
                </h2>
                <code>{row.package}</code>
              </div>
              <div className={styles.cardBadges}>
                <span className={styles.badge}>Magpie · {entry?.kind || 'Bun'}</span>
                <span className={styles.badge}>{t('magpie_store.unverified')}</span>
                {installed && (
                  <span className={styles.badgeSuccess}>{t('plugin_store.badge_installed')}</span>
                )}
                {update && (
                  <span className={styles.badgeWarning}>{t('plugin_store.badge_update')}</span>
                )}
              </div>
            </div>
            {description && (
              <p className={styles.cardDesc}>
                <bdi>{description}</bdi>
              </p>
            )}
            <div>
              {t('plugin_store.gate_source_label')}: <strong>{source}</strong>
              {installed && target && ` · ${target.current.origin}`}
            </div>
            <div className={styles.cardActions}>
              {installed && target && <strong>{target.current.version}</strong>}
              {entry?.latest && (
                <span>
                  {t('plugin_store.install_version_latest')}: {entry.latest}
                </span>
              )}
            </div>
            {instance && (
              <div>
                {t('magpie_store.instance')}: <code>{instance}</code>
              </div>
            )}
            <div className={styles.tagRow}>
              {providers
                ? Object.entries(providers).map(([from, to]) => (
                    <span className={styles.tag} key={from}>
                      {from} → {to}
                    </span>
                  ))
                : entry?.providers.map((provider) => (
                    <span key={provider} className={styles.tag}>
                      {provider}
                    </span>
                  ))}
            </div>
            {installed && target ? (
              <>
                <div className={styles.cardActions}>
                  <ToggleSwitch
                    checked={target.enabled}
                    label={t('plugin_management.enabled')}
                    ariaLabel={`${t('plugin_management.enabled')}: ${instance}`}
                    disabled={disabled}
                    onChange={(enabled) => void toggle(target.instance, enabled)}
                  />
                  <span className={target.ready ? styles.badgeSuccess : styles.badge}>
                    {t(
                      target.ready
                        ? 'magpie_runtime.ready'
                        : target.enabled
                          ? 'plugin_management.status_inactive'
                          : 'magpie_runtime.disabled'
                    )}
                  </span>
                </div>
                <details>
                  <summary>{t('magpie_store.current')}</summary>
                  <ReleaseDetails release={target.current} />
                </details>
              </>
            ) : !grant ? (
              <span>{t('magpie_store.no_grant')}</span>
            ) : (
              target && <span className={styles.badgeWarning}>{t('magpie_store.switch')}</span>
            )}
            <div className={styles.cardFooter}>
              <div className={styles.cardActions}>
                {canPreview && !target && (
                  <Button
                    size="sm"
                    disabled={disabled}
                    onClick={() => setSelection({ action: 'install', row })}
                  >
                    {t('plugin_store.install')}
                  </Button>
                )}
                {canPreview && update && (
                  <Button
                    size="sm"
                    disabled={disabled}
                    onClick={() => setSelection({ action: 'update', row })}
                  >
                    {t('plugin_store.update')} · {entry?.latest}
                  </Button>
                )}
                {canPreview && target && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={disabled}
                    onClick={() => setSelection({ action: 'pin', row })}
                  >
                    {t('magpie_store.pin')}
                  </Button>
                )}
                {installed && target?.previous && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={disabled}
                    onClick={() => setSelection({ action: 'rollback', row })}
                  >
                    {t('magpie_store.rollback')} · {target.previous.version}
                  </Button>
                )}
                {installed && (
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={disabled}
                    onClick={() => setSelection({ action: 'uninstall', row })}
                  >
                    {t('magpie_store.uninstall')}
                  </Button>
                )}
              </div>
            </div>
          </article>
        );
      })}
      {api && selection && (
        <MagpiePlanDialog
          selection={selection}
          api={api}
          onClose={() => setSelection(null)}
          reload={store.loadInstallations}
        />
      )}
    </>
  );
}
