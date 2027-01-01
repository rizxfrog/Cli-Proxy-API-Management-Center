import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal } from '@/components/ui/Modal';
import { IconExternalLink, IconLoader2 } from '@/components/ui/icons';
import { callbackTextKey, supportsSessionCancel, type ProviderFlowState } from '../hooks/useOAuthFlows';
import { resolveFlowView, splitAuthUrl, type FlowView } from '../flowView';
import { BrandGlyph } from './BrandGlyph';
import { CopyButton } from './CopyButton';
import { LoomyMethods, type LoomyActions } from './LoomyMethods';
import styles from './OAuthFlowDialog.module.scss';

export interface DialogHeading {
  title: string;
  caption: string;
  icon: string;
}

export function DialogTitle({ title, caption, icon }: DialogHeading) {
  return (
    <span className={styles.heading}>
      <span className={styles.headingGlyph}>
        <BrandGlyph src={icon} size={22} className={styles.headingImage} />
      </span>
      <span className={styles.headingText}>
        <span className={styles.headingTitle}>{title}</span>
        <span className={styles.headingCaption}>{caption}</span>
      </span>
    </span>
  );
}

export interface SmsFlow extends LoomyActions {
  phone: string;
  code: string;
  msgId?: string;
  /** An SMS request is in flight. */
  sending?: boolean;
  /** Login or cancellation in progress. */
  busy?: boolean;
  onPhoneChange: (value: string) => void;
  onCodeChange: (value: string) => void;
  onSend: () => void;
  onSubmit: () => void;
}

export interface AirJellyFlow {
  email: string;
  password: string;
  signupCode: string;
  /** Email signup is awaiting code verification. */
  signupPending?: boolean;
  /** Email login or signup is in progress. */
  busy?: boolean;
  onEmailChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onSignupCodeChange: (value: string) => void;
  onPasswordLogin: () => void;
  onSignup: () => void;
  onVerify: () => void;
  onResend: () => void;
}

export interface OAuthFlowDialogProps {
  open: boolean;
  providerId: string;
  heading: DialogHeading;
  state: ProviderFlowState;
  /** Provider-specific `auth_login.<id>_<suffix>` or plugin template. */
  text: (suffix: string) => string;
  supportsCallback: boolean;
  /** Branded primary button and sign-up link. */
  sponsor?: { url: string; label: string };
  /** Loomy uses SMS, WeChat or session import instead of a URL callback. */
  sms?: SmsFlow;
  /** AirJelly email login and signup alongside Google OAuth. */
  airjelly?: AirJellyFlow;
  onDevEcoLogin?: (jwt: string) => void;
  onStart: () => void;
  onCancel: () => void;
  onCallbackChange: (value: string) => void;
  onCallbackSubmit: () => void;
  onViewAuthFiles: () => void;
  onClose: () => void;
}

export function OAuthFlowDialog(props: OAuthFlowDialogProps) {
  const { open, heading, state, onClose } = props;
  const view = resolveFlowView(state);

  return (
    <Modal
      open={open}
      onClose={onClose}
      width={500}
      className={props.sponsor ? `${styles.dialog} ${styles.sponsorDialog}` : styles.dialog}
      title={<DialogTitle {...heading} />}
      footer={
        view === 'flow' && !state.jwtSubmitting && (!state.loomyMethod || state.loomyMethod === 'sms')
          ? <FlowStatusBar {...props} />
          : undefined
      }
    >
      <div className={styles.view} key={view}>
        {view === 'success' ? <SuccessView {...props} /> : <FlowBody {...props} view={view} />}
      </div>
    </Modal>
  );
}

