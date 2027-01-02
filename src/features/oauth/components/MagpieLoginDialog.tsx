import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { notifyAuthFilesChanged } from '@/features/authFiles/authFilesEvents';
import {
  captureMagpieAccounts,
  type MagpieLoginMethods,
  type MagpieLoginPrompt,
} from '@/services/api/magpieAccounts';
import { useAuthStore } from '@/stores/useAuthStore';
import { formatDateTimeValue } from '@/utils/format';
import { createMagpieLogin, type MagpieLogin, type MagpieLoginView } from '../magpieLogin';
import { CopyButton } from './CopyButton';
import { DialogTitle } from './OAuthFlowDialog';
import styles from './OAuthFlowDialog.module.scss';
import formStyles from './MagpieLoginDialog.module.scss';

interface Props {
  pluginId: string;
  target?: string;
  onClose: () => void;
  onSuccess: (saved?: number) => void;
}

export function MagpieLoginDialog(props: Props) {
  // Changing the account or logical provider must also discard uncontrolled form values.
  return <AccountDialog key={JSON.stringify([props.pluginId, props.target])} {...props} />;
}

function AccountDialog({ pluginId, target, onClose, onSuccess }: Props) {
  const { t, i18n } = useTranslation();
  const [view, setView] = useState<MagpieLoginView>({ kind: 'loading' });
  const [run, setRun] = useState(0);
  const flow = useRef<MagpieLogin | null>(null);
  const closeOnSwitch = useEffectEvent(onClose);
  const success = useEffectEvent(onSuccess);

  useEffect(() => {
    const api = captureMagpieAccounts(pluginId);
    const login = createMagpieLogin(api, target, window, setView, (count) => {
      notifyAuthFilesChanged();
      success(count);
    });
    flow.current = login;
    const unsubscribe = useAuthStore.subscribe((next, previous) => {
      if (
        !api.isCurrent() ||
        next.connectionStatus === 'connecting' ||
        next.apiBase !== previous.apiBase ||
        next.managementKey !== previous.managementKey ||
        next.isAuthenticated !== previous.isAuthenticated
      ) {
        login.close();
        closeOnSwitch();
      }
    });
    void login.load();
    return () => {
      unsubscribe();
      login.close();
      flow.current = null;
    };
  }, [pluginId, target, run]);

  const close = () => {
    flow.current?.close();
    onClose();
  };
  const finished = view.kind === 'complete' || view.kind === 'imported' || view.kind === 'failed';

  return (
    <Modal
      open
      onClose={close}
      width={500}
      className={`${styles.dialog} ${formStyles.dialog}`}
      title={
        <DialogTitle
          icon=""
          title={target ? t('magpie_login.reauthorize') : t('magpie_login.title')}
          caption={pluginId}
        />
      }
      footer={
        <div className={styles.statusBar}>
          {view.kind === 'active' ? (
            <span className={styles.statusText}>
              {t('magpie_login.expires', {
                time: formatDateTimeValue(view.session.expiresAt, i18n.language),
              })}
            </span>
          ) : finished ? (
            <button
              type="button"
              className={styles.secondary}
              onClick={() => {
                setView({ kind: 'loading' });
                setRun((value) => value + 1);
              }}
            >
              {t('auth_login.restart_login')}
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            className={finished ? styles.primary : styles.ghost}
            onClick={close}
          >
            {t(finished ? 'common.close' : 'common.cancel')}
          </button>
        </div>
      }
    >
      <div className={`${styles.stack} ${formStyles.body}`}>
        {target && (
          <p className={styles.hint}>
            {t('magpie_login.target')} <bdi>{target}</bdi>
          </p>
        )}
        {(view.kind === 'loading' || view.kind === 'submitting') && (
          <p role="status" className={styles.hint}>
            {t('common.loading')}
          </p>
        )}
        {view.kind === 'methods' && (
          <MagpieMethods
            choices={view.choices}
            onStart={(index, key) => void flow.current?.start(index, key)}
            onImport={(texts) => void flow.current?.import(texts)}
          />
        )}
        {view.kind === 'active' && (
          <MagpieStep
            key={view.session.sequence}
            view={view}
            onAnswer={(value) => void flow.current?.answer(view.session.sequence, value)}
          />
        )}
        {view.kind === 'failed' && (
          <div className={styles.alert} role="alert">
            {t(`magpie_login.${view.error}`)}
          </div>
        )}
        {view.kind === 'complete' && (
          <div role="status" className={styles.stack}>
            <strong>{t('auth_login.success_saved_hint')}</strong>
            <bdi>{view.authId}</bdi>
          </div>
        )}
        {view.kind === 'imported' && (
          <div role="status">
            <strong>
              {t('loomy_login_extra.summary', {
                imported: view.saved,
                failed: view.results.length - view.saved,
              })}
            </strong>
            <ol>
              {view.results.map((item, index) => (
                <li key={index}>
                  {'authId' in item ? (
                    <bdi>{item.authId}</bdi>
                  ) : (
                    <span className={styles.feedbackError}>{t(`magpie_login.${item.error}`)}</span>
                  )}
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </Modal>
  );
}

export function MagpieMethods({
  choices,
  onStart,
  onImport,
}: {
  choices: MagpieLoginMethods;
  onStart: (index: number, key: string) => void;
  onImport: (texts: string[]) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [index, setIndex] = useState(choices.methods[0]?.index ?? -1);
  const selected = choices.methods.find((method) => method.index === index);
  return (
    <form
      className={styles.stack}
      method="post"
      autoComplete="off"
      onSubmit={(event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        if (selected) {
          onStart(selected.index, String(fields.get('key') ?? ''));
        } else {
          const text = String(fields.get('texts') ?? '');
          onImport(
            (fields.has('multiline') ? [text] : text.split(/\r?\n/)).filter((line) => line.trim())
          );
        }
      }}
    >
      <p className={styles.hint}>{t('magpie_login.notice')}</p>
      {choices.single && <p className={styles.stepHint}>{t('magpie_login.single')}</p>}
      <fieldset className={formStyles.choices}>
        <legend>
          {t('magpie_login.method')} · <bdi>{choices.provider}</bdi>
        </legend>
        {choices.methods.map((method) => (
          <label key={method.index}>
            <input
              type="radio"
              name="method"
              checked={index === method.index}
              onChange={() => setIndex(method.index)}
            />
            <bdi>{method.label}</bdi>
          </label>
        ))}
        {choices.canImport && (
          <label>
            <input type="radio" name="method" checked={!selected} onChange={() => setIndex(-1)} />
            {t('loomy_login_extra.submit')}
          </label>
        )}
      </fieldset>
      {selected?.needsKey && (
        <Input
          key={selected.index}
          type="password"
          name="key"
          label={t('common.api_key')}
          placeholder={selected.placeholder}
          required
          pattern=".*\S.*"
          autoComplete="new-password"
        />
      )}
      {!selected && choices.canImport && (
        <div className={formStyles.batch}>
          <label htmlFor={id} className={styles.hint}>
            {t('magpie_login.import_hint')}
          </label>
          <textarea
            id={id}
            className="input"
            rows={5}
            name="texts"
            required
            spellCheck={false}
            autoComplete="off"
            autoCapitalize="none"
          />
          <label>
            <input type="checkbox" name="multiline" /> {t('magpie_login.multiline')}
          </label>
        </div>
      )}
      <button type="submit" className={styles.primary}>
        {t(selected ? 'common.login' : 'loomy_login_extra.submit')}
      </button>
    </form>
  );
}

export function MagpieStep({
  view: { session, link },
  onAnswer,
}: {
  view: Extract<MagpieLoginView, { kind: 'active' }>;
  onAnswer: (value: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      {session.instructions && (
        <p className={`${styles.hint} ${formStyles.instructions}`} dir="auto">
          {session.instructions}
        </p>
      )}
      {link && (
        <div className={styles.codeRow}>
          <a
            className={styles.inlineLink}
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
          >
            {t('auth_login.plugin_open_link')} · <bdi>{link.origin}</bdi>
          </a>
          <CopyButton value={link.href} label={t('auth_login.plugin_copy_link')} />
        </div>
      )}
      {session.step === 'wait' ? (
        <p className={styles.statusText} role="status">
          <span className={styles.statusDot} />
          {t('auth_login.plugin_oauth_status_waiting')}
        </p>
      ) : (
        <form
          className={styles.stack}
          method="post"
          autoComplete="off"
          onSubmit={(event) => {
            event.preventDefault();
            const answer = new FormData(event.currentTarget).get('answer');
            if (typeof answer === 'string') onAnswer(answer);
          }}
        >
          {session.step === 'code' ? (
            <Input
              type="password"
              label={t('magpie_login.code')}
              name="answer"
              autoComplete="one-time-code"
              required
              pattern=".*\S.*"
            />
          ) : (
            session.prompt && <Question prompt={session.prompt} />
          )}
          <button type="submit" className={styles.primary}>
            {t('magpie_login.continue')}
          </button>
        </form>
      )}
    </>
  );
}

function Question({ prompt }: { prompt: MagpieLoginPrompt }) {
  const label = prompt.message || prompt.key;
  if (prompt.type === 'select') {
    // Do not preselect a region, consent, or risk acknowledgement on the user's behalf.
    return (
      <fieldset className={formStyles.choices}>
        <legend>{label}</legend>
        {prompt.placeholder && <p className={styles.hint}>{prompt.placeholder}</p>}
        {prompt.options?.map((option, index) => (
          <label key={index}>
            <input type="radio" name="answer" value={option.value} required />
            <span>
              <bdi>{option.label || option.value}</bdi>
              {option.hint && <small>{option.hint}</small>}
            </span>
          </label>
        ))}
      </fieldset>
    );
  }
  return (
    <Input
      name="answer"
      type={prompt.type === 'password' ? 'password' : 'text'}
      label={label}
      placeholder={prompt.placeholder}
      autoComplete={prompt.type === 'password' ? 'new-password' : 'off'}
      spellCheck={false}
      autoCapitalize="none"
    />
  );
}
