import {
  magpieError,
  type MagpieAccounts,
  type MagpieImportResult,
  type MagpieLoginError,
  type MagpieLoginMethods,
  type MagpieLoginSession,
} from '@/services/api/magpieAccounts';
import { createOAuthAttempts, type Scheduler } from './oauthAttempts';

export type MagpieLoginView =
  | { kind: 'loading' | 'submitting' }
  | { kind: 'methods'; choices: MagpieLoginMethods }
  | { kind: 'active'; session: MagpieLoginSession; link?: URL }
  | { kind: 'complete'; authId: string }
  | { kind: 'imported'; results: MagpieImportResult[]; saved: number }
  | { kind: 'failed'; error: MagpieLoginError | 'unsafe_url' };

export interface MagpieLogin {
  load(): Promise<void>;
  start(index: number, key: string): Promise<void>;
  answer(sequence: number, value: string): Promise<void>;
  import(texts: string[]): Promise<void>;
  close(): void;
}

export function magpieAuthorizationLink(raw: string) {
  if (!/^https:\/\/[^/@?#]+(?:[/?#]|$)/i.test(raw) || /[\s\\]/.test(raw)) return;
  try {
    const url = new URL(raw);
    if (url.protocol === 'https:' && url.host && !url.username && !url.password) return url;
  } catch {
    return;
  }
}

/** The server owns prompt selection and the single automatic callback. The client
 * can answer the current turn once, or observe a wait using GET, never replay a POST. */
export function createMagpieLogin(
  api: MagpieAccounts,
  target: string | undefined,
  scheduler: Scheduler,
  render: (view: MagpieLoginView) => void,
  saved: (count: number) => void
): MagpieLogin {
  const attempt = createOAuthAttempts(scheduler).begin('login');
  const { signal } = attempt;
  let view: MagpieLoginView = { kind: 'loading' };
  let pending: MagpieLoginSession | undefined;
  let expiry: number | undefined;

  const show = (next: MagpieLoginView) => {
    view = next;
    render(next);
  };
  const cancel = (state: string) => {
    // A dropped connection or already expired session leaves nothing for this client to retry.
    void api.cancel(state).catch(() => {});
  };
  const close = () => {
    attempt.invalidate();
    if (expiry !== undefined) scheduler.clearTimeout(expiry);
    expiry = undefined;
    if (pending) cancel(pending.state);
    pending = undefined;
  };
  const current = () => {
    if (!api.isCurrent()) close();
    return attempt.isCurrent();
  };
  const fail = (error: MagpieLoginError | 'unsafe_url') => {
    if (!current()) return;
    close();
    show({ kind: 'failed', error });
  };
  const failed = (error: unknown) => fail(magpieError(error));

  function receive(next: MagpieLoginSession, source: 'start' | 'answer' | 'poll') {
    const terminal = next.step === 'complete' || next.step === 'failed';
    if (!current()) {
      if (source === 'start' && !terminal) cancel(next.state);
      return false;
    }
    if (pending) {
      const sameTurn = source === 'poll' && next.step === 'wait';
      if (pending.state !== next.state || next.sequence !== pending.sequence + (sameTurn ? 0 : 1)) {
        fail('expired');
        return false;
      }
      if (sameTurn) return true;
    }
    if (terminal) {
      pending = undefined;
      if (next.step === 'complete' && next.authId && (!target || target === next.authId)) {
        close();
        show({ kind: 'complete', authId: next.authId });
        saved(1);
      } else {
        failed(next.error);
      }
      return false;
    }
    pending = next;
    const remaining = next.expiresAt - Date.now();
    if (!(remaining > 0)) {
      fail('expired');
      return false;
    }
    if (expiry === undefined) expiry = scheduler.setTimeout(() => fail('expired'), remaining);
    const link = next.url ? magpieAuthorizationLink(next.url) : undefined;
    if (next.url && !link) {
      fail('unsafe_url');
      return false;
    }
    if (next.step === 'wait') {
      attempt.poll(
        () => api.poll(next.state, signal),
        (status) => receive(status, 'poll'),
        failed,
        2000
      );
    } else if (next.step !== 'code') {
      const prompt = next.prompt;
      if (
        next.step !== 'prompt' ||
        !prompt?.key ||
        !['text', 'password', 'select'].includes(prompt.type) ||
        (prompt.type === 'select' && !prompt.options?.length)
      ) {
        fail('unavailable');
        return false;
      }
    }
    show({ kind: 'active', session: next, link });
    return false;
  }

  return {
    close,
    async load() {
      try {
        const choices = await api.methods(signal);
        if (!current()) return;
        if (target !== undefined) choices.canImport = false;
        if ((!choices.methods.length && !choices.canImport) || target === '') fail('unavailable');
        else show({ kind: 'methods', choices });
      } catch {
        fail('unavailable');
      }
    },
    async start(index, key) {
      if (!current() || view.kind !== 'methods') return;
      const method = view.choices.methods.find((item) => item.index === index);
      if (!method || (method.needsKey && !key.trim())) return;
      show({ kind: 'submitting' });
      try {
        receive(
          await api.start(
            { method: index, target, key: method.needsKey ? key : undefined },
            signal
          ),
          'start'
        );
      } catch (error) {
        failed(error);
      }
    },
    async answer(sequence, value) {
      if (
        !current() ||
        view.kind !== 'active' ||
        !pending ||
        pending.sequence !== sequence ||
        pending.step === 'wait'
      )
        return;
      if (Date.now() >= pending.expiresAt) return fail('expired');
      const answer =
        pending.step === 'code' ? { code: value } : { inputs: { [pending.prompt!.key]: value } };
      show({ kind: 'submitting' });
      try {
        receive(await api.answer(pending.state, { sequence, ...answer }, signal), 'answer');
      } catch (error) {
        failed(error);
      }
    },
    async import(texts) {
      if (!current() || view.kind !== 'methods' || !view.choices.canImport) return;
      if (texts.length > 64) return fail('too_large');
      if (!texts.length) return fail('invalid_input');
      show({ kind: 'submitting' });
      try {
        const results = await api.import(texts, signal);
        if (!current()) return;
        const count = results.reduce((n, item) => n + Number('authId' in item), 0);
        close();
        show({ kind: 'imported', results, saved: count });
        if (count) saved(count);
      } catch (error) {
        failed(error);
      }
    },
  };
}
