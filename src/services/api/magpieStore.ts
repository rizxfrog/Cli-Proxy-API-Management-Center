import { isRecord } from '@/utils/helpers';

export interface MagpieEntry {
  package: string;
  name: string;
  kind: string;
  latest: string;
  providers: string[];
  summary: { en: string; zh: string };
}

export interface MagpieSource {
  id: string;
  type: string;
  repository: string;
  ref: string;
  subdir: string;
  enabled: boolean;
  checkedAt: string;
  stale: boolean;
  error: string;
  entries: MagpieEntry[];
}

export interface MagpieGrant {
  instance: string;
  source: string;
  package: string;
  providers: Record<string, string>;
}

export interface MagpieCatalog {
  supported: boolean;
  check: boolean;
  sources: MagpieSource[];
  grants: MagpieGrant[];
}

export interface MagpieRelease {
  package: string;
  source: string;
  version: string;
  origin: string;
  sourceIdentity: string;
  commit: string;
  subdir: string;
  integrity: string;
  digest: string;
  entry: string;
  license: string;
  providers: Record<string, string>;
  permissions: string[];
  dependencies: { package: string; version: string; integrity: string }[];
  compatibility: string;
  platform: string;
}

export interface MagpieInstallation {
  instance: string;
  revision: number;
  enabled: boolean;
  ready: boolean;
  current: MagpieRelease;
  previous?: MagpieRelease;
}

export type MagpieRequest =
  | { action: 'rollback'; instance: string }
  | {
      action: 'install' | 'update' | 'pin';
      instance: string;
      source: string;
      package: string;
      version: string;
    };

export interface MagpiePlan {
  id: string;
  approval: string;
  action: MagpieRequest['action'];
  instance: string;
  revision: number;
  expiresAt: number;
  next: MagpieRelease;
  current?: MagpieRelease;
  changes: string[];
  conflicts: string[];
}

export interface MagpieStoreApi {
  isCurrent(): boolean;
  catalog(refresh?: boolean): Promise<MagpieCatalog>;
  installations(): Promise<MagpieInstallation[]>;
  setSourceEnabled(id: string, enabled: boolean): Promise<void>;
  preview(request: MagpieRequest): Promise<MagpiePlan>;
  apply(plan: MagpiePlan): Promise<MagpieInstallation>;
  uninstall(installation: MagpieInstallation): Promise<void>;
}

const text = (value: unknown) => (typeof value === 'string' ? value : '');

function invalid(): never {
  throw new Error('Invalid Magpie store response');
}

function record(value: unknown) {
  return isRecord(value) && !Array.isArray(value) ? value : invalid();
}

function required(value: unknown) {
  return text(value) || invalid();
}

function revision(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : invalid();
}

function list<T>(value: unknown, normalize: (item: unknown) => T): T[] {
  if (value == null) return [];
  return Array.isArray(value) ? value.map(normalize) : invalid();
}

function mapping(value: unknown): Record<string, string> {
  const providers = record(value);
  for (const target of Object.values(providers)) required(target);
  return providers as Record<string, string>;
}

export function storeID(value: unknown): string {
  const id = required(value);
  return /^[\w-][\w.-]*$/.test(id) ? id : invalid();
}

export function normalizeMagpieCatalog(value: unknown): MagpieCatalog {
  const data = record(value);
  if (typeof data.supported !== 'boolean') invalid();
  return {
    supported: data.supported,
    check: data.check === true,
    sources: list(data.sources, (item) => {
      const source = record(item);
      const checkedAt = text(source.checked_at);
      return {
        id: storeID(source.id),
        type: required(source.type),
        repository: text(source.repository),
        ref: text(source.ref),
        subdir: text(source.subdir),
        enabled: source.enabled === true,
        checkedAt: Date.parse(checkedAt) > 0 ? checkedAt : '',
        stale: source.stale === true,
        error: text(source.error),
        entries: list(source.entries, (raw) => {
          const entry = record(raw);
          const summary = isRecord(entry.summary) ? entry.summary : {};
          return {
            package: required(entry.package),
            name: text(entry.name),
            kind: text(entry.kind),
            latest: text(entry.latest),
            providers: list(entry.providers, required),
            summary: { en: text(summary.en), zh: text(summary.zh) },
          };
        }),
      };
    }),
    grants: list(data.grants, (item) => {
      const grant = record(item);
      return {
        instance: storeID(grant.instance),
        source: storeID(grant.source),
        package: required(grant.package),
        providers: mapping(grant.providers),
      };
    }),
  };
}

function release(value: unknown): MagpieRelease {
  const data = record(value);
  return {
    source: storeID(data.source),
    package: required(data.package),
    version: required(data.version),
    origin: required(data.origin),
    sourceIdentity: text(data.source_identity),
    commit: text(data.commit),
    subdir: text(data.subdir),
    integrity: text(data.integrity),
    digest: required(data.digest),
    entry: required(data.entry),
    license: text(data.license),
    providers: mapping(data.providers),
    permissions: list(data.permissions, required),
    dependencies: list(data.dependencies, (raw) => {
      const dep = record(raw);
      return {
        package: required(dep.package),
        version: required(dep.version),
        integrity: required(dep.integrity),
      };
    }),
    compatibility: required(data.compatibility),
    platform: required(data.platform),
  };
}

export function normalizeMagpieInstallation(value: unknown): MagpieInstallation {
  const data = record(value);
  return {
    instance: storeID(data.instance),
    revision: revision(data.revision),
    enabled: data.enabled === true,
    ready: data.ready === true && data.enabled === true,
    current: release(data.current),
    previous: data.previous == null ? undefined : release(data.previous),
  };
}

export function normalizeMagpieInstallations(value: unknown): MagpieInstallation[] {
  return list(record(value).installations, normalizeMagpieInstallation);
}

export function normalizeMagpiePlan(value: unknown, request: MagpieRequest): MagpiePlan {
  const data = record(value);
  const expiresAt = Date.parse(required(data.expires_at));
  const next = release(data.next);
  const conflicts = list(data.conflicts, required);
  if (
    !Number.isFinite(expiresAt) ||
    data.action !== request.action ||
    data.instance !== request.instance ||
    (request.action !== 'rollback' &&
      (next.source !== request.source ||
        next.package !== request.package ||
        next.version !== request.version))
  )
    invalid();
  return {
    id: storeID(data.id),
    approval: conflicts.length ? '' : required(data.approval),
    action: request.action,
    instance: request.instance,
    revision: revision(data.revision),
    expiresAt,
    current: data.current == null ? undefined : release(data.current),
    next,
    changes: list(data.changes, required),
    conflicts,
  };
}
