import { afterEach, describe, expect, mock, spyOn, test } from 'bun:test';
import { createInstance } from 'i18next';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { MagpieMethods, MagpieStep } from '@/features/oauth/components/MagpieLoginDialog';
import {
  createMagpieLogin,
  magpieAuthorizationLink,
  type MagpieLoginView,
} from '@/features/oauth/magpieLogin';
import en from '@/i18n/locales/en.json';
import { apiClient } from '@/services/api/client';
import { captureMagpieAccounts } from '@/services/api/magpieAccounts';

const spies: Array<{ mockRestore(): void }> = [];
afterEach(() => {
  for (const spy of spies.splice(0)) spy.mockRestore();
});

const base = '/plugins/js-mm.minimax-code';
const sessions = `${base}/login-sessions`;
const session = `${sessions}/session-1`;
const methods = {
  provider: 'magpie-cn',
  methods: [
    { type: 'unknown', label: 'Unsupported' },
    {
      type: 'api',
      label: 'Token',
      keyAsked: true,
      prompts: [{ type: 'password', key: 'static', message: 'Not applicable' }],
    },
    { type: 'oauth', label: 'Browser' },
    { type: 'api', label: 'Key' },
    { type: 'api', label: 'Public', keyless: true },
  ],
  import: true,
  single: false,
};
const status = (step: string, sequence = 1) => ({
  step,
  sequence,
  state: 'session-1',
  expires_at: new Date(Date.now() + 480_000).toISOString(),
});

function setup(target?: string) {
  const pinned = apiClient.captureConnection();
  const capture = spyOn(apiClient, 'captureConnection').mockReturnValue(pinned);
  const get = spyOn(pinned, 'get').mockRejectedValue(new Error('Unexpected GET'));
  const post = spyOn(pinned, 'post').mockRejectedValue(new Error('Unexpected POST'));
  const cancel = spyOn(pinned, 'delete').mockResolvedValue({});
  spies.push(capture, get, post, cancel);
  const timers = new Map<number, { callback: () => void; delay: number }>();
  let id = 0;
  const scheduler = {
    setTimeout(callback: () => void, delay: number) {
      timers.set(++id, { callback, delay });
      return id;
    },
    clearTimeout(timer: number) {
      timers.delete(timer);
    },
  };
  const tick = async () => {
    const [key, task] = [...timers.entries()].sort((a, b) => a[1].delay - b[1].delay)[0];
    timers.delete(key);
    task.callback();
    await Promise.resolve();
    await Promise.resolve();
  };
  const views: MagpieLoginView[] = [];
  const saved = mock();
  const login = createMagpieLogin(
    captureMagpieAccounts('js-mm.minimax-code'),
    target,
    scheduler,
    (view) => views.push(view),
    saved
  );
  return { get, post, cancel, timers, tick, views, saved, login };
}

async function render(element: ReactElement) {
  const i18n = createInstance();
  await i18n.init({ lng: 'en', resources: { en: { translation: en } } });
  return renderToStaticMarkup(createElement(I18nextProvider, { i18n }, element));
}

