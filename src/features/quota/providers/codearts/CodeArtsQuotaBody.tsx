/**
 * Shared CodeArts package, expiry and free pool meters.
 */

import { useTranslation } from 'react-i18next';
import { useNow } from '@/hooks/useNow';
import { buildResetDisplay } from '@/utils/quota';
import { QuotaResetLabel } from '../../components/QuotaResetLabel';
import type { CodeArtsQuotaState } from '@/types';
import { QuotaMeter } from '../../components/QuotaMeter';
import type { QuotaBodyProps } from '../../types';

export function CodeArtsQuotaBody({ quota, classes }: QuotaBodyProps<CodeArtsQuotaState>) {
  const { t, i18n } = useTranslation();
  const now = useNow();
  const language = i18n.resolvedLanguage;
  const rows = quota.rows ?? [];
  const plan = quota.plan ?? null;

  if (rows.length === 0) {
    return <div className={classes.quotaMessage}>{t('codearts_quota.empty_data')}</div>;
  }

  return (
    <>
      {plan && (
        <div className={classes.codexPlan}>
          <span className={classes.codexPlanItem}>
            <span className={classes.codexPlanLabel}>{t('codearts_quota.plan_label')}</span>
            <span className={classes.codexPlanValue}>{plan}</span>
          </span>
        </div>
      )}
      {rows.map((row, index) => {
        const reset = buildResetDisplay(null, row.resetAtMs, now, language);
        const expires =
          row.lapseAtMs && row.expiresAmount
            ? t('codearts_quota.expires_at', {
                amount: row.expiresAmount.toLocaleString(language),
                time: new Date(row.lapseAtMs).toLocaleString(language, {
                  dateStyle: 'short',
                  timeStyle: 'short',
                }),
              })
            : row.expiringAmount && row.expiringAmount > 0
              ? t('codearts_quota.expiring', {
                  amount: row.expiringAmount.toLocaleString(language),
                })
              : null;
        const total = row.total;
        const used = row.used;
        const remaining =
          total > 0 ? Math.max(0, Math.min(100, Math.round(((total - used) / total) * 100))) : null;
        const percentLabel = remaining === null ? '--' : `${remaining}%`;

        return (
          <div key={row.id} className={classes.quotaRow}>
            <div className={classes.quotaRowHeader} style={{ flexWrap: 'wrap', rowGap: 2 }}>
              <span className={classes.quotaModel} title={row.label}>
                {row.label}
              </span>
              <div className={classes.quotaMeta}>
                <span className={classes.quotaPercent}>{percentLabel}</span>
                <span className={classes.quotaAmount}>
                  {used.toLocaleString(language)} / {total.toLocaleString(language)}
                </span>
              </div>
            </div>
            <QuotaMeter percent={remaining} classes={classes} index={index} />
            {reset && (
              <div className={classes.quotaAmount}>
                {t('codearts_quota.resets')} <QuotaResetLabel display={reset} classes={classes} />
              </div>
            )}
            {expires && <div className={classes.quotaAmount}>{expires}</div>}
          </div>
        );
      })}
    </>
  );
}
