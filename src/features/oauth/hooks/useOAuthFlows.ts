import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuthStore, useNotificationStore } from '@/stores';
import { airJellyApi, loomyApi, oauthApi, pluginsApi } from '@/services/api';
import { loomyLoginApi, type LoomyImportResult } from '@/services/api/loomyLogin';
import { pollLoomyWeChat } from '../loomyWeChat';
import { getErrorMessage, isRecord } from '@/utils/helpers';
import { notifyAuthFilesChanged } from '@/features/authFiles/authFilesEvents';
import { createOAuthAttempts, type OAuthAttempt } from '../oauthAttempts';
import { validateDevinCallback } from '../devinOAuth';
import { resolveCallbackUrl } from '../callbackUrl';
import {
  buildPluginOAuthProviderCards,
  type OAuthProviderCard,
  type PluginOAuthProviderCard,
} from '../providers';

export interface ProviderFlowState {
  url?: string;
  userCode?: string;
  qrStatus?: 'pending' | 'logging' | 'refreshed';
  state?: string;
  status?: 'waiting' | 'success' | 'error';
  error?: string;
  polling?: boolean;
  cancelling?: boolean;
  cancelError?: string;
  callbackUrl?: string;
  callbackSubmitting?: boolean;
  callbackStatus?: 'success' | 'error';
  callbackError?: string;
  /** Local validation failure shown below the input before submission. */
  callbackValidation?: string;
  /** Device identifiers from startAuth required for the TRAE loopback callback. */
  machineId?: string;
  deviceId?: string;
  /** Loomy SMS flow: the phone number the code was sent to. */
  phone?: string;
  /** Loomy SMS flow: the msg_id that must accompany the code. */
  msgId?: string;
  /** Loomy SMS flow: the code the operator is about to submit. */
  code?: string;
  /** Loomy SMS flow: the send step is in flight. */
  smsBusy?: boolean;
  loomyMethod?: 'sms' | 'wechat' | 'import';
  importResult?: LoomyImportResult;
  wechatStep?: 'waiting' | 'scanned' | 'bind';
  bindSent?: boolean;
  resendAt?: number;
  jwtSubmitting?: boolean;
  /** AirJelly email/password flow: the account being signed in or registered. */
  email?: string;
  /** AirJelly email/password flow: the password typed for login or signup. */
  password?: string;
  /** AirJelly signup flow: the emailed verification code. */
  signupCode?: string;
  /** AirJelly signup flow: confirmation is required before the credential exists. */
  signupPending?: boolean;
}

interface UseOAuthFlowsOptions {
  providerCards: OAuthProviderCard[];
  /**
   * Open dialogs display results inline without a duplicate toast and retain
   * successful logins until dismissal.
   */
  isFocused: (provider: string) => boolean;
}

const SUCCESS_RESET_DELAY_MS = 5000;
const POLL_INTERVAL_MS = 3000;

export const supportsSessionCancel = (provider: string) =>
  provider === 'devin' || provider === 'xiaohuanxiong' || provider === 'deveco';

const getAuthKey = (provider: string, suffix: string) =>
  `auth_login.${provider.replace('-', '_')}_${suffix}`;

/** Providers whose callback input differs enough from the generic loopback
 * story to need their own label, hint, and placeholder copy. */
export const DEDICATED_CALLBACK_COPY: ReadonlySet<string> = new Set([
  'xai',
  'devin',
  // FloatBoat lands on an aoe:// deep link the proxy cannot receive.
  'floatboat',
  // LobsterAI lands on a loopback callback the remote browser cannot hand to
  // the proxy.
  'lobsterai-server',
  // AirJelly pastes the desktop client's localhost callback URL.
  'airjelly',
]);

export const callbackTextKey = (
  provider: string,
  suffix: 'label' | 'hint' | 'placeholder'
): string =>
  DEDICATED_CALLBACK_COPY.has(provider)
    ? `auth_login.${provider.replace(/-/g, '_')}_callback_${suffix}`
    : `auth_login.oauth_callback_${suffix}`;

