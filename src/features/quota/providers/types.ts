/** Keep provider data and state builders independent of React and styles. */

import type { TFunction } from 'i18next';
import type {
  AntigravityQuotaState,
  AuthFileItem,
  ClaudeQuotaState,
  CodeArtsQuotaState,
  DevEcoQuotaState,
  CodeBuddyQuotaState,
  CodexQuotaState,
  DevinQuotaState,
  FloatboatQuotaState,
  XiaohuanxiongQuotaState,
  KimiQuotaState,
  LobsteraiServerQuotaState,
  LoomyQuotaState,
  AirJellyQuotaState,
  DumateQuotaState,
  MinimaxQuotaState,
  QoderCNQuotaState,
  TraeQuotaState,
  MetaQuotaState,
  PluginQuotaState,
  XaiQuotaState,
} from '@/types';

export type QuotaUpdater<T> = T | ((prev: T) => T);

export type QuotaProviderType =
  | 'antigravity'
  | 'claude'
  | 'codearts'
  | 'deveco'
  | 'codebuddy-cn'
  | 'codebuddy-ai'
  | 'codex'
  | 'devin'
  | 'floatboat'
  | 'xiaohuanxiong'
  | 'lobsterai-server'
  | 'loomy'
  | 'airjelly'
  | 'dumate'
  | 'kimi'
  | 'minimax'
  | 'plugin'
  | 'qodercn'
  | 'trae'
  | 'xai'
  | 'meta';

/** Store contract used by provider selectors and setters. */
export interface QuotaStore {
  antigravityQuota: Record<string, AntigravityQuotaState>;
  claudeQuota: Record<string, ClaudeQuotaState>;
  codeArtsQuota: Record<string, CodeArtsQuotaState>;
  devEcoQuota: Record<string, DevEcoQuotaState>;
  codebuddyCNQuota: Record<string, CodeBuddyQuotaState>;
  codebuddyAIQuota: Record<string, CodeBuddyQuotaState>;
  codexQuota: Record<string, CodexQuotaState>;
  devinQuota: Record<string, DevinQuotaState>;
  floatboatQuota: Record<string, FloatboatQuotaState>;
  xiaohuanxiongQuota: Record<string, XiaohuanxiongQuotaState>;
  lobsteraiServerQuota: Record<string, LobsteraiServerQuotaState>;
  loomyQuota: Record<string, LoomyQuotaState>;
  airJellyQuota: Record<string, AirJellyQuotaState>;
  dumateQuota: Record<string, DumateQuotaState>;
  kimiQuota: Record<string, KimiQuotaState>;
  minimaxQuota: Record<string, MinimaxQuotaState>;
  qoderCNQuota: Record<string, QoderCNQuotaState>;
  traeQuota: Record<string, TraeQuotaState>;
  metaQuota: Record<string, MetaQuotaState>;
  pluginQuota: Record<string, PluginQuotaState>;
  xaiQuota: Record<string, XaiQuotaState>;
  setAntigravityQuota: (updater: QuotaUpdater<Record<string, AntigravityQuotaState>>) => void;
  setClaudeQuota: (updater: QuotaUpdater<Record<string, ClaudeQuotaState>>) => void;
  setCodeArtsQuota: (updater: QuotaUpdater<Record<string, CodeArtsQuotaState>>) => void;
  setDevEcoQuota: (updater: QuotaUpdater<Record<string, DevEcoQuotaState>>) => void;
  setCodebuddyCNQuota: (updater: QuotaUpdater<Record<string, CodeBuddyQuotaState>>) => void;
  setCodebuddyAIQuota: (updater: QuotaUpdater<Record<string, CodeBuddyQuotaState>>) => void;
  setCodexQuota: (updater: QuotaUpdater<Record<string, CodexQuotaState>>) => void;
  setDevinQuota: (updater: QuotaUpdater<Record<string, DevinQuotaState>>) => void;
  setFloatboatQuota: (updater: QuotaUpdater<Record<string, FloatboatQuotaState>>) => void;
  setXiaohuanxiongQuota: (updater: QuotaUpdater<Record<string, XiaohuanxiongQuotaState>>) => void;
  setLobsteraiServerQuota: (updater: QuotaUpdater<Record<string, LobsteraiServerQuotaState>>) => void;
  setLoomyQuota: (updater: QuotaUpdater<Record<string, LoomyQuotaState>>) => void;
  setAirJellyQuota: (updater: QuotaUpdater<Record<string, AirJellyQuotaState>>) => void;
  setDumateQuota: (updater: QuotaUpdater<Record<string, DumateQuotaState>>) => void;
  setKimiQuota: (updater: QuotaUpdater<Record<string, KimiQuotaState>>) => void;
  setMinimaxQuota: (updater: QuotaUpdater<Record<string, MinimaxQuotaState>>) => void;
  setQoderCNQuota: (updater: QuotaUpdater<Record<string, QoderCNQuotaState>>) => void;
  setTraeQuota: (updater: QuotaUpdater<Record<string, TraeQuotaState>>) => void;
  setMetaQuota: (updater: QuotaUpdater<Record<string, MetaQuotaState>>) => void;
  setPluginQuota: (updater: QuotaUpdater<Record<string, PluginQuotaState>>) => void;
  setXaiQuota: (updater: QuotaUpdater<Record<string, XaiQuotaState>>) => void;
  clearQuotaCache: () => void;
}

export interface QuotaProviderData<TState, TData> {
  type: QuotaProviderType;
  i18nPrefix: string;
  filterFn: (file: AuthFileItem) => boolean;
  fetchQuota: (file: AuthFileItem, t: TFunction) => Promise<TData>;
  /** Optional details loaded only after the primary quota has been committed. */
  enrichQuota?: (file: AuthFileItem, data: TData, t: TFunction) => Promise<TData>;
  resetQuota?: (file: AuthFileItem, t: TFunction) => Promise<TData>;
  canResetQuota?: (quota: TState) => boolean;
  storeSelector: (state: QuotaStore) => Record<string, TState>;
  storeSetter: keyof QuotaStore;
  buildLoadingState: () => TState;
  buildSuccessState: (data: TData) => TState;
  buildErrorState: (message: string, status?: number) => TState;
}
