import type {
  MagpieCatalog,
  MagpieEntry,
  MagpieGrant,
  MagpieInstallation,
  MagpieRelease,
} from '@/services/api/magpieStore';

export type StoreStatusFilter =
  'all' | 'native' | 'magpie' | 'installed' | 'notInstalled' | 'updates';

export interface MagpieRow {
  source: string;
  package: string;
  entry?: MagpieEntry;
  grant?: MagpieGrant;
  // An alternative grant may target an instance currently installed from another source.
  target?: MagpieInstallation;
  installed: boolean;
  update: boolean;
}

export function isExactMagpieVersion(value: string) {
  return (
    value.length <= 128 &&
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[a-z0-9-]+(?:\.[a-z0-9-]+)*)?(\+[a-z0-9-]+(?:\.[a-z0-9-]+)*)?$/i.test(
      value
    )
  );
}

// Compare npm precedence, not lexical order or registry freshness. Build metadata is ignored.
function newer(latest: string, current: string): boolean {
  if (!isExactMagpieVersion(latest) || !isExactMagpieVersion(current)) return false;
  const [left, right] = [latest, current].map((version) =>
    version.split('+', 1)[0].replace('-', '.').split('.')
  );
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const a = left[i],
      b = right[i];
    if (a === b) continue;
    if (a === undefined || b === undefined) return i === 3 ? !a : Boolean(a);
    const numericA = /^\d+$/.test(a),
      numericB = /^\d+$/.test(b);
    if (numericA !== numericB) return numericB;
    if (numericA && a.length !== b.length) return a.length > b.length;
    return a > b;
  }
  return false;
}

// Keep installations independent of discovery. Disabled, missing and offline sources cannot
// remove an installed card or make a different source look like an update for that instance.
export function buildMagpieRows(
  catalog: MagpieCatalog | null,
  installations: MagpieInstallation[]
) {
  const rows: MagpieRow[] = [];
  if (!installations.length && !catalog?.sources.length) return rows;
  const installed = new Map(installations.map((item) => [item.instance, item]));
  const unmatched = new Set(installations);
  const ungranted = new Map<string, MagpieRow>();
  const grants = new Map<string, MagpieGrant[]>();
  for (const grant of catalog?.grants ?? []) {
    const key = `${grant.source}:${grant.package}`;
    const group = grants.get(key);
    if (group) group.push(grant);
    else grants.set(key, [grant]);
  }
  for (const source of catalog?.sources ?? []) {
    if (!source.enabled) continue;
    for (const entry of source.entries) {
      const key = `${source.id}:${entry.package}`;
      const targets = grants.get(key);
      if (!targets) {
        ungranted.set(key, {
          source: source.id,
          package: entry.package,
          entry,
          installed: false,
          update: false,
        });
        continue;
      }
      for (const grant of targets) {
        const target = installed.get(grant.instance);
        const matches =
          target !== undefined &&
          target.current.source === source.id &&
          target.current.package === entry.package;
        if (matches) unmatched.delete(target);
        rows.push({
          source: source.id,
          package: entry.package,
          entry,
          grant,
          target,
          installed: matches,
          update: matches && newer(entry.latest, target.current.version),
        });
      }
    }
  }
  for (const target of unmatched) {
    const key = `${target.current.source}:${target.current.package}`;
    const entry = ungranted.get(key)?.entry;
    ungranted.delete(key);
    rows.push({
      entry,
      source: target.current.source,
      package: target.current.package,
      target,
      installed: true,
      update: false,
    });
  }
  for (const row of ungranted.values()) rows.push(row);
  return rows;
}

export function filterMagpieRows(rows: MagpieRow[], status: StoreStatusFilter, search: string) {
  if (status === 'native') return [];
  const query = search.trim().toLowerCase();
  return rows.filter((row) => {
    if (status === 'installed' && !row.installed) return false;
    if (status === 'notInstalled' && row.installed) return false;
    if (status === 'updates' && !row.update) return false;
    if (!query) return true;
    const providers = row.installed ? row.target?.current.providers : row.grant?.providers;
    return [
      'magpie',
      row.source,
      row.package,
      row.grant?.instance,
      row.target?.instance,
      row.entry?.name,
      row.entry?.kind,
      row.entry?.latest,
      row.entry?.summary.en,
      row.entry?.summary.zh,
      row.entry?.providers.join(' '),
      row.target?.current.version,
      ...(providers ? Object.entries(providers).flat() : []),
    ]
      .join(' ')
      .toLowerCase()
      .includes(query);
  });
}

export function magpieSourceChanged(current: MagpieRelease | undefined, next: MagpieRelease) {
  return Boolean(
    current &&
    (current.source !== next.source ||
      current.package !== next.package ||
      current.origin !== next.origin ||
      current.subdir !== next.subdir)
  );
}
