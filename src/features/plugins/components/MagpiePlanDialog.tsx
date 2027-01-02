import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import type {
  MagpiePlan,
  MagpieRelease,
  MagpieRequest,
  MagpieStoreApi,
} from '@/services/api/magpieStore';
import { useConfigStore, useNotificationStore } from '@/stores';
import { isRecord } from '@/utils/helpers';
import { isExactMagpieVersion, magpieSourceChanged, type MagpieRow } from '../magpieCatalog';
import { notifyPluginResourcesChanged } from '../pluginResources';
import styles from '../PluginStorePage.module.scss';

export interface MagpieSelection {
  row: MagpieRow;
  action: MagpieRequest['action'] | 'uninstall';
}

export function ReleaseDetails({ release }: { release: MagpieRelease }) {
  const { t } = useTranslation();
  return (
    <dl className={styles.release}>
      <dt>{t('magpie_store.package')}</dt>
      <dd>
        <code>
          {release.package}@{release.version}
        </code>
      </dd>
      <dt>{t('plugin_store.gate_source_label')}</dt>
      <dd>
        {release.source} · <strong>{release.origin}</strong>
        {release.commit && <code> · {release.commit}</code>}
        {release.subdir && <code> / {release.subdir}</code>}
        {release.sourceIdentity && (
          <div>
            <code>{release.sourceIdentity}</code>
          </div>
        )}
      </dd>
      <dt>{t('magpie_store.digest')}</dt>
      <dd>
        <code>{release.digest}</code>
      </dd>
      {release.integrity && (
        <>
          <dt>{t('magpie_store.integrity')}</dt>
          <dd>
            <code>{release.integrity}</code>
          </dd>
        </>
      )}
      <dt>{t('magpie_store.entry')}</dt>
      <dd>
        <code>{release.entry}</code> · {release.platform} · {t('magpie_store.unverified')}
      </dd>
      {release.license && (
        <>
          <dt>{t('magpie_store.license')}</dt>
          <dd>{release.license}</dd>
        </>
      )}
      <dt>{t('magpie_store.providers')}</dt>
      <dd>
        {Object.entries(release.providers).map(([from, to]) => (
          <div key={from}>
            {from} → {to}
          </div>
        ))}
      </dd>
      <dt>{t('magpie_store.permissions')}</dt>
      <dd>{release.permissions.join(', ') || '—'}</dd>
      <dt>
        {t('magpie_store.dependencies')} ({release.dependencies.length})
      </dt>
      <dd>
        {release.dependencies.length
          ? release.dependencies.map((dep, index) => (
              <div key={index}>
                <strong>
                  {dep.package}@{dep.version}
                </strong>{' '}
                <code>{dep.integrity}</code>
              </div>
            ))
          : '—'}
      </dd>
    </dl>
  );
}

export function MagpiePlanDetails({ plan }: { plan: MagpiePlan }) {
  const { t, i18n } = useTranslation();
  return (
    <>
      <div className={styles.cardActions}>
        <strong>
          {plan.instance} · {t('magpie_store.revision')} {plan.revision}
        </strong>
        <span>
          {t('magpie_login.expires', {
            time: new Date(plan.expiresAt).toLocaleString(i18n.language),
          })}
        </span>
      </div>
      {plan.conflicts.length > 0 && (
        <div role="alert" className={styles.errorBox}>
          <span>
            {t('magpie_store.conflicts')}: {plan.conflicts.join(', ')}
          </span>
        </div>
      )}
      {plan.conflicts.includes('local_approval_required') && (
        <div className={styles.warningBox}>
          {t('magpie_store.local_approval')}
          <div>
            SHA-256: <code>{plan.next.digest}</code>
          </div>
        </div>
      )}
      {(plan.changes.includes('source_changed') ||
        magpieSourceChanged(plan.current, plan.next)) && (
        <div className={styles.warningBox} role="alert">
          {t('magpie_store.switch')}
          <div>
            {plan.current?.source} ({plan.current?.origin}) → {plan.next.source} ({plan.next.origin}
            )
          </div>
        </div>
      )}
      {plan.changes.length > 0 && (
        <div>
          {t('magpie_store.changes')}: {plan.changes.join(', ')}
        </div>
      )}
      <div className={styles.releaseDiff}>
        {plan.current && (
          <section>
            <strong>{t('magpie_store.current')}</strong>
            <ReleaseDetails release={plan.current} />
          </section>
        )}
        <section>
          <strong>{t('magpie_store.next')}</strong>
          <ReleaseDetails release={plan.next} />
        </section>
      </div>
    </>
  );
}

