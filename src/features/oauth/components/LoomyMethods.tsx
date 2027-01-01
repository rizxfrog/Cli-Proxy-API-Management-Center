import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { ProviderFlowState } from '../hooks/useOAuthFlows';
import styles from './OAuthFlowDialog.module.scss';

export interface LoomyActions {
  onMethod: (method: NonNullable<ProviderFlowState['loomyMethod']>) => void;
  onImport: (input: string | File) => void;
  onScan: () => void;
  onCancelScan: () => void;
}

interface Props extends LoomyActions {
  state: ProviderFlowState;
  children: ReactNode;
}

export function LoomyMethods({ state, children, onMethod, onImport, onScan, onCancelScan }: Props) {
  const { t } = useTranslation();
  const method = state.loomyMethod ?? 'sms';
  const active = state.state || state.polling || state.smsBusy;
  return (
    <div className={styles.stack}>
      <div className={styles.resultActions}>
        {(['sms', 'wechat', 'import'] as const).map((item) => (
          <button
            key={item}
            type="button"
            className={item === method ? styles.primary : styles.secondary}
            aria-pressed={item === method}
            disabled={item !== method && Boolean(active)}
            onClick={() => item !== method && onMethod(item)}
          >
            {item === 'sms' ? t('auth_login.method_sms') : t(`loomy_login_extra.${item}`)}
          </button>
        ))}
      </div>
      {state.error && <div className={styles.alert} role="alert">{state.error}</div>}
      {method === 'import' && <SessionImport state={state} onImport={onImport} />}
      {method === 'wechat' && (
        <>
          {!state.state ? (
            <button type="button" className={styles.primary} onClick={onScan} disabled={state.polling}>
              {state.polling ? t('common.loading') : t('loomy_login_extra.start')}
            </button>
          ) : (
            <>
              {state.wechatStep && !state.error && (
                <p role="status" className={styles.hint}>{t(`loomy_login_extra.${state.wechatStep}`)}</p>
              )}
              {state.url?.startsWith('data:image/') && !state.error && (
                <img className={styles.scanCode} width={220} src={state.url} alt={t('loomy_login_extra.waiting')} />
              )}
              {state.wechatStep === 'bind' && children}
              <button
                type="button"
                className={styles.secondary}
                onClick={onCancelScan}
                disabled={state.cancelling}
              >
                {state.cancelling ? t('common.loading') : t('common.cancel')}
              </button>
            </>
          )}
        </>
      )}
      {method === 'sms' && children}
    </div>
  );
}

function SessionImport({ state, onImport }: Pick<Props, 'state' | 'onImport'>) {
  const { t } = useTranslation();
  const id = useId();
  const [hasFile, setHasFile] = useState(false);
  const result = state.importResult;
  return (
    <form
      autoComplete="off"
      className={styles.stack}
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const source = form.elements.namedItem('source') as HTMLInputElement;
        const file = form.elements.namedItem('file') as HTMLInputElement;
        const input = file.files?.[0] ?? source.value.trim();
        if (!input || state.polling) return;
        form.reset();
        setHasFile(false);
        onImport(input);
      }}
    >
      <label className={styles.hint} htmlFor={id}>{t('loomy_login_extra.hint')}</label>
      <input
        id={id}
        className="input"
        type="password"
        name="source"
        autoComplete="new-password"
        disabled={hasFile || state.polling}
        required={!hasFile}
        pattern=".*\S.*"
      />
      <input
        type="file"
        name="file"
        aria-label={t('loomy_login_extra.file')}
        accept=".json,application/json"
        disabled={state.polling}
        onChange={(event) => {
          const chosen = Boolean(event.currentTarget.files?.length);
          const source = event.currentTarget.form?.elements.namedItem('source');
          if (chosen && source instanceof HTMLInputElement) source.value = '';
          setHasFile(chosen);
        }}
      />
      <button type="submit" className={styles.primary} disabled={state.polling}>
        {state.polling ? t('common.loading') : t('loomy_login_extra.submit')}
      </button>
      {result && (
        <div role="alert" className={styles.alert}>
          {t('loomy_login_extra.summary', { imported: result.imported, failed: result.failed })}
          <ul>
            {result.results.map((row) => row.status === 'error' && (
              <li key={row.index}>#{row.index + 1}: {row.error || t('common.unknown_error')}</li>
            ))}
          </ul>
        </div>
      )}
    </form>
  );
}
