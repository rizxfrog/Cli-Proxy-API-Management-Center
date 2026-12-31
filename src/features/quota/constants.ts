import type { QuotaProviderType } from './providers/types';

/** The All tab groups cards in the same order as the provider tabs. */
export const QUOTA_TAB_ORDER: readonly QuotaProviderType[] = [
  'claude',
  'antigravity',
  'codex',
  'codebuddy-cn',
  'codebuddy-ai',
  'codearts',
  'deveco',
  'qodercn',
  'minimax',
  'trae',
  'xai',
  'kimi',
  'devin',
  'meta',
  'floatboat',
  'xiaohuanxiong',
  'lobsterai-server',
  'loomy',
  'airjelly',
  'dumate',
  'plugin',
];

export type QuotaTabId = 'all' | QuotaProviderType;

/** The page size also bounds concurrent requests on Refresh All. */
export const QUOTA_PAGE_SIZE = 20;

/** Group by provider by default, or sort by earliest recovery. */
export const QUOTA_SORT_MODES = ['default', 'soonest'] as const;

export type QuotaSortMode = (typeof QUOTA_SORT_MODES)[number];

/** Match the total stagger budget in useRevealGroup. */
export const CARD_ENTRANCE_BUDGET_MS = 360;
