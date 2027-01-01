import type { loomyLoginApi, WeChatStatus } from '@/services/api/loomyLogin';
import type { OAuthAttempt } from './oauthAttempts';

type Poll = typeof loomyLoginApi.poll;

/** Never poll again once the server hands the session over to SMS binding. */
export function pollLoomyWeChat(
  attempt: OAuthAttempt,
  state: string,
  poll: Poll,
  onStatus: (status: Exclude<WeChatStatus, 'retry' | 'waiting'>) => void,
  onError: (error: unknown) => void
) {
  attempt.poll(
    () => poll(state, attempt.signal),
    ({ status }) => {
      if (status === 'retry' || status === 'waiting') return true;
      onStatus(status);
      return status === 'scanned';
    },
    onError,
    1000
  );
}
