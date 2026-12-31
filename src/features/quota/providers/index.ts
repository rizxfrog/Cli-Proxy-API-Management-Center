/** Each adapter pairs a typed, React-free data provider with its quota body. */

import type { ComponentType } from 'react';
import type { TFunction } from 'i18next';
import { useQuotaStore } from '@/stores';
import type { AuthFileItem } from '@/types';
import type { QuotaBodyProps } from '../types';
import type { QuotaProviderType, QuotaStore } from './types';
import { ANTIGRAVITY_CONFIG } from './antigravity/data';
import { AntigravityQuotaBody } from './antigravity/AntigravityQuotaBody';
import { CLAUDE_CONFIG } from './claude/data';
import { ClaudeQuotaBody } from './claude/ClaudeQuotaBody';
import { CODEBUDDY_AI_CONFIG, CODEBUDDY_CN_CONFIG } from './codebuddy/data';
import { CodeBuddyQuotaBody } from './codebuddy/CodeBuddyQuotaBody';
import { CODEARTS_CONFIG } from './codearts/data';
import { CodeArtsQuotaBody } from './codearts/CodeArtsQuotaBody';
import { DEVECO_CONFIG } from './deveco/data';
import { DevEcoQuotaBody } from './deveco/DevEcoQuotaBody';
import { DEVIN_CONFIG } from './devin/data';
import { FLOATBOAT_CONFIG } from './floatboat/data';
import { FloatboatQuotaBody } from './floatboat/FloatboatQuotaBody';
import { LOOMY_CONFIG } from './loomy/data';
import { LoomyQuotaBody } from './loomy/LoomyQuotaBody';
import { XIAOHUANXIONG_CONFIG } from './xiaohuanxiong/data';
import { XiaohuanxiongQuotaBody } from './xiaohuanxiong/XiaohuanxiongQuotaBody';
import { AIRJELLY_CONFIG } from './airjelly/data';
import { AirJellyQuotaBody } from './airjelly/AirJellyQuotaBody';
import { DUMATE_CONFIG } from './dumate/data';
import { DumateQuotaBody } from './dumate/DumateQuotaBody';
import { LOBSTERAI_SERVER_CONFIG } from './lobsteraiserver/data';
import { LobsteraiServerQuotaBody } from './lobsteraiserver/LobsteraiServerQuotaBody';
import { DevinQuotaBody } from './devin/DevinQuotaBody';
import { CODEX_CONFIG } from './codex/data';
import { CodexQuotaBody } from './codex/CodexQuotaBody';
import { META_CONFIG } from './meta/data';
import { MetaQuotaBody } from './meta/MetaQuotaBody';
import { KIMI_CONFIG } from './kimi/data';
import { KimiQuotaBody } from './kimi/KimiQuotaBody';
import { QODERCN_CONFIG } from './qodercn/data';
import { QoderCNQuotaBody } from './qodercn/QoderCNQuotaBody';
import { MINIMAX_CONFIG } from './minimax/data';
import { MinimaxQuotaBody } from './minimax/MinimaxQuotaBody';
import { TRAE_CONFIG } from './trae/data';
import { TraeQuotaBody } from './trae/TraeQuotaBody';
import { PLUGIN_CONFIG } from './plugin/data';
import { PluginQuotaBody } from './plugin/PluginQuotaBody';
import { XAI_CONFIG } from './xai/data';
import { XaiQuotaBody } from './xai/XaiQuotaBody';

/** Common state shared by quota cards. */
export interface QuotaCardState {
  status: 'idle' | 'loading' | 'success' | 'error';
  error?: string;
  errorStatus?: number;
}

