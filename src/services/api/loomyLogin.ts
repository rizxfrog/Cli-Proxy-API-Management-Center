import { apiClient } from './client';

export interface LoomyImportResult {
  imported: number;
  failed: number;
  results: { index: number; status: 'ok' | 'error'; error?: string }[];
}

interface WeChatStart {
  status: 'waiting';
  state: string;
  qr_image: string;
  expires_in: number;
}

export type WeChatStatus = 'waiting' | 'scanned' | 'retry' | 'bind' | 'ok' | 'expired' | 'cancelled';

const wechat = <T>(body: Record<string, string>, signal: AbortSignal) =>
  apiClient.post<T>('/loomy-wechat', body, { signal, timeout: body.action === 'poll' ? 0 : 65_000 });

export const loomyLoginApi = {
  importSessions: (input: string, signal: AbortSignal) =>
    apiClient.post<LoomyImportResult>('/loomy-import', { input }, { signal, timeout: 0 }),
  start: (signal: AbortSignal) => wechat<WeChatStart>({ action: 'start' }, signal),
  poll: (state: string, signal: AbortSignal) =>
    wechat<{ status: WeChatStatus }>({ action: 'poll', state }, signal),
  send: (state: string, phone: string, signal: AbortSignal) =>
    wechat<{ status: 'sent' }>({ action: 'send', state, phone }, signal),
  verify: (state: string, code: string, signal: AbortSignal) =>
    wechat<{ status: 'ok' }>({ action: 'verify', state, code }, signal),
  cancel: (state: string, signal: AbortSignal) =>
    wechat<{ status: 'cancelled' }>({ action: 'cancel', state }, signal),
};