describe('Magpie account login', () => {
  test('preserves wire indices, hides import for reauthorization and only asks the server-selected prompt', async () => {
    const { login, get, post, views, saved, cancel } = setup('previous.json');
    get.mockResolvedValueOnce(methods);
    await login.load();
    expect(get.mock.calls[0][0]).toBe(`${base}/login-methods`);
    const picker = views[0];
    if (picker.kind !== 'methods') throw new Error('Expected method picker');
    expect(picker.choices.methods.map((item) => [item.index, item.needsKey])).toEqual([
      [1, false],
      [2, false],
      [3, true],
      [4, false],
    ]);
    const html = await render(
      createElement(MagpieMethods, {
        choices: picker.choices,
        onStart: login.start,
        onImport: login.import,
      })
    );
    expect(html).not.toContain(en.loomy_login_extra.submit);
    expect(html).not.toContain('type="password"');
    expect(html).not.toContain('Not applicable');
    await login.import(['must not create a new account']);
    post
      .mockResolvedValueOnce({
        ...status('prompt'),
        prompts: [
          {
            key: 'region',
            type: 'select',
            message: '<b>Choose</b>',
            options: [{ label: 'One', value: 'cn', hint: 'Review consent' }],
          },
        ],
      })
      .mockResolvedValueOnce({
        ...status('prompt', 2),
        prompts: [{ key: 'jwt', type: 'password', message: 'Token' }],
      })
      .mockResolvedValueOnce({ ...status('complete', 3), auth_id: 'previous.json' });
    await Promise.all([login.start(1, 'ignored'), login.start(1, 'ignored')]);
    const choice = views.at(-1)!;
    if (choice.kind !== 'active') throw new Error('Expected question');
    const options = await render(createElement(MagpieStep, { view: choice, onAnswer: mock() }));
    expect(options).toContain('&lt;b&gt;Choose&lt;/b&gt;');
    expect(options).toContain('Review consent');
    expect(options).toContain('required');
    expect(options).not.toContain('checked');
    await Promise.all([login.answer(1, 'cn'), login.answer(1, 'duplicate')]);
    const password = views.at(-1)!;
    if (password.kind !== 'active') throw new Error('Expected password');
    expect(await render(createElement(MagpieStep, { view: password, onAnswer: mock() }))).toContain(
      'type="password"'
    );
    await login.answer(1, 'stale');
    await login.answer(2, 'fixture-token');
    expect(post.mock.calls.map(([path, body]) => [path, JSON.parse(JSON.stringify(body))])).toEqual(
      [
        [sessions, { method: 1, target: 'previous.json' }],
        [`${session}/continue`, { sequence: 1, inputs: { region: 'cn' } }],
        [`${session}/continue`, { sequence: 2, inputs: { jwt: 'fixture-token' } }],
      ]
    );
    expect(saved.mock.calls).toEqual([[1]]);
    expect(cancel).not.toHaveBeenCalled();
    expect(JSON.stringify(views)).not.toContain('fixture-token');
  });

  test('only GET polls a wait and reports success once the automatic callback is saved', async () => {
    const { login, get, post, tick, timers, saved, cancel, views } = setup();
    get
      .mockResolvedValueOnce(methods)
      .mockResolvedValueOnce(status('wait'))
      .mockResolvedValueOnce({ ...status('complete', 2), auth_id: 'created.json' });
    post.mockResolvedValueOnce(status('wait'));
    await login.load();
    await login.start(2, '');
    await login.answer(1, 'not applicable');
    await tick();
    expect(saved).not.toHaveBeenCalled();
    await tick();
    expect(post).toHaveBeenCalledTimes(1);
    expect(get.mock.calls.map(([path]) => path)).toEqual([
      `${base}/login-methods`,
      session,
      session,
    ]);
    expect(views.at(-1)).toEqual({ kind: 'complete', authId: 'created.json' });
    expect(saved.mock.calls).toEqual([[1]]);
    expect(timers.size).toBe(0);
    login.close();
    expect(cancel).not.toHaveBeenCalled();
  });

  test('passes the pasted code verbatim in the one-time body and never retries an uncertain exchange', async () => {
    const { login, get, post, cancel, views, saved } = setup();
    get.mockResolvedValueOnce(methods);
    post
      .mockResolvedValueOnce({
        ...status('code'),
        url: 'https://id.example.test/authorize?state=opaque',
        instructions: '<img src=x onerror=alert(1)>',
      })
      .mockRejectedValueOnce({ message: 'fixture-code', apiCode: 'unexpected provider error' });
    await login.load();
    await login.start(2, '');
    const current = views.at(-1)!;
    if (current.kind !== 'active') throw new Error('Expected code entry');
    const form = await render(createElement(MagpieStep, { view: current, onAnswer: mock() }));
    expect(form).toContain('rel="noopener noreferrer"');
    expect(form).toContain('&lt;img src=x');
    expect(form).not.toContain('<img');
    expect(form).toContain('type="password"');
    await login.answer(1, 'fixture-code#state');
    await login.answer(1, 'fixture-code#state');
    expect(post.mock.calls.slice(1).map(([path, body]) => [path, body])).toEqual([
      [`${session}/continue`, { sequence: 1, code: 'fixture-code#state' }],
    ]);
    expect(views.at(-1)).toEqual({ kind: 'failed', error: 'failed' });
    expect(cancel.mock.calls).toEqual([[session]]);
    expect(saved).not.toHaveBeenCalled();
  });

  test('rejects unsafe authorization links and cancels the affected session', async () => {
    for (const link of [
      'javascript:alert(1)',
      'http://127.0.0.1/',
      '//login.test',
      'https://u:p@login.test',
      'https://fake.test\\@other.test',
      'data:text/html,x',
    ]) {
      expect(magpieAuthorizationLink(link)).toBeUndefined();
    }
    const { login, get, post, cancel, views, timers } = setup();
    get.mockResolvedValueOnce(methods);
    post.mockResolvedValueOnce({ ...status('wait'), url: 'https://user@example.test/' });
    await login.load();
    await login.start(2, '');
    expect(views.at(-1)).toEqual({ kind: 'failed', error: 'unsafe_url' });
    expect(cancel.mock.calls).toEqual([[session]]);
    expect(timers.size).toBe(0);
  });

  test('expires while awaiting a code and rejects late answers', async () => {
    const { login, get, post, cancel, tick, views } = setup();
    get.mockResolvedValueOnce(methods);
    post.mockResolvedValueOnce(status('code'));
    await login.load();
    await login.start(2, '');
    await tick();
    await login.answer(1, 'too late');
    login.close();
    expect(views.at(-1)).toEqual({ kind: 'failed', error: 'expired' });
    expect(post).toHaveBeenCalledTimes(1);
    expect(cancel.mock.calls).toEqual([[session]]);
  });

  test('a connection change discards late starts and cleans up with the original client', async () => {
    const { login, get, post, cancel, timers, views, saved } = setup();
    get.mockResolvedValueOnce(methods);
    post.mockResolvedValueOnce(status('wait'));
    await login.load();
    const request = login.start(3, 'fixture-key');
    const revision = apiClient.getConnectionRevision();
    spies.push(spyOn(apiClient, 'getConnectionRevision').mockReturnValue(revision + 1));
    await request;
    expect(post.mock.calls[0][1]).toMatchObject({ method: 3, key: 'fixture-key' });
    expect(cancel.mock.calls).toEqual([[session]]);
    expect(timers.size).toBe(0);
    expect(views.map((view) => view.kind)).toEqual(['methods', 'submitting']);
    expect(saved).not.toHaveBeenCalled();
  });

  test('closing a wait aborts an outstanding read and no late success updates the next login', async () => {
    const { login, get, post, cancel, tick, timers, saved } = setup();
    const { promise, resolve: finish } = Promise.withResolvers<unknown>();
    get.mockResolvedValueOnce(methods).mockReturnValueOnce(promise);
    post.mockResolvedValueOnce(status('wait'));
    await login.load();
    await login.start(2, '');
    await tick();
    login.close();
    finish({ ...status('complete', 2), auth_id: 'late.json' });
    await Promise.resolve();
    await Promise.resolve();
    expect(get.mock.calls[1][1]?.signal?.aborted).toBe(true);
    expect(saved).not.toHaveBeenCalled();
    expect(cancel.mock.calls).toEqual([[session]]);
    expect(timers.size).toBe(0);
  });

  test('imports without login methods and counts returned accounts, not input lines', async () => {
    const { login, get, post, saved, views } = setup();
    get.mockResolvedValueOnce({ ...methods, methods: null });
    post.mockResolvedValueOnce({
      results: [
        { auth_id: 'one.json' },
        { error: 'conflict' },
        { auth_id: 'two.json' },
        { error: 'untrusted payload' },
      ],
    });
    await login.load();
    await login.import(['single input']);
    expect(post.mock.calls[0].slice(0, 2)).toEqual([`${base}/import`, { texts: ['single input'] }]);
    expect(views.at(-1)).toEqual({
      kind: 'imported',
      saved: 2,
      results: [
        { authId: 'one.json' },
        { error: 'conflict' },
        { authId: 'two.json' },
        { error: 'failed' },
      ],
    });
    expect(saved.mock.calls).toEqual([[2]]);
  });

  test('does not silently truncate or split an oversized batch into additional writes', async () => {
    const { login, get, post, views } = setup();
    get.mockResolvedValueOnce(methods);
    await login.load();
    await login.import(Array(65).fill('input'));
    expect(views.at(-1)).toEqual({ kind: 'failed', error: 'too_large' });
    expect(post).not.toHaveBeenCalled();
  });

  test('an unrelated completion cannot replace the pending account', async () => {
    const { login, get, post, views, saved, cancel } = setup('selected.json');
    get.mockResolvedValueOnce(methods);
    post
      .mockResolvedValueOnce(status('code'))
      .mockResolvedValueOnce({
        ...status('complete', 2),
        state: 'other-session',
        auth_id: 'selected.json',
      });
    await login.load();
    await login.start(2, '');
    await login.answer(1, 'fixture-code');
    expect(views.at(-1)).toEqual({ kind: 'failed', error: 'expired' });
    expect(saved).not.toHaveBeenCalled();
    expect(cancel.mock.calls).toEqual([[session]]);
  });

  test('does not present login or import controls on an old backend', async () => {
    const { login, get, post, views } = setup();
    get.mockRejectedValueOnce({ status: 404 });
    await login.load();
    await login.start(0, '');
    await login.import(['input']);
    expect(views).toEqual([{ kind: 'failed', error: 'unavailable' }]);
    expect(post).not.toHaveBeenCalled();
  });
});
