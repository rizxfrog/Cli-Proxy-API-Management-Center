/**
 * Validation and type checking functions for quota management.
 */

import type { AuthFileItem } from '@/types';

export function normalizeQuotaProvider(raw: string): string {
  const key = raw.trim().toLowerCase().replace(/_/g, '-');
  // Unqualified CodeBuddy credentials historically used the CN billing endpoint.
  if (key === 'codebuddy') return 'codebuddy-cn';
  if (key === 'x-ai' || key === 'grok') return 'xai';
  // Kimi International (kimi.ai) accounts share Kimi's quota API on another host.
  if (key === 'kimi-ai') return 'kimi';
  return key;
}

export function resolveAuthProvider(file: AuthFileItem): string {
  return normalizeQuotaProvider(String(file.provider ?? file.type ?? ''));
}

export function isAntigravityFile(file: AuthFileItem): boolean {
  return resolveAuthProvider(file) === 'antigravity';
}

export function isClaudeFile(file: AuthFileItem): boolean {
  return resolveAuthProvider(file) === 'claude';
}

export function isCodexFile(file: AuthFileItem): boolean {
  return resolveAuthProvider(file) === 'codex';
}

export function isDevinFile(file: AuthFileItem): boolean {
  return resolveAuthProvider(file) === 'devin';
}

export function isKimiFile(file: AuthFileItem): boolean {
  return resolveAuthProvider(file) === 'kimi';
}

export function isXaiFile(file: AuthFileItem): boolean {
  return resolveAuthProvider(file) === 'xai';
}

export function isCodeBuddyCnFile(file: AuthFileItem): boolean {
  return resolveAuthProvider(file) === 'codebuddy-cn';
}

export function isDevEcoFile(file: AuthFileItem): boolean {
  return resolveAuthProvider(file) === 'deveco';
}

export function isCodeArtsFile(file: AuthFileItem): boolean {
  return resolveAuthProvider(file) === 'codearts';
}

/**
 * MiniMax Code credentials reach the quota page as the auth file's `type`
 * (`minimax` or `minimax-cn`), matching how the provider key is registered.
 */
export function isMinimaxFile(file: AuthFileItem): boolean {
  const provider = resolveAuthProvider(file);
  return provider === 'minimax' || provider === 'minimax-cn';
}

/**
 * Qoder CN credentials reach the quota page as a bare `qoder-cn` provider (the
 * auth file's `type`), matching how the provider key is registered. The quota
 * card tab id `qodercn` (shared with Qoder AI) is accepted as an alias.
 */
export function isQoderCNFile(file: AuthFileItem): boolean {
  const provider = resolveAuthProvider(file);
  return provider === 'qoder-cn' || provider === 'qodercn';
}

/**
 * Qoder AI credentials reach the quota page as a bare `qoder-ai` provider (the
 * auth file's `type`), matching how the provider key is registered. The quota
 * payload shape is identical to Qoder CN (the backend merges the same OpenAPI
 * reads from the international origin).
 */
export function isQoderAIFile(file: AuthFileItem): boolean {
  return resolveAuthProvider(file) === 'qoder-ai';
}

export function isCodeBuddyAiFile(file: AuthFileItem): boolean {
  return resolveAuthProvider(file) === 'codebuddy-ai';
}

export function isTraeFile(file: AuthFileItem): boolean {
  return resolveAuthProvider(file) === 'trae';
}

/**
 * FloatBoat credentials reach the quota page as a bare `floatboat` provider
 * (the auth file's `type`), matching how the provider key is registered.
 */
export function isFloatboatFile(file: AuthFileItem): boolean {
  return resolveAuthProvider(file) === 'floatboat';
}

export function isXiaohuanxiongFile(file: AuthFileItem): boolean {
  return resolveAuthProvider(file) === 'xiaohuanxiong';
}

export function isLobsteraiServerFile(file: AuthFileItem): boolean {
  return resolveAuthProvider(file) === 'lobsterai-server';
}

/**
 * Loomy credentials reach the quota page as a bare `loomy` provider (the auth
 * file's `type`), matching how the provider key is registered.
 */
export function isLoomyFile(file: AuthFileItem): boolean {
  return resolveAuthProvider(file) === 'loomy';
}

export function isAirJellyFile(file: AuthFileItem): boolean {
  return resolveAuthProvider(file) === 'airjelly';
}

export function isDumateFile(file: AuthFileItem): boolean {
  return resolveAuthProvider(file) === 'dumate';
}

/**
 * Providers rendered by a dedicated built-in quota card. These are exactly the
 * quota tab ids (minus 'plugin'); the card filters accept the regional
 * provider variants, e.g. the `qodercn` card covers qoder-cn + qoder-ai and
 * `minimax` covers minimax + minimax-cn.
 */
export const BUILT_IN_QUOTA_PROVIDERS: ReadonlySet<string> = new Set([
  'antigravity',
  'claude',
  'codex',
  'devin',
  'kimi',
  'meta',
  'xai',
  'codebuddy-cn',
  'codebuddy-ai',
  'codearts',
  'deveco',
  'qodercn',
  'minimax',
  'trae',
  'floatboat',
  'xiaohuanxiong',
  'lobsterai-server',
  'loomy',
  'airjelly',
  'dumate',
]);

// Raw v8 entries are grouped before normalization; use the same identity on
// either side of that boundary. Plugin IDs are case-sensitive.
const pluginId = (value: unknown) => {
  const id = typeof value === 'string' ? value.trim() : '';
  return id && id !== '.' && id !== '..' ? id : undefined;
};

export const getMagpieInstance = (file: AuthFileItem) =>
  pluginId(file.magpie_instance ?? file.magpieInstance);

export const getQuotaPluginId = (file: AuthFileItem) =>
  pluginId(file.quota_plugin_id ?? file.quotaPluginId);

export function isPluginQuotaFile(file: AuthFileItem): boolean {
  const supported = file.supportsQuota ?? file['supports_quota'];
  if (supported !== true && supported !== 'true' && supported !== '1') return false;
  const instance = getMagpieInstance(file);
  const provider = resolveAuthProvider(file);
  // A backend without the account marker still needs an explicit host selection
  // for reserved Magpie providers. Never discover a logical child by its name.
  if (instance || provider.startsWith('magpie-')) {
    const selected = getQuotaPluginId(file);
    if (!selected || (instance && selected !== instance)) return false;
    const advertised = file.quotaProvider ?? file.quota_provider;
    if (advertised && normalizeQuotaProvider(String(advertised)) !== provider) return false;
    return !isDisabledAuthFile(file) && file.requires_sign_in !== true;
  }
  return !BUILT_IN_QUOTA_PROVIDERS.has(provider);
}

export function isDisabledAuthFile(file: AuthFileItem): boolean {
  const raw = (file as { disabled?: unknown }).disabled;
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'number') return raw !== 0;
  if (typeof raw === 'string') return raw.trim().toLowerCase() === 'true';
  return false;
}
