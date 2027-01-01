import { useTranslation } from 'react-i18next';
import { useNow } from '@/hooks/useNow';
import type { LoomyQuotaState } from '@/types';
import { buildResetDisplay } from '@/utils/quota';
import { QuotaMeter } from '../../components/QuotaMeter';
import { QuotaResetLabel } from '../../components/QuotaResetLabel';
import { loomyDailyRemaining } from '../../quotaTimelineModel';
import type { QuotaBodyProps } from '../../types';

const beijingTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai',
  dateStyle: 'short',
  timeStyle: 'short',
});

export function LoomyQuotaBody({ quota, classes }: QuotaBodyProps<LoomyQuotaState>) {
  const { t, i18n } = useTranslation();
  const now = useNow(quota.dailyResetAtMs !== undefined);
  if (quota.status !== 'success') {
    return <div className={classes.quotaMessage}>{t('loomy_quota.empty_data')}</div>;
  }

  const row = (label: string, value?: number, percent: number | null = null) => (
    <div className={classes.quotaRow}>
      <div className={classes.quotaRowHeader}>
        <span className={classes.quotaModel} title={label}>
          {label}
        </span>
        <div className={classes.quotaMeta}>
          {percent !== null && <span className={classes.quotaPercent}>{percent}%</span>}
          <span className={classes.quotaAmount}>
            {value === undefined ? t('loomy_quota.unknown') : value.toLocaleString(i18n.language)}
          </span>
        </div>
      </div>
      {percent !== null && <QuotaMeter percent={percent} classes={classes} index={0} />}
    </div>
  );
  const reset =
    quota.dailyResetAtMs === undefined
      ? null
      : buildResetDisplay(
          t('loomy_quota.daily_reset', { time: beijingTime.format(quota.dailyResetAtMs) }),
          quota.dailyResetAtMs,
          now,
          i18n.language
        );

  return (
    <>
      {row(t('loomy_quota.total_row'), quota.total)}
      {row(t('loomy_quota.permanent_row'), quota.permanent)}
      {row(t('loomy_quota.daily_row'), quota.daily, loomyDailyRemaining(quota))}
      {row(t('loomy_quota.daily_consumed_row'), quota.dailyConsumed)}
      {row(t('loomy_quota.daily_limit'), quota.dailyQuota)}
      {reset && (
        <div className={classes.quotaMessage}>
          <QuotaResetLabel display={reset} classes={classes} />
        </div>
      )}
      {quota.observedAtMs !== undefined && (
        <div className={classes.quotaMessage}>
          {t('loomy_quota.observed', { time: beijingTime.format(quota.observedAtMs) })}
        </div>
      )}
      <div className={classes.quotaMessage}>{t('loomy_quota.daily_hint')}</div>
    </>
  );
}
