import { isRecord } from '@/utils/helpers';
import { apiClient } from './client';

export interface MagpieLoginMethod {
  index: number;
  label: string;
  needsKey: boolean;
  placeholder?: string;
}

export interface MagpieLoginPrompt {
  key: string;
  type: 'text' | 'password' | 'select';
  message: string;
  placeholder?: string;
  options?: { label: string; value: string; hint?: string }[];
}

export interface MagpieLoginMethods {
  methods: MagpieLoginMethod[];
  provider: string;
  single: boolean;
  canImport: boolean;
}

export interface MagpieLoginSession {
  step: 'prompt' | 'code' | 'wait' | 'complete' | 'failed';
  state: string;
  sequence: number;
  expiresAt: number;
  instructions?: string;
  url?: string;
  prompt?: MagpieLoginPrompt;
  authId?: string;
  error?: string;
}

export type MagpieLoginError =
  'expired' | 'unavailable' | 'invalid_input' | 'too_large' | 'conflict' | 'network' | 'failed';
export type MagpieImportResult = { authId: string } | { error: MagpieLoginError };

export interface MagpieAccounts {
  isCurrent(): boolean;
  methods(signal: AbortSignal): Promise<MagpieLoginMethods>;
  start(
    input: { method: number; target?: string; key?: string },
    signal: AbortSignal
  ): Promise<MagpieLoginSession>;
  answer(
    state: string,
    input: { sequence: number; inputs?: Record<string, string>; code?: string },
    signal: AbortSignal
  ): Promise<MagpieLoginSession>;
  poll(state: string, signal: AbortSignal): Promise<MagpieLoginSession>;
  cancel(state: string): Promise<unknown>;
  import(texts: string[], signal: AbortSignal): Promise<MagpieImportResult[]>;
}

interface WireStatus extends Omit<MagpieLoginSession, 'expiresAt' | 'prompt' | 'authId'> {
  expires_at: string;
  prompts?: MagpieLoginPrompt[];
  auth_id?: string;
}

function normalizeStatus(status: WireStatus): MagpieLoginSession {
  if (
    typeof status.state !== 'string' ||
    !/^[\w-]+$/.test(status.state) ||
    !Number.isSafeInteger(status.sequence) ||
    status.sequence < 1
  ) {
    throw new Error('Invalid login session');
  }
  return {
    step: status.step,
    state: status.state,
    sequence: status.sequence,
    expiresAt: Date.parse(status.expires_at),
    instructions: status.instructions,
    url: status.url,
    prompt: status.prompts?.[0],
    authId: status.auth_id,
    error: status.error,
  };
}

/** Only display known public error categories, never a plugin message or an echoed credential. */
export function magpieError(error: unknown): MagpieLoginError {
  const code = isRecord(error) ? error.apiCode : error;
  switch (code) {
    case 'invalid_session':
    case 'expired':
      return 'expired';
    case 'runtime_unavailable':
    case 'not_found':
    case 'unsupported':
      return 'unavailable';
    case 'invalid_input':
    case 'too_large':
    case 'conflict':
    case 'network':
      return code;
    default:
      return 'failed';
  }
}

/** A session and all cleanup, including a late DELETE, belong to the initiating connection. */
export function captureMagpieAccounts(pluginId: string): MagpieAccounts {
  const revision = apiClient.getConnectionRevision();
  const client = apiClient.captureConnection();
  const base = `/plugins/${encodeURIComponent(pluginId)}`;
  const sessions = `${base}/login-sessions`;
  const session = (state: string) => `${sessions}/${encodeURIComponent(state)}`;

  return {
    isCurrent: () => apiClient.getConnectionRevision() === revision,
    async methods(signal) {
      const data = await client.get<{
        provider: string;
        methods:
          | {
              type: string;
              label: string;
              keyless?: boolean;
              keyAsked?: boolean;
              placeholder?: string;
            }[]
          | null;
        single: boolean;
        import: boolean;
      }>(`${base}/login-methods`, { signal });
      // Method positions are wire IDs. Never renumber them or use the static prompts:
      // ask(), conditions and validation live in the supervisor, one question per turn.
      const methods: MagpieLoginMethod[] = [];
      data.methods?.forEach((method, index) => {
        if (method.type === 'api' || method.type === 'oauth') {
          methods.push({
            index,
            label: method.label || method.type,
            needsKey: method.type === 'api' && !method.keyless && !method.keyAsked,
            placeholder: method.placeholder,
          });
        }
      });
      return {
        methods,
        provider: data.provider,
        single: data.single,
        canImport: data.import === true,
      };
    },
    async start(input, signal) {
      return normalizeStatus(
        await client.post<WireStatus>(sessions, input, { signal, timeout: 0 })
      );
    },
    async answer(state, input, signal) {
      return normalizeStatus(
        await client.post<WireStatus>(`${session(state)}/continue`, input, { signal, timeout: 0 })
      );
    },
    async poll(state, signal) {
      return normalizeStatus(await client.get<WireStatus>(session(state), { signal }));
    },
    cancel: (state) => client.delete(session(state)),
    async import(texts, signal) {
      const { results } = await client.post<{ results: { auth_id?: string; error?: string }[] }>(
        `${base}/import`,
        { texts },
        { signal, timeout: 0 }
      );
      // A plugin can expand or combine entries. Never zip these results with the submitted secrets.
      return results.map((item) =>
        item.auth_id && !item.error ? { authId: item.auth_id } : { error: magpieError(item.error) }
      );
    },
  };
}