/** Providers bound to a dedicated callback endpoint that parses the pasted
 * credential payload itself instead of the generic redirect_url submit. */
const DEDICATED_CALLBACK_ENDPOINTS: Record<
  string,
  (state: string, redirectUrl: string, signal?: AbortSignal) => Promise<unknown>
> = {
  codearts: (state, redirectUrl, signal) =>
    oauthApi.submitCodeArtsCallback(state, redirectUrl, signal),
  cline: (state, redirectUrl, signal) => oauthApi.submitClineCallback(state, redirectUrl, signal),
};

function getErrorStatus(error: unknown): number | undefined {
  if (!isRecord(error)) return undefined;
  return typeof error.status === 'number' ? error.status : undefined;
}

/** Append enabled OAuth-capable plugins to the built-in providers. */
export function usePluginOAuthProviders(apiBase: string) {
  const [pluginProviders, setPluginProviders] = useState<PluginOAuthProviderCard[]>([]);

  useEffect(() => {
    let cancelled = false;
    pluginsApi
      .list()
      .then((response) => {
        if (!cancelled)
          setPluginProviders(buildPluginOAuthProviderCards(response.plugins, apiBase));
      })
      .catch(() => {
        if (!cancelled) setPluginProviders([]);
      });
    return () => {
      cancelled = true;
    };
  }, [apiBase]);

  return pluginProviders;
}

/**
 * Each provider owns an independent attempt. Once invalidated, requests
 * already in flight must not update state.
 */