function ProviderHint({ text, sponsor }: Pick<OAuthFlowDialogProps, 'text' | 'sponsor'>) {
  const { t } = useTranslation();
  return (
    <p className={styles.hint}>
      {text('oauth_hint')}
      {sponsor && (
        <>
          {' '}
          <span className={styles.signUpPrompt}>{t('auth_login.sign_up_prompt')}</span>
          <a
            className={styles.inlineLink}
            href={sponsor.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            {sponsor.label}
            <IconExternalLink size={11} aria-hidden="true" />
          </a>
        </>
      )}
    </p>
  );
}

function FlowBody(props: OAuthFlowDialogProps & { view: Exclude<FlowView, 'success'> }) {
  const { t } = useTranslation();
  const { view, providerId, state, text, onStart } = props;
  const isDevin = providerId === 'devin';

  // Unmount credential inputs when the dialog closes, without stopping background work.
  if (props.sms) {
    return props.open ? (
      <LoomyMethods state={state} {...props.sms}>
        <SmsBody {...props} />
      </LoomyMethods>
    ) : null;
  }
  if (state.jwtSubmitting) return <p role="status">{text('jwt_waiting')}</p>;

  if (view !== 'flow') {
    return (
      <div className={styles.stack}>
        <ProviderHint text={text} sponsor={props.sponsor} />
        {view === 'failed' && (
          <div className={styles.alert} role="alert">
            {text('oauth_status_error')} {state.error || ''}
          </div>
        )}
        {props.onDevEcoLogin ? (
          props.open && (
            <DevEcoForm text={text} onStart={onStart} onLogin={props.onDevEcoLogin} />
          )
        ) : (
          <div>
            <button type="button" className={styles.primary} onClick={onStart}>
              {view === 'failed' ? t('auth_login.restart_login') : text('oauth_button')}
            </button>
          </div>
        )}
        {props.airjelly && <AirJellyForm airjelly={props.airjelly} />}
      </div>
    );
  }

  return (
    <div className={styles.stack}>
      <ProviderHint text={text} sponsor={props.sponsor} />
      {isDevin && state.state && state.status === 'error' && (
        <div className={styles.alert} role="alert">
          {t('auth_login.devin_oauth_retry_hint')}
        </div>
      )}
      {state.cancelError && (
        <div className={styles.alert} role="alert">
          {text('oauth_cancel_error')} {state.cancelError}
        </div>
      )}
      {providerId === 'xiaohuanxiong' ? (
        state.url && (
          <QRCodeSVG
            className={styles.scanCode}
            value={state.url}
            size={224}
            marginSize={4}
            level="M"
            role="img"
            aria-label={text('qr_method')}
          />
        )
      ) : (
        <ol className={styles.steps}>
          <OpenStep {...props} />
          {state.userCode && (
            <Step title={t('auth_login.step_enter_device_code')}>
              <div className={styles.codeRow}>
                <output className={styles.code} aria-label={t('auth_login.device_code_label')}>
                  {state.userCode}
                </output>
                <CopyButton
                  value={state.userCode}
                  label={t('auth_login.device_code_copy')}
                  showLabel
                />
              </div>
            </Step>
          )}
          {props.supportsCallback && <CallbackStep {...props} />}
        </ol>
      )}
      {props.airjelly && <AirJellyForm airjelly={props.airjelly} />}
    </div>
  );
}

function DevEcoForm({
  text,
  onStart,
  onLogin,
}: Pick<OAuthFlowDialogProps, 'text' | 'onStart'> & { onLogin: (jwt: string) => void }) {
  const [accepted, setAccepted] = useState(false);
  const [jwt, setJwt] = useState('');
  const jwtId = useId();
  return (
    <div className={styles.stack}>
      <div className={styles.alert}>{text('risk')}</div>
      <label className={styles.hint}>
        <input
          type="checkbox"
          checked={accepted}
          onChange={(event) => setAccepted(event.target.checked)}
        />{' '}
        {text('consent')}
      </label>
      <div>
        <button type="button" className={styles.primary} disabled={!accepted} onClick={onStart}>
          {text('oauth_button')}
        </button>
      </div>
      <label className={styles.stepTitle} htmlFor={jwtId}>
        {text('jwt_label')}
      </label>
      <input
        id={jwtId}
        className={`input ${styles.callbackInput}`}
        type="password"
        autoComplete="off"
        spellCheck={false}
        value={jwt}
        onChange={(event) => setJwt(event.target.value)}
      />
      <div>
        <button
          type="button"
          className={styles.secondary}
          disabled={!accepted || !jwt.trim()}
          onClick={() => onLogin(jwt)}
        >
          {text('jwt_submit')}
        </button>
      </div>
    </div>
  );
}

function Step({
  title,
  titleFor,
  aside,
  children,
}: {
  title: string;
  titleFor?: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className={styles.step}>
      <span className={styles.stepIndex} aria-hidden="true" />
      <div className={styles.stepBody}>
        <div className={styles.stepHead}>
          {titleFor ? (
            <label className={styles.stepTitle} htmlFor={titleFor}>
              {title}
            </label>
          ) : (
            <span className={styles.stepTitle}>{title}</span>
          )}
          {aside}
        </div>
        {children}
      </div>
    </li>
  );
}

function OpenStep({ state, text }: OAuthFlowDialogProps) {
  const { t } = useTranslation();
  const url = state.url;
  const parts = url ? splitAuthUrl(url) : null;

  return (
    <Step title={t('auth_login.step_open_auth_page')}>
      <div className={styles.urlField} aria-busy={!url}>
        {parts ? (
          <span className={styles.urlText} title={url}>
            <span className={styles.urlHost}>{parts.host}</span>
            <span className={styles.urlRest}>{parts.rest}</span>
          </span>
        ) : (
          <span className={styles.urlSkeleton} aria-label={t('auth_login.generating_link')} />
        )}
        {url && <CopyButton value={url} label={text('copy_link')} />}
      </div>
      <div>
        <button
          type="button"
          className={styles.primary}
          disabled={!url}
          onClick={() => url && window.open(url, '_blank', 'noopener,noreferrer')}
        >
          {text('open_link')}
          <IconExternalLink size={14} aria-hidden="true" />
        </button>
      </div>
    </Step>
  );
}

function CallbackStep({
  providerId,
  state,
  onCallbackChange,
  onCallbackSubmit,
}: OAuthFlowDialogProps) {
  const { t } = useTranslation();
  const inputId = useId();
  const hintId = useId();
  const feedbackId = useId();
  const isDevin = providerId === 'devin';
  const disabled = !state.url || (isDevin && (state.cancelling || state.status !== 'waiting'));
  const hintKey = callbackTextKey(providerId, 'hint');
  const placeholderKey = callbackTextKey(providerId, 'placeholder');

  const feedback = state.callbackValidation
    ? { tone: 'error' as const, message: state.callbackValidation }
    : state.callbackStatus === 'error'
      ? {
          tone: 'error' as const,
          message: `${t('auth_login.oauth_callback_status_error')} ${state.callbackError || ''}`,
        }
      : state.callbackStatus === 'success' && state.status === 'waiting'
        ? { tone: 'success' as const, message: t('auth_login.oauth_callback_status_success') }
        : null;

  return (
    <Step
      title={t(callbackTextKey(providerId, 'label'))}
      titleFor={inputId}
      aside={<span className={styles.optional}>{t('auth_login.optional_step')}</span>}
    >
      <p className={styles.stepHint} id={hintId}>
        {t(hintKey)}
      </p>
      <form
        className={styles.callbackRow}
        onSubmit={(event) => {
          event.preventDefault();
          onCallbackSubmit();
        }}
      >
        <input
          id={inputId}
          className={`input ${styles.callbackInput}`}
          value={state.callbackUrl || ''}
          onChange={(event) => onCallbackChange(event.target.value)}
          placeholder={t(placeholderKey)}
          disabled={disabled}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={feedback?.tone === 'error'}
          aria-describedby={feedback ? `${feedbackId} ${hintId}` : hintId}
        />
        <button
          type="submit"
          className={styles.secondary}
          disabled={disabled || state.callbackSubmitting}
        >
          {state.callbackSubmitting && (
            <IconLoader2 size={14} className={styles.spinning} aria-hidden="true" />
          )}
          {t('auth_login.oauth_callback_button')}
        </button>
      </form>
      {feedback && (
        <p
          id={feedbackId}
          className={feedback.tone === 'error' ? styles.feedbackError : styles.feedbackSuccess}
          role={feedback.tone === 'error' ? 'alert' : 'status'}
        >
          {feedback.message}
        </p>
      )}
    </Step>
  );
}

function SmsBody(props: OAuthFlowDialogProps) {
  const { state, text, sms } = props;
  const phoneId = useId();
  const codeId = useId();
  const [remaining, setRemaining] = useState(0);
  useEffect(() => {
    const deadline = state.resendAt;
    if (!deadline) return;
    const update = () => {
      const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemaining(seconds);
      if (!seconds) window.clearInterval(timer);
    };
    const timer = window.setInterval(update, 1000);
    update();
    return () => window.clearInterval(timer);
  }, [state.resendAt]);
  if (!sms) return null;
  const sent = sms.msgId || state.bindSent;
  return (
    <div className={styles.stack}>
      {!state.wechatStep && <ProviderHint text={text} />}
      <ol className={styles.steps}>
        <Step title={text('phone_label')} titleFor={phoneId}>
          <p className={styles.stepHint}>{text('phone_hint')}</p>
          <input
            id={phoneId}
            className={`input ${styles.callbackInput}`}
            value={sms.phone}
            onChange={(event) => sms.onPhoneChange(event.target.value)}
            placeholder={text('phone_placeholder')}
            inputMode="numeric"
            autoComplete="tel"
            maxLength={11}
            disabled={sms.sending || sms.busy}
          />
          <div>
            <button
              type="button"
              className={styles.primary}
              onClick={sms.onSend}
              disabled={sms.sending || sms.busy || remaining > 0 || !sms.phone.trim()}
            >
              {sms.sending && (
                <IconLoader2 size={14} className={styles.spinning} aria-hidden="true" />
              )}
              {sent ? text('resend_code') : text('send_code')}
              {remaining > 0 && ` (${remaining})`}
            </button>
          </div>
        </Step>
        {sent && (
          <Step title={text('code_label')} titleFor={codeId}>
            <p className={styles.stepHint}>{text('code_hint')}</p>
            <input
              id={codeId}
              className={`input ${styles.callbackInput}`}
              value={sms.code}
              onChange={(event) => sms.onCodeChange(event.target.value)}
              placeholder={text('code_placeholder')}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={8}
              disabled={sms.busy || sms.sending}
            />
            <div>
              <button
                type="button"
                className={styles.secondary}
                onClick={sms.onSubmit}
                disabled={sms.busy || sms.sending || !sms.code.trim()}
              >
                {sms.busy && (
                  <IconLoader2 size={14} className={styles.spinning} aria-hidden="true" />
                )}
                {text('submit')}
              </button>
            </div>
          </Step>
        )}
      </ol>
    </div>
  );
}

function AirJellyForm({ airjelly }: Pick<OAuthFlowDialogProps, 'airjelly'>) {
  const { t } = useTranslation();
  const emailId = useId();
  const passwordId = useId();
  const codeId = useId();
  if (!airjelly) return null;
  return (
    <div className={styles.stack}>
      <ol className={styles.steps}>
        <Step title={t('auth_login.airjelly_email')} titleFor={emailId}>
          <input
            id={emailId}
            className={`input ${styles.callbackInput}`}
            type="email"
            value={airjelly.email}
            onChange={(event) => airjelly.onEmailChange(event.target.value)}
            autoComplete="email"
            disabled={airjelly.busy}
          />
        </Step>
        <Step title={t('auth_login.airjelly_password')} titleFor={passwordId}>
          <input
            id={passwordId}
            className={`input ${styles.callbackInput}`}
            type="password"
            value={airjelly.password}
            onChange={(event) => airjelly.onPasswordChange(event.target.value)}
            autoComplete="current-password"
            disabled={airjelly.busy}
          />
          <div className={styles.callbackRow}>
            <button
              type="button"
              className={styles.secondary}
              onClick={airjelly.onPasswordLogin}
              disabled={airjelly.busy}
            >
              {airjelly.busy && (
                <IconLoader2 size={14} className={styles.spinning} aria-hidden="true" />
              )}
              {t('auth_login.airjelly_password_login')}
            </button>
            <button
              type="button"
              className={styles.secondary}
              onClick={airjelly.onSignup}
              disabled={airjelly.busy}
            >
              {t('auth_login.airjelly_signup')}
            </button>
          </div>
        </Step>
        {airjelly.signupPending && (
          <Step title={t('auth_login.airjelly_signup_code')} titleFor={codeId}>
            <p className={styles.stepHint}>{t('auth_login.airjelly_signup_check_email')}</p>
            <input
              id={codeId}
              className={`input ${styles.callbackInput}`}
              value={airjelly.signupCode}
              onChange={(event) => airjelly.onSignupCodeChange(event.target.value)}
              inputMode="numeric"
              autoComplete="one-time-code"
              disabled={airjelly.busy}
            />
            <div className={styles.callbackRow}>
              <button
                type="button"
                className={styles.primary}
                onClick={airjelly.onVerify}
                disabled={airjelly.busy}
              >
                {airjelly.busy && (
                  <IconLoader2 size={14} className={styles.spinning} aria-hidden="true" />
                )}
                {t('auth_login.airjelly_signup_verify')}
              </button>
              <button
                type="button"
                className={styles.secondary}
                onClick={airjelly.onResend}
                disabled={airjelly.busy}
              >
                {t('auth_login.airjelly_signup_resend')}
              </button>
            </div>
          </Step>
        )}
      </ol>
    </div>
  );
}

function FlowStatusBar({ providerId, state, text, sms, onStart, onCancel }: OAuthFlowDialogProps) {
  const { t } = useTranslation();
  const failed = state.status === 'error';
  const generating = !failed && !state.url && !sms;
  // Cancel the pending server session before starting another attempt.
  const canCancel = supportsSessionCancel(providerId) && Boolean(state.state);
  const waitingLabel =
    state.qrStatus === 'logging'
      ? 'qr_scanned'
      : state.qrStatus === 'refreshed'
        ? 'qr_refreshed'
        : 'oauth_status_waiting';

  return (
    <div className={styles.statusBar} data-tone={failed ? 'error' : 'waiting'}>
      <p className={styles.statusText} role="status" aria-live="polite">
        {generating ? (
          <IconLoader2 size={13} className={styles.spinning} aria-hidden="true" />
        ) : (
          <span className={styles.statusDot} aria-hidden="true" />
        )}
        <span className={styles.statusLabel}>
          {generating
            ? t('auth_login.generating_link')
            : failed
              ? `${text('oauth_status_error')} ${state.error || ''}`
              : text(waitingLabel)}
        </span>
      </p>
      {canCancel ? (
        <button
          type="button"
          className={styles.ghost}
          onClick={onCancel}
          disabled={state.cancelling}
        >
          {state.cancelling && (
            <IconLoader2 size={13} className={styles.spinning} aria-hidden="true" />
          )}
          {text('oauth_cancel')}
        </button>
      ) : failed ? (
        <button type="button" className={styles.ghost} onClick={onStart}>
          {t('auth_login.restart_login')}
        </button>
      ) : (
        <span className={styles.statusAside}>{t('auth_login.waiting_background_hint')}</span>
      )}
    </div>
  );
}

function SuccessView({ text, state, onStart, onViewAuthFiles }: OAuthFlowDialogProps) {
  const { t } = useTranslation();
  return (
    <div className={styles.result} role="status">
      <svg className={styles.successMark} viewBox="0 0 52 52" aria-hidden="true">
        <circle className={styles.successRing} cx="26" cy="26" r="24" />
        <path className={styles.successCheck} d="M16 27l7 7 14-15" />
      </svg>
      <div className={styles.resultTitle}>{text('oauth_status_success')}</div>
      <p className={styles.resultHint}>
        {state.importResult
          ? t('loomy_login_extra.summary', { imported: state.importResult.imported, failed: 0 })
          : t('auth_login.success_saved_hint')}
      </p>
      <div className={styles.resultActions}>
        <button type="button" className={styles.secondary} onClick={onViewAuthFiles}>
          {t('auth_login.view_auth_files')}
        </button>
        <button type="button" className={styles.primary} onClick={onStart}>
          {t('auth_login.login_another_account')}
        </button>
      </div>
    </div>
  );
}
