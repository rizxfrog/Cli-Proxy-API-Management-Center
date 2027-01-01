import { describe, expect, test } from 'bun:test';
import { createOAuthAttempts } from '@/features/oauth/oauthAttempts';
import { pollLoomyWeChat } from '@/features/oauth/loomyWeChat';
import type { WeChatStatus } from '@/services/api/loomyLogin';

function setup() {
  let task: (() => void) | undefined;
  const attempts = createOAuthAttempts({
    setTimeout(callback) {
      task = callback;
      return 1;
    },
    clearTimeout() {
      task = undefined;
    },
  });
  return {
    attempt: attempts.begin('loomy'),
    async tick() {
      const next = task;
      task = undefined;
      if (!next) throw new Error('No scheduled poll');
      next();
      await Promise.resolve();
    },
    pending: () => Boolean(task),
  };
}

describe('Loomy WeChat login', () => {
  test('keeps the scanned state on retry and stops polling when SMS binding takes over', async () => {
    const { attempt, tick, pending } = setup();
    const statuses: WeChatStatus[] = ['waiting', 'scanned', 'retry', 'bind'];
    const events: unknown[] = [];
    pollLoomyWeChat(
      attempt,
      'test-state',
      async () => ({ status: statuses.shift()! }),
      (status) => events.push(status),
      (error) => events.push(error)
    );
    for (let i = 0; i < 4; i++) await tick();
    expect(events).toEqual(['scanned', 'bind']);
    expect(pending()).toBe(false);
    expect(attempt.isPolling()).toBe(false);
  });

  test('ignores late success after cancelling an in-flight poll', async () => {
    const { attempt, tick, pending } = setup();
    const events: unknown[] = [];
    const { promise, resolve } = Promise.withResolvers<{ status: 'ok' }>();
    pollLoomyWeChat(
      attempt,
      'test-state',
      () => promise,
      (status) => events.push(status),
      (error) => events.push(error)
    );
    await tick();
    attempt.invalidate();
    resolve({ status: 'ok' });
    await Promise.resolve();
    expect(events).toEqual([]);
    expect(pending()).toBe(false);
  });
});