export function useOAuthFlows({ providerCards, isFocused }: UseOAuthFlowsOptions) {
  const { t } = useTranslation();
  const { showNotification } = useNotificationStore();
  const [states, setStates] = useState<Record<string, ProviderFlowState>>({});
  /** Credentials added on this connection, including imports. */
  const [addedCount, setAddedCount] = useState(0);
  const recordCredentialAdded = useCallback(
    (saved = 1) => setAddedCount((count) => count + saved),
    []
  );
  const attempts = useRef(
    createOAuthAttempts({
      setTimeout: (callback, delay) => window.setTimeout(callback, delay),
      clearTimeout: (timer) => window.clearTimeout(timer),
    })
  );

  const clearTimers = useCallback(() => {
    attempts.current.invalidateAll();
  }, []);

  useEffect(() => {
    // Invalidate synchronously on connection changes, including a new key on
    // the same server. Never send cleanup requests through the new connection.
    const unsubscribe = useAuthStore.subscribe((current, previous) => {
      if (
        current.apiBase !== previous.apiBase ||
        current.managementKey !== previous.managementKey ||
        current.isAuthenticated !== previous.isAuthenticated
      ) {
        clearTimers();
        setStates({});
        setAddedCount(0);
      }
    });
    return () => {
      unsubscribe();
      clearTimers();
    };
  }, [clearTimers]);

  const providerText = (provider: string, suffix: string) => {
    const card = providerCards.find((item) => item.id === provider);
    return card?.kind === 'plugin'
      ? t(`auth_login.plugin_${suffix}`, { name: card.title })
      : t(getAuthKey(provider, suffix));
  };

  /** A toast is the only result feedback when the dialog is closed. */
  const notify = (provider: string, message: string, type: 'success' | 'error' | 'warning') => {
    if (!isFocused(provider)) showNotification(message, type);
  };

  const updateProviderState = (provider: string, next: Partial<ProviderFlowState>) => {
    setStates((prev) => ({
      ...prev,
      [provider]: { ...(prev[provider] ?? {}), ...next },
    }));
  };

  const resetProviderAttempt = (provider: string) => {
    attempts.current.get(provider)?.invalidate();
    setStates((prev) => ({ ...prev, [provider]: {} }));
  };

  const completeProviderAuth = (provider: string, importResult?: LoomyImportResult) => {
    const resetAttempt = attempts.current.begin(provider);
    notifyAuthFilesChanged();
    recordCredentialAdded(importResult?.imported);
    updateProviderState(provider, {
      url: undefined,
      state: undefined,
      status: 'success',
      error: undefined,
      polling: false,
      jwtSubmitting: false,
      cancelling: false,
      cancelError: undefined,
      callbackUrl: '',
      callbackSubmitting: false,
      callbackStatus: undefined,
      callbackError: undefined,
      callbackValidation: undefined,
      email: undefined,
      password: undefined,
      signupCode: undefined,
      signupPending: undefined,
      phone: undefined,
      code: undefined,
      msgId: undefined,
      wechatStep: undefined,
      bindSent: undefined,
      resendAt: undefined,
      importResult,
    });
    // Keep the success page until dismissal, but clear background successes automatically.
    resetAttempt.schedule(() => {
      if (!isFocused(provider)) resetProviderAttempt(provider);
    }, SUCCESS_RESET_DELAY_MS);
  };

  const startPolling = (provider: string, state: string, attempt: OAuthAttempt) => {
    attempt.poll(
      () => oauthApi.getAuthStatus(state, attempt.signal),
      (res) => {
        if (res.status === 'ok') {
          completeProviderAuth(provider);
          notify(provider, providerText(provider, 'oauth_status_success'), 'success');
        } else if (
          provider === 'xiaohuanxiong' &&
          res.status === 'wait' &&
          res.qr_status &&
          res.url
        ) {
          updateProviderState(provider, { url: res.url, qrStatus: res.qr_status });
        } else if (res.status === 'error') {
          if (supportsSessionCancel(provider)) {
            // Expired, denied and cancelled states cannot accept another callback.
            attempt.invalidate();
            updateProviderState(provider, {
              url: undefined,
              state: undefined,
              callbackUrl: '',
              callbackSubmitting: false,
              callbackStatus: undefined,
              callbackError: undefined,
              callbackValidation: undefined,
            });
          }
          updateProviderState(provider, { status: 'error', error: res.error, polling: false });
          notify(
            provider,
            `${providerText(provider, 'oauth_status_error')} ${res.error || ''}`,
            'error'
          );
        }
        return res.status === 'wait';
      },
      (err) => {
        updateProviderState(provider, {
          status: 'error',
          error: getErrorMessage(err),
          polling: false,
        });
      },
      POLL_INTERVAL_MS
    );
  };

  const cancelAuth = async (provider: string) => {
    const state = states[provider]?.state;
    if (!supportsSessionCancel(provider) || !state || states[provider]?.cancelling) return;
    // Replace the attempt before DELETE so late polls/callback submissions cannot
    // overwrite the cancellation result or a subsequent login.
    const attempt = attempts.current.begin(provider);
    updateProviderState(provider, {
      cancelling: true,
      cancelError: undefined,
      polling: true,
      callbackSubmitting: false,
      callbackStatus: undefined,
      callbackError: undefined,
      callbackValidation: undefined,
    });
    try {
      const result = await oauthApi.cancelSession(state, attempt.signal);
      if (!attempt.isCurrent()) return;
      if (result.cancelled) {
        resetProviderAttempt(provider);
        notify(provider, providerText(provider, 'oauth_cancelled'), 'success');
        return;
      }
      // A completed or expired session returns cancelled=false. Read its real
      // status rather than claiming cancellation or losing a completed login.
    } catch (err: unknown) {
      if (!attempt.isCurrent()) return;
      const message = getErrorMessage(err);
      updateProviderState(provider, { cancelError: message });
      notify(provider, `${providerText(provider, 'oauth_cancel_error')} ${message}`, 'error');
    }
    updateProviderState(provider, {
      cancelling: false,
      status: 'waiting',
      error: undefined,
    });
    startPolling(provider, state, attempt);
  };

  const loginDevEco = async (jwt: string) => {
    const provider = 'deveco';
    const attempt = attempts.current.begin(provider);
    updateProviderState(provider, { status: 'waiting', jwtSubmitting: true, error: undefined });
    try {
      const result = await oauthApi.loginDevEco(jwt, attempt.signal);
      if (!attempt.isCurrent()) return;
      if (result.status !== 'ok') throw new Error(providerText(provider, 'jwt_error'));
      completeProviderAuth(provider);
      notify(provider, providerText(provider, 'oauth_status_success'), 'success');
    } catch (err: unknown) {
      if (!attempt.isCurrent()) return;
      const error = getErrorMessage(err);
      updateProviderState(provider, { status: 'error', jwtSubmitting: false, error });
      notify(provider, `${providerText(provider, 'oauth_status_error')} ${error}`, 'error');
    }
  };

  const startAuth = async (provider: string) => {
    // A network error can stop polling while the server is still waiting. Require
    // explicit cancellation before replacing a pending local callback session.
    if ((provider === 'devin' || provider === 'deveco') && states[provider]?.state) return;
    // Another Loomy login must never resend the previous account's code.
    if (provider === 'loomy') {
      resetProviderAttempt(provider);
      return;
    }
    // AirJelly starts its Google OAuth session on a dedicated endpoint and is
    // completed by the pasted callback, so no status polling runs.
    if (provider === 'airjelly') {
      const attempt = attempts.current.begin(provider);
      updateProviderState(provider, {
        url: undefined,
        state: undefined,
        status: 'waiting',
        polling: false,
        error: undefined,
        callbackUrl: '',
        callbackStatus: undefined,
        callbackError: undefined,
        callbackValidation: undefined,
      });
      try {
        const res = await airJellyApi.startOAuth();
        if (!attempt.isCurrent()) return;
        updateProviderState(provider, { url: res.url, state: res.state });
      } catch (err: unknown) {
        if (!attempt.isCurrent()) return;
        const message = getErrorMessage(err);
        updateProviderState(provider, { status: 'error', error: message });
        notify(
          provider,
          `${providerText(provider, 'oauth_start_error')}${message ? ` ${message}` : ''}`,
          'error'
        );
      }
      return;
    }
    const attempt = attempts.current.begin(provider);
    updateProviderState(provider, {
      url: undefined,
      userCode: undefined,
      qrStatus: undefined,
      state: undefined,
      status: 'waiting',
      polling: true,
      cancelling: false,
      cancelError: undefined,
      error: undefined,
      callbackStatus: undefined,
      callbackError: undefined,
      callbackValidation: undefined,
      callbackUrl: '',
      callbackSubmitting: false,
    });
    try {
      const res = await oauthApi.startAuth(provider, attempt.signal);
      if (!attempt.isCurrent()) return;
      if (provider === 'xiaohuanxiong' && (res.flow !== 'qrcode' || !res.url)) {
        throw new Error(providerText(provider, 'qr_unsupported'));
      }
      if (!res.state) {
        const message = t('auth_login.missing_state');
        if (provider === 'deveco') throw new Error(message);
        updateProviderState(provider, {
          url: res.url,
          state: undefined,
          status: 'error',
          error: message,
          polling: false,
        });
        notify(provider, message, 'error');
        return;
      }
      updateProviderState(provider, {
        url: res.url,
        userCode: res.user_code,
        state: res.state,
        status: 'waiting',
        polling: true,
        machineId: res.machine,
        deviceId: res.device,
      });
      startPolling(provider, res.state, attempt);
    } catch (err: unknown) {
      if (!attempt.isCurrent()) return;
      const message = getErrorMessage(err);
      updateProviderState(provider, { status: 'error', error: message, polling: false });
      notify(
        provider,
        `${providerText(provider, 'oauth_start_error')}${message ? ` ${message}` : ''}`,
        'error'
      );
    }
  };

  const setCallbackInput = (provider: string, value: string) => {
    updateProviderState(provider, {
      callbackUrl: value,
      callbackStatus: undefined,
      callbackError: undefined,
      callbackValidation: undefined,
    });
  };

  const submitCallback = async (provider: string) => {
    const attempt = attempts.current.get(provider);
    if (!attempt?.isCurrent()) return;
    if (
      provider === 'devin' &&
      (states[provider]?.cancelling || states[provider]?.status !== 'waiting')
    ) {
      return;
    }
    const rejectInput = (key: string) =>
      updateProviderState(provider, { callbackValidation: t(key) });
    const callbackInput = (states[provider]?.callbackUrl || '').trim();
    if (!callbackInput) {
      rejectInput(
        provider === 'xai'
          ? 'auth_login.xai_callback_required'
          : 'auth_login.oauth_callback_required'
      );
      return;
    }
    if (provider === 'devin') {
      const callbackError = validateDevinCallback(callbackInput, states[provider]?.state);
      if (callbackError) {
        rejectInput(`auth_login.devin_callback_${callbackError}`);
        return;
      }
    }
    const redirectUrl = resolveCallbackUrl(provider, callbackInput, states[provider]?.state);
    if (!redirectUrl) {
      rejectInput(
        provider === 'xai' ? 'auth_login.xai_callback_state_missing' : 'auth_login.missing_state'
      );
      return;
    }
    updateProviderState(provider, {
      callbackSubmitting: true,
      callbackStatus: undefined,
      callbackError: undefined,
      callbackValidation: undefined,
    });
    const dedicated = DEDICATED_CALLBACK_ENDPOINTS[provider];
    if (dedicated) {
      // The deep link / loopback callback carries no state the proxy can see,
      // so submit the raw input and let the dedicated endpoint bind it to
      // this pending session.
      await dedicated(states[provider]?.state || '', redirectUrl, attempt.signal);
      if (!attempt.isCurrent()) return;
      updateProviderState(provider, { callbackSubmitting: false, callbackStatus: 'success' });
      notify(provider, t('auth_login.oauth_callback_success'), 'success');
      return;
    }
    if (provider === 'trae') {
      // TRAE posts the parsed code plus the device identity to its own endpoint
      // and completes the login synchronously.
      await oauthApi.submitTraeCallback(
        states[provider]?.state || '',
        redirectUrl,
        states[provider]?.machineId,
        states[provider]?.deviceId
      );
      completeProviderAuth(provider);
      notify(provider, providerText(provider, 'oauth_status_success'), 'success');
      return;
    }
    try {
      if (provider === 'airjelly') {
        // The dedicated endpoint binds the pasted localhost callback to the
        // pending Google session and completes the login synchronously.
        await airJellyApi.completeOAuth(states[provider]?.state || '', redirectUrl);
        if (!attempt.isCurrent()) return;
        completeProviderAuth(provider);
        notify(provider, providerText(provider, 'oauth_status_success'), 'success');
        return;
      }
      await oauthApi.submitCallback(provider, redirectUrl, attempt.signal);
      if (!attempt.isCurrent()) return;
      updateProviderState(provider, { callbackSubmitting: false, callbackStatus: 'success' });
      notify(provider, t('auth_login.oauth_callback_success'), 'success');
      // The backend only accepts callbacks for pending logins. If a failed status
      // request stopped polling, resume it so the card can report the outcome.
      const loginState = states[provider]?.state;
      if (loginState && !attempt.isPolling()) {
        updateProviderState(provider, { status: 'waiting', error: undefined, polling: true });
        startPolling(provider, loginState, attempt);
      }
    } catch (err: unknown) {
      if (!attempt.isCurrent()) return;
      const status = getErrorStatus(err);
      const message = getErrorMessage(err);
      const errorMessage =
        status === 404
          ? t('auth_login.oauth_callback_upgrade_hint', {
              defaultValue: 'Please update CLI Proxy API or check the connection.',
            })
          : message || undefined;
      updateProviderState(provider, {
        callbackSubmitting: false,
        callbackStatus: 'error',
        callbackError: errorMessage,
      });
      notify(
        provider,
        errorMessage
          ? `${t('auth_login.oauth_callback_error')} ${errorMessage}`
          : t('auth_login.oauth_callback_error'),
        'error'
      );
    }
  };

  const selectLoomyMethod = (loomyMethod: NonNullable<ProviderFlowState['loomyMethod']>) => {
    resetProviderAttempt('loomy');
    updateProviderState('loomy', { loomyMethod });
  };

  const importLoomy = async (source: string | File) => {
    const provider = 'loomy';
    const attempt = attempts.current.begin(provider);
    updateProviderState(provider, {
      status: 'waiting', polling: true, error: undefined, importResult: undefined,
    });
    try {
      if (typeof source !== 'string' && source.size > 1024 * 1024) {
        throw new Error(t('loomy_login_extra.too_large'));
      }
      const input = typeof source === 'string' ? source : await source.text();
      if (!attempt.isCurrent()) return;
      const result = await loomyLoginApi.importSessions(input.trim(), attempt.signal);
      if (!attempt.isCurrent()) return;
      const message = t('loomy_login_extra.summary', {
        imported: result.imported, failed: result.failed,
      });
      if (result.failed) {
        if (result.imported) {
          notifyAuthFilesChanged();
          setAddedCount((count) => count + result.imported);
        }
        // Keep row errors available even when the dialog was closed during import.
        updateProviderState(provider, { status: 'error', polling: false, importResult: result });
        notify(provider, message, result.imported ? 'warning' : 'error');
      } else {
        completeProviderAuth(provider, result);
        notify(provider, message, 'success');
      }
    } catch (err) {
      if (!attempt.isCurrent()) return;
      const error = getErrorMessage(err);
      updateProviderState(provider, { status: 'error', polling: false, error });
      notify(provider, error, 'error');
    }
  };

  const wechatError = (err: unknown) => {
    const expired = getErrorStatus(err) === 410;
    const error = expired ? t('loomy_login_extra.expired') : getErrorMessage(err);
    updateProviderState('loomy', {
      status: 'error', polling: false, smsBusy: false, cancelling: false, error,
      ...(expired && { state: undefined, url: undefined, wechatStep: undefined, code: '', bindSent: false }),
    });
    notify('loomy', error, 'error');
  };

  const startLoomyWeChat = async () => {
    const provider = 'loomy';
    const attempt = attempts.current.begin(provider);
    updateProviderState(provider, { status: 'waiting', polling: true, error: undefined });
    try {
      const { state, qr_image } = await loomyLoginApi.start(attempt.signal);
      if (!attempt.isCurrent()) return;
      updateProviderState(provider, { state, url: qr_image, wechatStep: 'waiting' });
      pollLoomyWeChat(attempt, state, loomyLoginApi.poll, (status) => {
        if (status === 'ok') {
          completeProviderAuth(provider);
          notify(provider, providerText(provider, 'oauth_status_success'), 'success');
        } else if (status === 'expired') {
          wechatError({ status: 410 });
        } else if (status === 'cancelled') {
          selectLoomyMethod('wechat');
        } else if (status === 'bind') {
          updateProviderState(provider, { wechatStep: 'bind', url: undefined, polling: false });
          notify(provider, t('loomy_login_extra.bind'), 'warning');
        } else {
          updateProviderState(provider, { wechatStep: status });
        }
      }, wechatError);
    } catch (err) {
      if (attempt.isCurrent()) wechatError(err);
    }
  };

  const cancelLoomyWeChat = async () => {
    const state = states.loomy?.state;
    if (!state) return;
    const attempt = attempts.current.begin('loomy');
    updateProviderState('loomy', { cancelling: true, smsBusy: false, error: undefined });
    try {
      await loomyLoginApi.cancel(state, attempt.signal);
      if (attempt.isCurrent()) selectLoomyMethod('wechat');
    } catch (err) {
      if (attempt.isCurrent()) wechatError(err);
    }
  };

  /**
   * Loomy step 1: request an SMS code. The response carries only a msg_id, which
   * the login step must echo back; nothing here is a credential.
   */
  const sendLoomyCode = async (provider: string) => {
    const phoneValue = (states[provider]?.phone || '').trim();
    if ((states[provider]?.resendAt ?? 0) > Date.now()) return;
    if (!phoneValue) {
      notify(provider, t('auth_login.loomy_missing_phone'), 'warning');
      return;
    }
    const attempt = attempts.current.begin(provider);
    updateProviderState(provider, {
      smsBusy: true,
      status: 'waiting',
      error: undefined,
      msgId: undefined,
      code: '',
    });
    try {
      const binding = states[provider];
      if (binding?.wechatStep === 'bind' && binding.state) {
        await loomyLoginApi.send(binding.state, phoneValue, attempt.signal);
        if (attempt.isCurrent()) {
          updateProviderState(provider, { smsBusy: false, bindSent: true, resendAt: Date.now() + 60_000 });
        }
        return;
      }
      const res = await loomyApi.requestSMSCode(phoneValue, attempt.signal);
      if (!attempt.isCurrent()) return;
      updateProviderState(provider, { smsBusy: false, msgId: res.msg_id });
    } catch (err: unknown) {
      if (!attempt.isCurrent()) return;
      const message = getErrorMessage(err);
      if (states[provider]?.wechatStep === 'bind') return wechatError(err);
      updateProviderState(provider, { smsBusy: false, status: 'error', error: message });
      notify(
        provider,
        `${t('auth_login.loomy_oauth_start_error')}${message ? ` ${message}` : ''}`,
        'error'
      );
    }
  };

  /**
   * Loomy step 2: submit the code. The backend persists the session and returns
   * only the auth file id, so no credential enters the page.
   */
  const submitLoomyCode = async (provider: string) => {
    const flowState = states[provider];
    const phoneValue = (flowState?.phone || '').trim();
    const codeValue = (flowState?.code || '').trim();
    const msgIdValue = (flowState?.msgId || '').trim();
    const bindingState = flowState?.bindSent ? flowState.state : undefined;
    if (!msgIdValue && !bindingState) {
      notify(provider, t('auth_login.loomy_missing_phone'), 'warning');
      return;
    }
    if (!codeValue) {
      notify(provider, t('auth_login.loomy_missing_code'), 'warning');
      return;
    }
    const attempt = attempts.current.begin(provider);
    updateProviderState(provider, { polling: true, status: 'waiting', error: undefined });
    try {
      if (bindingState) {
        await loomyLoginApi.verify(bindingState, codeValue, attempt.signal);
      } else {
        await loomyApi.login(phoneValue, codeValue, msgIdValue, attempt.signal);
      }
      if (!attempt.isCurrent()) return;
      completeProviderAuth(provider);
      notify(provider, t('auth_login.loomy_oauth_status_success'), 'success');
    } catch (err: unknown) {
      if (!attempt.isCurrent()) return;
      const message = getErrorMessage(err);
      if (bindingState) return wechatError(err);
      updateProviderState(provider, { polling: false, status: 'error', error: message });
      notify(
        provider,
        `${t('auth_login.loomy_login_error')}${message ? ` ${message}` : ''}`,
        'error'
      );
    }
  };

  // Never submit a code for a phone number that has since changed.
  const setSmsPhone = (provider: string, value: string) => {
    updateProviderState(provider, { phone: value, msgId: undefined, bindSent: false, code: '' });
  };

  const setSmsCode = (provider: string, value: string) => {
    updateProviderState(provider, { code: value, callbackError: undefined });
  };
  /**
   * AirJelly email/password login. The backend exchanges the credentials and
   * stores the auth file itself, so the login completes synchronously.
   */
  const loginAirJellyPassword = async (provider: string) => {
    const email = (states[provider]?.email || '').trim();
    const password = states[provider]?.password || '';
    if (!email || !password) {
      notify(provider, t('auth_login.airjelly_missing_login'), 'warning');
      return;
    }
    const attempt = attempts.current.begin(provider);
    updateProviderState(provider, { polling: true, error: undefined, status: 'waiting' });
    try {
      await airJellyApi.login(email, password);
      if (!attempt.isCurrent()) return;
      completeProviderAuth(provider);
      notify(provider, t('auth_login.airjelly_oauth_status_success'), 'success');
    } catch (err: unknown) {
      if (!attempt.isCurrent()) return;
      updateProviderState(provider, {
        polling: false,
        status: 'error',
        error: getErrorMessage(err),
      });
    }
  };

  /** AirJelly email registration; may pause for an emailed confirmation code. */
  const signupAirJelly = async (provider: string) => {
    const email = (states[provider]?.email || '').trim();
    const password = states[provider]?.password || '';
    if (!email || !password) {
      notify(provider, t('auth_login.airjelly_missing_login'), 'warning');
      return;
    }
    const attempt = attempts.current.begin(provider);
    updateProviderState(provider, { polling: true, error: undefined, status: 'waiting' });
    try {
      const result = await airJellyApi.signup(email, password);
      if (!attempt.isCurrent()) return;
      if (result.status === 'confirmation_required') {
        updateProviderState(provider, {
          polling: false,
          status: undefined,
          error: undefined,
          signupPending: true,
          password: '',
        });
        notify(provider, t('auth_login.airjelly_signup_check_email'), 'success');
      } else {
        completeProviderAuth(provider);
        notify(provider, t('auth_login.airjelly_oauth_status_success'), 'success');
      }
    } catch (err: unknown) {
      if (!attempt.isCurrent()) return;
      updateProviderState(provider, {
        polling: false,
        status: 'error',
        error: getErrorMessage(err),
      });
    }
  };

  /** AirJelly signup step 2: confirm the emailed code, which completes sign-in. */
  const verifyAirJellySignup = async (provider: string) => {
    const email = (states[provider]?.email || '').trim();
    const code = (states[provider]?.signupCode || '').trim();
    if (!email || !code) {
      notify(provider, t('auth_login.airjelly_missing_code'), 'warning');
      return;
    }
    const attempt = attempts.current.begin(provider);
    updateProviderState(provider, { polling: true, error: undefined });
    try {
      await airJellyApi.verifySignup(email, code);
      if (!attempt.isCurrent()) return;
      completeProviderAuth(provider);
      notify(provider, t('auth_login.airjelly_oauth_status_success'), 'success');
    } catch (err: unknown) {
      if (!attempt.isCurrent()) return;
      updateProviderState(provider, {
        polling: false,
        status: 'error',
        error: getErrorMessage(err),
      });
    }
  };

  const resendAirJellySignupCode = async (provider: string) => {
    const email = (states[provider]?.email || '').trim();
    if (!email) return;
    const attempt = attempts.current.begin(provider);
    updateProviderState(provider, { polling: true, error: undefined });
    try {
      await airJellyApi.resendSignupCode(email);
      if (!attempt.isCurrent()) return;
      updateProviderState(provider, { polling: false });
      notify(provider, t('auth_login.airjelly_signup_check_email'), 'success');
    } catch (err: unknown) {
      if (!attempt.isCurrent()) return;
      updateProviderState(provider, {
        polling: false,
        status: 'error',
        error: getErrorMessage(err),
      });
    }
  };

  const setAirJellyEmail = (provider: string, value: string) => {
    updateProviderState(provider, { email: value });
  };

  const setAirJellyPassword = (provider: string, value: string) => {
    updateProviderState(provider, { password: value });
  };

  const setAirJellySignupCode = (provider: string, value: string) => {
    updateProviderState(provider, { signupCode: value });
  };

  /** Reset successful logins on dismissal so the tile can start another attempt. */
  const dismissSuccess = (provider: string) => {
    if (states[provider]?.status === 'success') resetProviderAttempt(provider);
  };

  return {
    states,
    addedCount,
    recordCredentialAdded,
    providerText,
    startAuth,
    cancelAuth,
    submitCallback,
    setCallbackInput,
    selectLoomyMethod,
    importLoomy,
    startLoomyWeChat,
    cancelLoomyWeChat,
    sendLoomyCode,
    submitLoomyCode,
    loginDevEco,
    loginAirJellyPassword,
    signupAirJelly,
    verifyAirJellySignup,
    resendAirJellySignupCode,
    setAirJellyEmail,
    setAirJellyPassword,
    setAirJellySignupCode,
    setSmsPhone,
    setSmsCode,
    dismissSuccess,
  };
}