export interface QuotaAdapter {
  type: QuotaProviderType;
  i18nPrefix: string;
  filterFn: (file: AuthFileItem) => boolean;
  fetchQuota: (file: AuthFileItem, t: TFunction) => Promise<unknown>;
  enrichQuota?: (file: AuthFileItem, data: unknown, t: TFunction) => Promise<unknown>;
  resetQuota?: (file: AuthFileItem, t: TFunction) => Promise<unknown>;
  canResetQuota?: (quota: QuotaCardState) => boolean;
  storeSelector: (state: QuotaStore) => Record<string, QuotaCardState>;
  storeSetter: keyof QuotaStore;
  buildLoadingState: () => QuotaCardState;
  buildSuccessState: (data: unknown) => QuotaCardState;
  buildErrorState: (message: string, status?: number) => QuotaCardState;
  Body: ComponentType<QuotaBodyProps<QuotaCardState>>;
}

export const QUOTA_ADAPTERS: Record<QuotaProviderType, QuotaAdapter> = {
  antigravity: {
    ...ANTIGRAVITY_CONFIG,
    Body: AntigravityQuotaBody,
  } as unknown as QuotaAdapter,
  claude: { ...CLAUDE_CONFIG, Body: ClaudeQuotaBody } as unknown as QuotaAdapter,
  'codebuddy-cn': { ...CODEBUDDY_CN_CONFIG, Body: CodeBuddyQuotaBody } as unknown as QuotaAdapter,
  'codebuddy-ai': { ...CODEBUDDY_AI_CONFIG, Body: CodeBuddyQuotaBody } as unknown as QuotaAdapter,
  codearts: { ...CODEARTS_CONFIG, Body: CodeArtsQuotaBody } as unknown as QuotaAdapter,
  deveco: { ...DEVECO_CONFIG, Body: DevEcoQuotaBody } as unknown as QuotaAdapter,
  codex: { ...CODEX_CONFIG, Body: CodexQuotaBody } as unknown as QuotaAdapter,
  devin: { ...DEVIN_CONFIG, Body: DevinQuotaBody } as unknown as QuotaAdapter,
  floatboat: { ...FLOATBOAT_CONFIG, Body: FloatboatQuotaBody } as unknown as QuotaAdapter,
  xiaohuanxiong: { ...XIAOHUANXIONG_CONFIG, Body: XiaohuanxiongQuotaBody } as unknown as QuotaAdapter,
  'lobsterai-server': { ...LOBSTERAI_SERVER_CONFIG, Body: LobsteraiServerQuotaBody } as unknown as QuotaAdapter,
  loomy: { ...LOOMY_CONFIG, Body: LoomyQuotaBody } as unknown as QuotaAdapter,
  airjelly: { ...AIRJELLY_CONFIG, Body: AirJellyQuotaBody } as unknown as QuotaAdapter,
  dumate: { ...DUMATE_CONFIG, Body: DumateQuotaBody } as unknown as QuotaAdapter,
  kimi: { ...KIMI_CONFIG, Body: KimiQuotaBody } as unknown as QuotaAdapter,
  qodercn: { ...QODERCN_CONFIG, Body: QoderCNQuotaBody } as unknown as QuotaAdapter,
  minimax: { ...MINIMAX_CONFIG, Body: MinimaxQuotaBody } as unknown as QuotaAdapter,
  trae: { ...TRAE_CONFIG, Body: TraeQuotaBody } as unknown as QuotaAdapter,
  meta: { ...META_CONFIG, Body: MetaQuotaBody } as unknown as QuotaAdapter,
  plugin: { ...PLUGIN_CONFIG, Body: PluginQuotaBody } as unknown as QuotaAdapter,
  xai: { ...XAI_CONFIG, Body: XaiQuotaBody } as unknown as QuotaAdapter,
};

export type QuotaMapUpdater = (
  updater: (prev: Record<string, QuotaCardState>) => Record<string, QuotaCardState>
) => void;

/** Read the adapter's setter without subscribing. */
export const getQuotaSetter = (adapter: QuotaAdapter): QuotaMapUpdater =>
  useQuotaStore.getState()[adapter.storeSetter] as unknown as QuotaMapUpdater;

/** Read the adapter's cache without subscribing. */
export const getQuotaMap = (adapter: QuotaAdapter): Record<string, QuotaCardState> =>
  adapter.storeSelector(useQuotaStore.getState() as unknown as QuotaStore);
