import type { AuthFileItem } from '@/types';
import { normalizeRecentRequestAuthIndex } from '@/utils/recentRequests';
import { getMagpieInstance, getQuotaPluginId, isDevinFile, isPluginQuotaFile } from './validators';

const QUOTA_IDENTITY_SEPARATOR = '\0';

/**
 * Devin and backend quota providers can expose multiple credential identities
 * from one physical file, distinguished by auth_index.
 */
export function getQuotaCacheKey(file: AuthFileItem): string {
  const instance = getMagpieInstance(file);
  const plugin = isPluginQuotaFile(file);
  if (!instance && !plugin && !isDevinFile(file)) return file.name;
  const authIndex = normalizeRecentRequestAuthIndex(file.authIndex ?? file.auth_index);
  const key = `${file.name}${QUOTA_IDENTITY_SEPARATOR}${authIndex ?? ''}`;
  const selected = getQuotaPluginId(file);
  if (!instance && !(plugin && selected)) return key;
  // Keep filename first for mutation invalidation. A logical instance remains
  // part of account identity even when its quota capability goes offline.
  return `${key}${QUOTA_IDENTITY_SEPARATOR}${JSON.stringify([instance, selected, file.provider ?? file.type, file.id])}`;
}

/** Disambiguate same-name cards without ever falling back to account (a secret). */
export function getQuotaDisplayName(file: AuthFileItem): string {
  if (!isDevinFile(file) && !isPluginQuotaFile(file)) return file.name;
  const identity = file.email?.trim() || normalizeRecentRequestAuthIndex(file.authIndex);
  return identity ? `${file.name} · ${identity}` : file.name;
}

/** Resolve a cache identity back to the physical filename used by file mutations. */
export function getQuotaCacheFileName(key: string): string {
  const separatorIndex = key.indexOf(QUOTA_IDENTITY_SEPARATOR);
  return separatorIndex === -1 ? key : key.slice(0, separatorIndex);
}
