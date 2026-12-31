import { useTranslation } from 'react-i18next';
import { useNow } from '@/hooks/useNow';
import type { DevEcoQuotaState } from '@/types';
import { buildResetDisplay } from '@/utils/quota';
import { QuotaMeter } from '../../components/QuotaMeter';
import { QuotaResetLabel } from '../../components/QuotaResetLabel';
import { collectRows, pickUrgentRowId } from '../../resetSchedule';
import type { QuotaBodyProps } from '../../types';

export function DevEcoQuotaBody({ quota, classes }: QuotaBodyProps<DevEcoQuotaState>) {
  const { t, i18n } = useTranslation();
  const { rows, observedAtMs } = quota;
  const now = useNow(rows?.some((row) => row.resetAtMs !== undefined) ?? false);
  if (!rows?.length) {
    return <div className={classes.quotaMessage}>{t('deveco_quota.empty_data')}</div>;
  }
  const locale = i18n.resolvedLanguage;
  const amount = (value: number) => value.toLocaleString(locale, { maximumFractionDigits: 8 });
  const soonest = pickUrgentRowId(collectRows(rows, 'row'), now);
  return (
    <>
      {rows.map((row, index) => {
        const { used, total } = row;
        const left = row.id === 'credits' ? row.balance : row.total - row.used;
        const percent = total && total > 0 ? Math.max(0, Math.min(100, (left / total) * 100)) : null;
        const reset = buildResetDisplay(null, row.resetAtMs, now, locale);
        const soon = row.id === soonest;
        return (
          <div
            key={row.id}
            className={classes.quotaRow}
            title={soon ? t('quota_management.soonest_row_hint') : undefined}
          >
            <div className={classes.quotaRowHeader}>
              <span className={classes.quotaModel}>
                {t(row.id === 'credits' ? 'deveco_quota.credits' : row.labelKey)}
              </span>
              <div className={classes.quotaMeta}>
                <span className={classes.quotaPercent}>
                  {row.id === 'credits'
                    ? amount(row.balance)
                    : percent !== null && `${Math.round(percent)}%`}
                </span>
              </div>
            </div>
            {percent !== null && <QuotaMeter percent={percent} classes={classes} index={index} />}
            {(used !== undefined || total !== undefined) && (
              <span className={classes.quotaAmount}>
                {t('deveco_quota.usage', {
                  used: used === undefined ? '—' : amount(used),
                  total: total === undefined ? '—' : amount(total),
                })}
              </span>
            )}
            {reset && (
              <div className={classes.quotaMeta}>
                <QuotaResetLabel display={reset} classes={classes} soon={soon} />
              </div>
            )}
          </div>
        );
      })}
      {observedAtMs !== undefined && (
        <div className={classes.quotaMessage}>
          {t('deveco_quota.observed', { time: new Date(observedAtMs).toLocaleString(locale) })}
        </div>
      )}
    </>
  );
}