export function MagpiePlanDialog({
  selection,
  api,
  onClose,
  reload,
}: {
  selection: MagpieSelection;
  api: MagpieStoreApi;
  onClose: () => void;
  reload: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const notify = useNotificationStore((s) => s.showNotification);
  const clearCache = useConfigStore((s) => s.clearCache);
  const { row, action } = selection;
  const { target, grant } = row;
  const instance = target?.instance ?? grant!.instance;
  const [version, setVersion] = useState(
    action === 'pin' && row.installed ? (target?.current.version ?? '') : (row.entry?.latest ?? '')
  );
  const [plan, setPlan] = useState<MagpiePlan>();
  const [pending, setPending] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [expired, setExpired] = useState(false);
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);
  const uninstall = action === 'uninstall';
  const rollback = action === 'rollback';
  const valid = rollback || isExactMagpieVersion(version.trim());
  const title = t(
    action === 'install' || action === 'update'
      ? `plugin_store.${action}`
      : `magpie_store.${action}`
  );

  useEffect(() => {
    if (!plan) return;
    const timer = window.setTimeout(
      () => setExpired(true),
      Math.max(0, plan.expiresAt - Date.now())
    );
    return () => window.clearTimeout(timer);
  }, [plan]);

  const reset = () => {
    setPlan(undefined);
    setExpired(false);
    setConfirmed(false);
    setError('');
  };

  const submit = async () => {
    if (pending || stale || !api.isCurrent()) return;
    setPending(true);
    setError('');
    try {
      if (action === 'uninstall' && target) {
        await api.uninstall(target);
      } else if (plan && confirmed && !expired && !plan.conflicts.length) {
        await api.apply(plan);
      } else if (!plan && action !== 'uninstall' && valid) {
        const preview = await api.preview(
          action === 'rollback'
            ? { action, instance }
            : {
                action,
                instance,
                source: row.source,
                package: row.package,
                version: version.trim(),
              }
        );
        if (
          preview.current?.digest !== target?.current.digest ||
          (target && preview.revision !== target.revision) ||
          (rollback && preview.next.digest !== target?.previous?.digest)
        ) {
          setStale(true);
          setError(t('magpie_store.stale_plan'));
          await reload();
          return;
        }
        setPlan(preview);
        return;
      } else return;
      if (!api.isCurrent()) return;
      clearCache();
      notifyPluginResourcesChanged();
      notify(`${instance} · ${title}: ${t('common.success')}`, 'success');
      onClose();
      await reload();
    } catch (err) {
      if (!api.isCurrent()) return;
      const code =
        isRecord(err) && isRecord(err.details) && typeof err.details.error === 'string'
          ? err.details.error
          : '';
      const changed =
        code === 'preview_expired' ||
        code === 'store_conflict' ||
        (isRecord(err) && [410, 412].includes(Number(err.status)));
      const message = changed
        ? t('magpie_store.stale_plan')
        : code === 'candidate_rejected'
          ? t('magpie_store.candidate_rejected')
          : t('magpie_store.failed');
      setError(/^[a-z0-9_-]+$/i.test(code) ? `${message} (${code})` : message);
      if (plan || uninstall || changed) {
        setStale(true);
        await reload();
      }
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal
      open
      width={plan?.current ? 900 : 580}
      title={`Magpie · ${title}`}
      onClose={onClose}
      closeDisabled={pending}
      footer={
        <div className={styles.cardActions}>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            {t(stale ? 'common.close' : 'common.cancel')}
          </Button>
          {!stale && plan && (
            <Button variant="secondary" onClick={reset} disabled={pending}>
              {t('common.back')}
            </Button>
          )}
          {!stale && (
            <Button
              variant={uninstall || plan ? 'danger' : 'primary'}
              onClick={submit}
              loading={pending}
              disabled={
                plan ? !confirmed || expired || plan.conflicts.length > 0 : !uninstall && !valid
              }
            >
              {uninstall ? title : t(plan ? 'magpie_store.approve' : 'magpie_store.preview')}
            </Button>
          )}
        </div>
      }
    >
      <div className={styles.transaction}>
        {error && (
          <div role="alert" className={styles.errorBox}>
            {error}
          </div>
        )}
        {plan ? (
          <>
            <MagpiePlanDetails plan={plan} />
            {expired && (
              <div role="alert" className={styles.errorBox}>
                {t('magpie_store.stale_plan')}
              </div>
            )}
            <div className={styles.warningBox}>{t('magpie_store.risk')}</div>
            {!stale && !expired && !plan.conflicts.length && (
              <label className={styles.approval}>
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(event) => setConfirmed(event.target.checked)}
                  disabled={pending}
                />
                {t('magpie_store.trust')}
              </label>
            )}
          </>
        ) : (
          <>
            <strong>
              {t('magpie_store.instance')}: {instance}
            </strong>
            {target && (
              <div>
                {t('magpie_store.current')}: {target.current.source} · {target.current.package}@
                {target.current.version}
              </div>
            )}
            {uninstall ? (
              <div className={styles.warningBox}>{t('magpie_store.remove_hint')}</div>
            ) : rollback && target?.previous ? (
              <>
                <div>{t('magpie_store.rollback_hint')}</div>
                <ReleaseDetails release={target.previous} />
              </>
            ) : (
              <>
                <div>
                  {t('plugin_store.gate_source_label')}:{' '}
                  <strong>
                    {row.source} · {row.package}
                  </strong>
                </div>
                {grant &&
                  Object.entries(grant.providers).map(([from, to]) => (
                    <code key={from}>
                      {from} → {to}
                    </code>
                  ))}
                {target && !row.installed && (
                  <div className={styles.warningBox}>{t('magpie_store.switch')}</div>
                )}
                <Input
                  label={t('magpie_store.exact')}
                  value={version}
                  autoComplete="off"
                  placeholder="1.2.3"
                  error={version && !valid ? t('magpie_store.invalid_version') : undefined}
                  disabled={pending || stale || action === 'update'}
                  onChange={(event) => setVersion(event.target.value)}
                />
                {action === 'install' && <div>{t('magpie_store.disabled_hint')}</div>}
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
