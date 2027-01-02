import { useTranslation } from 'react-i18next';
import type { PluginQuotaMetric, PluginQuotaState } from '@/types';
import { QuotaMeter } from '../../components/QuotaMeter';
import type { QuotaBodyProps } from '../../types';

const formatReset = (value: string | undefined): string => {
  if (!value) return '-';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
};

// Magpie encodes timestamps as numeric metrics in the existing plugin ABI.
// The unit alone is insufficient: other measurements can also be in ms.
const isTimeMetric = (metric: PluginQuotaMetric) =>
  metric.unit === 'ms' && /^(observed_at|plan_until|window_\d+_reset_at)$/.test(metric.key);

const formatMetric = (metric: PluginQuotaMetric, magpie?: boolean): string => {
  const value =
    metric.format === 'currency' && metric.currency
      ? new Intl.NumberFormat(undefined, { style: 'currency', currency: metric.currency }).format(
          metric.value
        )
      : new Intl.NumberFormat(
          undefined,
          magpie ? { maximumSignificantDigits: 12 } : { maximumFractionDigits: 2 }
        ).format(metric.value);
  return metric.unit ? `${value} ${metric.unit}` : value;
};

export function PluginQuotaBody({ quota, classes }: QuotaBodyProps<PluginQuotaState>) {
  const { t, i18n } = useTranslation();
  const plan =
    quota.subscription?.tierName || quota.subscription?.plan || quota.subscription?.tierId;
  const unknown =
    quota.magpie &&
    quota.groups.length === 0 &&
    !quota.summary.some(({ key }) => key === 'balance' || /^window_\d+_balance$/.test(key));

  return (
    <>
      {(plan || quota.summary.length > 0) && (
        <div className={classes.codexPlan}>
          {plan && (
            <span className={classes.codexPlanItem}>
              <span className={classes.codexPlanLabel}>{t('plugin_quota.plan_label')}</span>
              <span className={classes.codexPlanValue}>{plan}</span>
            </span>
          )}
          {quota.summary.map((metric) => {
            const instant = quota.magpie && isTimeMetric(metric) ? new Date(metric.value) : null;
            const label = !instant
              ? metric.label
              : metric.key === 'plan_until'
                ? t('minimax_quota.plan_expires')
                : metric.key === 'observed_at'
                  ? t('auth_files.cooldown_observed')
                  : metric.label.replace(/ \(Unix\)$/, '');
            const value = !instant
              ? formatMetric(metric, quota.magpie)
              : Number.isNaN(instant.getTime())
                ? t('magpie_login.quota_unknown')
                : instant.toLocaleString(i18n.language);
            return (
              <span key={metric.key} className={classes.codexPlanItem}>
                <span className={classes.codexPlanLabel}>{label}</span>
                <span className={classes.codexPlanValue}>{value}</span>
              </span>
            );
          })}
        </div>
      )}
      {unknown ? (
        <div className={classes.quotaMessage}>{t('magpie_login.quota_unknown')}</div>
      ) : !plan && quota.summary.length === 0 && quota.groups.length === 0 ? (
        <div className={classes.quotaMessage}>{t('plugin_quota.empty_data')}</div>
      ) : (
        quota.groups.map((group) => (
          <div key={group.id} className={classes.antigravityQuotaGroup}>
            <div className={classes.antigravityQuotaGroupHeader}>
              <span className={classes.antigravityQuotaGroupTitle}>{group.label}</span>
              {group.description && (
                <span className={classes.antigravityQuotaGroupDescription}>
                  {group.description}
                </span>
              )}
            </div>
            {group.buckets.map((bucket, index) => {
              const remaining = Math.max(0, Math.min(1, bucket.remainingFraction)) * 100;
              const percent = Math.round(remaining);
              return (
                <div key={bucket.id} className={classes.quotaRow}>
                  <div className={classes.quotaRowHeader}>
                    <span className={classes.quotaModel} title={bucket.description}>
                      {bucket.label}
                    </span>
                    <div className={classes.quotaMeta}>
                      <span className={classes.quotaPercent}>
                        {t('plugin_quota.remaining_percent', {
                          percent: quota.magpie && remaining > 0 && percent === 0 ? '<1' : percent,
                        })}
                      </span>
                      <span className={classes.quotaReset}>{formatReset(bucket.resetTime)}</span>
                    </div>
                  </div>
                  <QuotaMeter
                    percent={quota.magpie ? remaining : percent}
                    classes={classes}
                    index={index}
                  />
                </div>
              );
            })}
          </div>
        ))
      )}
    </>
  );
}
