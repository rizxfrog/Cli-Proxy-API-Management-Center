/**
 * Quota management types.
 */

// Theme types
export type ThemeColors = { bg: string; text: string; border?: string };
export type TypeColorSet = { light: ThemeColors; dark?: ThemeColors };
export type ResolvedTheme = 'light' | 'dark';

// API payload types
export interface AntigravityQuotaSummaryBucketPayload {
  bucketId?: string;
  bucket_id?: string;
  displayName?: string;
  display_name?: string;
  window?: string;
  resetTime?: string;
  reset_time?: string;
  remainingFraction?: number | string;
  remaining_fraction?: number | string;
  description?: string;
}

export interface AntigravityQuotaSummaryGroupPayload {
  displayName?: string;
  display_name?: string;
  description?: string;
  buckets?: AntigravityQuotaSummaryBucketPayload[];
}

export interface AntigravityQuotaSummaryPayload {
  groups?: AntigravityQuotaSummaryGroupPayload[];
}

export interface CodexUsageWindow {
  used_percent?: number | string;
  usedPercent?: number | string;
  limit_window_seconds?: number | string;
  limitWindowSeconds?: number | string;
  reset_after_seconds?: number | string;
  resetAfterSeconds?: number | string;
  reset_at?: number | string;
  resetAt?: number | string;
}

export interface CodexRateLimitInfo {
  allowed?: boolean;
  limit_reached?: boolean;
  limitReached?: boolean;
  primary_window?: CodexUsageWindow | null;
  primaryWindow?: CodexUsageWindow | null;
  secondary_window?: CodexUsageWindow | null;
  secondaryWindow?: CodexUsageWindow | null;
}

export interface CodexAdditionalRateLimit {
  limit_name?: string;
  limitName?: string;
  metered_feature?: string;
  meteredFeature?: string;
  rate_limit?: CodexRateLimitInfo | null;
  rateLimit?: CodexRateLimitInfo | null;
}

export interface CodexRateLimitResetCredits {
  available_count?: number | string;
  availableCount?: number | string;
  applicable_available_count?: number | string;
  applicableAvailableCount?: number | string;
}

export interface CodexRateLimitResetCredit {
  id: string;
  status: string;
  grantedAt: string;
  expiresAt: string;
}

export interface CodexAccountCredits {
  has_credits?: boolean;
  unlimited?: boolean;
  balance?: string | number | null;
}

export interface CodexUsagePayload {
  credits?: CodexAccountCredits | null;
  plan_type?: string;
  planType?: string;
  rate_limit?: CodexRateLimitInfo | null;
  rateLimit?: CodexRateLimitInfo | null;
  code_review_rate_limit?: CodexRateLimitInfo | null;
  codeReviewRateLimit?: CodexRateLimitInfo | null;
  additional_rate_limits?: CodexAdditionalRateLimit[] | null;
  additionalRateLimits?: CodexAdditionalRateLimit[] | null;
  rate_limit_reset_credits?: CodexRateLimitResetCredits | null;
  rateLimitResetCredits?: CodexRateLimitResetCredits | null;
}

// Claude API payload types
export interface ClaudeUsageWindow {
  utilization: number | null;
  resets_at: string | null;
  limit_dollars?: number | null;
  used_dollars?: number | null;
  remaining_dollars?: number | null;
}

export interface ClaudeUsageLimit {
  kind?: string | null;
  group?: string | null;
  percent?: number | null;
  resets_at?: string | null;
  is_active?: boolean | null;
  scope?: {
    model?: {
      id?: string | null;
      display_name?: string | null;
    } | null;
  } | null;
}

export interface ClaudeExtraUsagePayload {
  is_enabled?: boolean | null;
  monthly_limit?: number | null;
  used_credits?: number | null;
  utilization?: number | null;
  currency?: string | null;
  disabled_reason?: string | null;
  user_disabled?: boolean | null;
  spend_limit_reached?: boolean | null;
}

/** Amounts are in minor currency units, unlike the separate dollar windows. */
export interface ClaudeExtraUsage {
  isEnabled: boolean | null;
  monthlyLimit: number | null;
  usedCredits: number | null;
  utilization: number | null;
  currency: string | null;
  disabledReason: string | null;
  userDisabled: boolean | null;
  spendLimitReached: boolean | null;
}

export interface ClaudeDollarWindow {
  /** Original upstream key; never conflated with extra usage. */
  key: string;
  limitDollars: number | null;
  usedDollars: number | null;
  remainingDollars: number | null;
  utilization: number | null;
  resetsAt: string | null;
}

export interface ClaudeUsageSnapshot {
  fiveHour: { utilization: number | null; resetsAt: string | null } | null;
  sevenDay: { utilization: number | null; resetsAt: string | null } | null;
  extraUsage: ClaudeExtraUsage | null;
  dollarWindows: ClaudeDollarWindow[];
}

export interface ClaudeUsagePayload {
  five_hour?: ClaudeUsageWindow | null;
  seven_day?: ClaudeUsageWindow | null;
  seven_day_oauth_apps?: ClaudeUsageWindow | null;
  seven_day_opus?: ClaudeUsageWindow | null;
  seven_day_sonnet?: ClaudeUsageWindow | null;
  seven_day_cowork?: ClaudeUsageWindow | null;
  iguana_necktie?: ClaudeUsageWindow | null;
  limits?: ClaudeUsageLimit[] | null;
  extra_usage?: ClaudeExtraUsagePayload | null;
  [key: string]: unknown;
}

export interface ClaudeProfileResponse {
  account?: {
    uuid?: string;
    full_name?: string;
    display_name?: string;
    email?: string;
    has_claude_max?: boolean;
    has_claude_pro?: boolean;
    created_at?: string;
  };
  organization?: {
    uuid?: string;
    name?: string;
    organization_type?: string;
    billing_type?: string;
    rate_limit_tier?: string;
    has_extra_usage_enabled?: boolean;
    subscription_status?: string;
    subscription_created_at?: string;
  };
}

export interface ClaudeQuotaWindow {
  id: string;
  label: string;
  labelKey?: string;
  usedPercent: number | null;
  resetLabel: string;
  /**
   * Reset instant in epoch ms, kept alongside the display label so callers that
   * need to compute (ordering, the timeline) aren't stuck comparing formatted
   * strings. Null when the payload carried no parseable timestamp.
   */
  resetAtMs?: number | null;
  /** Window length in hours — 5 for the rolling window, 168 for the weekly ones. */
  periodHours?: number | null;
}

export interface ClaudeQuotaState {
  status: 'idle' | 'loading' | 'success' | 'error';
  windows: ClaudeQuotaWindow[];
  extraUsage?: ClaudeExtraUsage | null;
  dollarWindows?: ClaudeDollarWindow[];
  observedAt?: string | null;
  stale?: boolean;
  planType?: string | null;
  error?: string;
  errorStatus?: number;
}

// Quota state types
export interface AntigravityQuotaGroup {
  id: string;
  label: string;
  description?: string;
  buckets: AntigravityQuotaBucket[];
}

export interface AntigravityQuotaSubscription {
  plan: string | null;
  tierName: string | null;
  tierId: string | null;
}

export interface AntigravityQuotaBucket {
  id: string;
  label: string;
  window?: string;
  remainingFraction: number;
  resetTime?: string;
  description?: string;
  /**
   * Reset instant in epoch ms, parsed from `resetTime`. Kept alongside the raw
   * string so the timeline can position a bar without re-parsing.
   *
   * Not corrected by `serverTimeOffsetMs`: that offset is applied to *now* when
   * rendering the card countdown, and every other provider's `resetAtMs` is an
   * uncorrected instant too. Keeping them consistent matters more than the few
   * seconds of clock skew it represents.
   */
  resetAtMs?: number | null;
  /** Window length in hours, from the bucket's `window` field. */
  periodHours?: number | null;
}

export interface AntigravityQuotaState {
  status: 'idle' | 'loading' | 'success' | 'error';
  groups: AntigravityQuotaGroup[];
  subscription?: AntigravityQuotaSubscription | null;
  serverTimeOffsetMs?: number | null;
  error?: string;
  errorStatus?: number;
}

/** A provider-defined numeric/currency value rendered above generic quota windows. */
export interface PluginQuotaMetric {
  key: string;
  label: string;
  value: number;
  unit?: string;
  format?: 'number' | 'currency';
  currency?: string;
}

export interface PluginQuotaState extends AntigravityQuotaState {
  summary: PluginQuotaMetric[];
}

export interface CodexQuotaWindow {
  id: string;
  label: string;
  labelKey?: string;
  labelParams?: Record<string, string | number>;
  usedPercent: number | null;
  resetLabel: string;
  /** Reset instant in epoch ms; null when the payload carried no timestamp. */
  resetAtMs?: number | null;
  /** Window length in hours, from the payload's limit_window_seconds. */
  periodHours?: number | null;
}

export interface CodexQuotaState {
  status: 'idle' | 'loading' | 'success' | 'error';
  windows: CodexQuotaWindow[];
  planType?: string | null;
  subscriptionActiveUntil?: string | number | null;
  creditBalance?: string | null;
  creditsUnlimited?: boolean;
  rateLimitResetCreditsAvailableCount?: number | null;
  rateLimitResetCreditsApplicableAvailableCount?: number | null;
  rateLimitResetCredits?: CodexRateLimitResetCredit[];
  rateLimitResetCreditsError?: string;
  error?: string;
  errorStatus?: number;
}

export interface DevinQuotaWindow {
  id: 'daily' | 'weekly';
  label?: string;
  remainingPercent: number | null;
  resetAtMs: number | null;
  periodHours: number;
}

/** Only quota observations, never the credential-bearing refresh response. */
export interface DevinQuotaData {
  windows: DevinQuotaWindow[];
  observedAtMs: number | null;
  plan: string | null;
  planStartMs: number | null;
  planEndMs: number | null;
}

export interface DevinQuotaState extends DevinQuotaData {
  status: 'idle' | 'loading' | 'success' | 'error';
  error?: string;
  errorStatus?: number;
}

/** A whitelisted quota observation from Meta's Muse key endpoint. */
export interface MetaQuotaWindow {
  id: 'window' | 'weekly';
  usedPercent: number | null;
  /** Reset instant as Unix seconds, matching the upstream contract. */
  resetAt?: number;
  durationMinutes?: number;
}

/** Contains quota/display fields only; credential-bearing response fields are discarded. */
export interface MetaQuotaData {
  planName?: string;
  isSubscriptionActive?: boolean;
  windows: MetaQuotaWindow[];
}

export interface MetaQuotaState {
  status: 'idle' | 'loading' | 'success' | 'error';
  data?: MetaQuotaData;
  error?: string;
  errorStatus?: number;
}

// Kimi API payload types
export interface KimiUsageDetail {
  used?: number | string;
  limit?: number | string;
  remaining?: number | string;
  name?: string;
  title?: string;
  resetAt?: string;
  reset_at?: string;
  resetTime?: string;
  reset_time?: string;
  resetIn?: number | string;
  reset_in?: number | string;
  ttl?: number | string;
}

export interface KimiLimitWindow {
  duration?: number | string;
  timeUnit?: string;
}

export interface KimiLimitItem {
  name?: string;
  title?: string;
  scope?: string;
  detail?: KimiUsageDetail;
  window?: KimiLimitWindow;
  used?: number | string;
  limit?: number | string;
  remaining?: number | string;
  duration?: number | string;
  timeUnit?: string;
  resetAt?: string;
  reset_at?: string;
  resetIn?: number | string;
  reset_in?: number | string;
  ttl?: number | string;
}

export interface KimiUsageRatio {
  used_ratio?: number | string;
  reset_time?: string;
}

export interface KimiUsagePayload {
  usage?: KimiUsageDetail;
  limits?: KimiLimitItem[];
  /** Plans without a weekly limit report their monthly total here as a 0–1 ratio. */
  usages?: {
    limit_month_total?: KimiUsageRatio;
  };
}

export interface KimiQuotaRow {
  id: string;
  label?: string;
  labelKey?: string;
  labelParams?: Record<string, string | number>;
  used: number;
  limit: number;
  resetHint?: string;
  /** Reset instant in epoch ms; null when only a relative hint was available. */
  resetAtMs?: number | null;
  /** Window length in hours, derived from explicit duration metadata or the limit scope. */
  periodHours?: number | null;
}

export interface KimiQuotaState {
  status: 'idle' | 'loading' | 'success' | 'error';
  rows: KimiQuotaRow[];
  /** Official user_level_name from /me; absent for unavailable account information. */
  planName?: string | null;
  error?: string;
  errorStatus?: number;
}

// xAI/Grok API payload types
export interface XaiBillingCent {
  val?: number | string;
}

export interface XaiBillingPeriod {
  type?: string;
  start?: string;
  end?: string;
}

export interface XaiBillingProductUsage {
  product?: string;
  usagePercent?: number | string | null;
  usage_percent?: number | string | null;
}

export interface XaiBillingConfig {
  currentPeriod?: XaiBillingPeriod | null;
  current_period?: XaiBillingPeriod | null;
  creditUsagePercent?: number | string | null;
  credit_usage_percent?: number | string | null;
  productUsage?: XaiBillingProductUsage[] | null;
  product_usage?: XaiBillingProductUsage[] | null;
  monthlyLimit?: XaiBillingCent | number | string | null;
  monthly_limit?: XaiBillingCent | number | string | null;
  used?: XaiBillingCent | number | string | null;
  onDemandCap?: XaiBillingCent | number | string | null;
  on_demand_cap?: XaiBillingCent | number | string | null;
  onDemandUsed?: XaiBillingCent | number | string | null;
  on_demand_used?: XaiBillingCent | number | string | null;
  prepaidBalance?: XaiBillingCent | number | string | null;
  prepaid_balance?: XaiBillingCent | number | string | null;
  billingPeriodStart?: string;
  billing_period_start?: string;
  billingPeriodEnd?: string;
  billing_period_end?: string;
}

export interface XaiBillingPayload {
  config?: XaiBillingConfig | null;
}

export type XaiBillingPeriodType = 'weekly' | 'monthly' | 'unknown';

export interface XaiProductUsageSummary {
  product: string;
  usagePercent: number | null;
}

export interface XaiBillingSummary {
  mode: 'billing' | 'paid-health';
  source?: 'cli-chat-proxy' | 'api.x.ai-fallback';
  planType?: 'paid';
  healthStatus?: 'chat-ok';
  userId?: string;
  teamId?: string;
  periodType: XaiBillingPeriodType;
  usagePercent: number | null;
  periodStart?: string;
  periodEnd?: string;
  productUsage: XaiProductUsageSummary[];
  monthlyLimitCents: number | null;
  usedCents: number | null;
  includedUsedCents: number | null;
  onDemandCapCents: number | null;
  onDemandUsedCents: number | null;
  onDemandUsedPercent: number | null;
  prepaidBalanceCents?: number | null;
  /** Display name from Grok settings, for example "SuperGrok Heavy". */
  planLabel?: string;
  planTier?: 'elite' | 'premium' | 'standard';
  billingPeriodStart?: string;
  billingPeriodEnd?: string;
  usedPercent: number | null;
  /**
   * Reset instant of the *active* period (`periodEnd`) in epoch ms.
   *
   * Only meaningful as a quota window when `periodType` is 'weekly' — for a
   * monthly summary this is the billing cycle rollover, which is a spend cap
   * resetting, not rate-limited capacity coming back.
   */
  resetAtMs?: number | null;
  /** Active period length in hours, derived from `periodStart` → `periodEnd`. */
  periodHours?: number | null;
}

export interface XaiQuotaState {
  status: 'idle' | 'loading' | 'success' | 'error';
  billing: XaiBillingSummary | null;
  error?: string;
  errorStatus?: number;
}

// CodeBuddy CN API payload types (billing-meter endpoint).
export interface CodeBuddyAccount {
  PackageName?: string;
  SubProductName?: string;
  CycleStartTime?: string | number;
  CycleEndTime?: string | number;
  DeductionEndTime?: string | number;
  CycleCapacitySize?: number | string;
  CycleCapacitySizePrecise?: string | number;
  CycleCapacityUsed?: number | string;
  CycleCapacityUsedPrecise?: string | number;
  CapacitySize?: number | string;
  CapacitySizePrecise?: string | number;
  CapacityUsed?: number | string;
  CapacityUsedPrecise?: string | number;
}

export interface CodeBuddyUsagePayload {
  code?: number;
  msg?: string;
  data?: {
    Response?: {
      Data?: {
        Accounts?: CodeBuddyAccount[];
      };
    };
  };
}

export interface CodeBuddyQuotaRow {
  id: string;
  label?: string;
  labelKey?: string;
  labelParams?: Record<string, string | number>;
  used: number;
  total: number;
  unlimited: boolean;
  /** Reset instant in epoch ms; null when the payload carried no timestamp. */
  resetAtMs?: number | null;
  /** Window length in hours, derived from the pack cadence. */
  periodHours?: number | null;
}

export interface CodeBuddyQuotaState {
  status: 'idle' | 'loading' | 'success' | 'error';
  plan?: string | null;
  rows: CodeBuddyQuotaRow[];
  error?: string;
  errorStatus?: number;
}

// TRAE SOLO CN credits payload types.
// Endpoint: POST https://api.trae.cn/trae/api/v2/pay/ide_user_ent_usage
// Body: {"require_usage":true,"req_source":2} (req_source 2 = solo-lite client)
export interface TraeUsageSummary {
  total_amount?: number;
  consumed_amount?: number;
  consumption_ratio?: number;
}

export interface TraeEntitlementQuota {
  credits_limit?: number | null;
  no_bonus_quota?: boolean;
}

export interface TraeEntitlementPackExtra {
  package_extra?: {
    package_name?: string | null;
  } | null;
}

export interface TraeEntitlementBaseInfo {
  entitlement_id?: string | null;
  end_time?: number | null;
  start_time?: number | null;
  quota?: TraeEntitlementQuota | null;
  product_extra?: TraeEntitlementPackExtra | null;
}

export interface TraeEntitlementPack {
  entitlement_base_info?: TraeEntitlementBaseInfo | null;
  display_desc?: string | null;
  usage?: { credits_amount?: number } | null;
}

export interface TraeUsagePayload {
  code?: number;
  message?: string | null;
  is_credits_billing?: boolean;
  usage_summary?: TraeUsageSummary | null;
  user_entitlement_pack_list?: TraeEntitlementPack[] | null;
}

export interface TraeQuotaRow {
  id: string;
  label?: string;
  used: number;
  total: number;
  /** Reset instant in epoch ms; null when the pack carried no expiry. */
  resetAtMs?: number | null;
}

export interface TraeQuotaState {
  status: 'idle' | 'loading' | 'success' | 'error';
  plan?: string | null;
  rows: TraeQuotaRow[];
  error?: string;
  errorStatus?: number;
}

export type DevEcoQuotaRow =
  | {
      id: 'credits';
      balance: number;
      used?: number;
      total?: number;
      resetAtMs?: never;
    }
  | {
      id: 'hourly' | 'weekly' | 'monthly';
      used: number;
      total: number;
      resetAtMs?: number;
      periodHours?: number;
      labelKey: string;
    };

export interface DevEcoQuotaData {
  observedAtMs: number;
  rows: DevEcoQuotaRow[];
}

export interface DevEcoQuotaState extends Partial<DevEcoQuotaData> {
  status: 'idle' | 'loading' | 'success' | 'error';
  error?: string;
  errorStatus?: number;
}

/** A credit meter, a token plan or a gateway pool. Batch expiry never resets a pool. */
export interface CodeArtsQuotaRow {
  periodHours?: number | null;
  expiringAmount?: number;
  lapseAtMs?: number;
  expiresAmount?: number;
  id: string;
  label?: string;
  used: number;
  total: number;
  /** Reset instant in epoch ms; null when the window carried no expiry. */
  resetAtMs?: number | null;
}

export interface CodeArtsQuotaState {
  status: 'idle' | 'loading' | 'success' | 'error';
  plan?: string | null;
  rows: CodeArtsQuotaRow[];
  error?: string;
  errorStatus?: number;
}

// Qoder CN credits payload types.
//
// The proxy's /qoder-cn-quota endpoint merges two OpenAPI reads:
//   GET /api/v2/quota/usage   -> the credit ledger (total/used/remaining)
//   GET /api/v3/user/status   -> plan tier, user tag and the reset instant
// Both are plain bearer-token reads; unlike the model catalog they are not
// signature-gated.

/** One Qoder CN usage meter. An account has several: the plan allowance
 * and one row per resource pack. */
export type QoderCNQuotaRowKind = 'plan' | 'addon' | 'org' | 'pack';

export interface QoderCNQuotaRow {
  id: string;
  /** Which bucket this meter represents; drives the localized row label. */
  kind: QoderCNQuotaRowKind;
  /** Upstream pack name, when the pack carries one. */
  name?: string;
  label?: string;
  used: number;
  total: number;
  /** Plan reset instant in epoch ms; null when not applicable. */
  resetAtMs?: number | null;
  /** A pack's own expiry in epoch ms; null when absent. */
  expiresAtMs?: number | null;
}

export interface QoderCNQuotaState {
  status: 'idle' | 'loading' | 'success' | 'error';
  plan?: string | null;
  /** Internal tier id (e.g. PLAN_TIER_FREE), shown when no display tag exists. */
  planTier?: string | null;
  /** Ledger denomination, "credits" on every account observed. */
  unit?: string | null;
  /** True when the account can no longer consume credits. */
  exhausted?: boolean;
  rows: QoderCNQuotaRow[];
  error?: string;
  errorStatus?: number;
}

// MiniMax Code coding-plan quota payload types.
//
// The proxy's /minimax-quota endpoint resolves the credential by auth_index,
// refreshes a stale access token once, and reads the account membership plus the
// open-platform coding-plan windows. The plan meters a 5-hour rolling window and
// a weekly window; a window the plan does not cap reports unlimited.

/** Window kind, mirroring the backend's MinimaxQuotaWindow.Kind. */
export type MinimaxQuotaWindowKind = 'five_hour' | 'weekly';

export interface MinimaxQuotaWindow {
  id: MinimaxQuotaWindowKind;
  remainingPercent: number | null;
  resetAtMs: number | null;
  periodHours: number;
  unlimited: boolean;
}

export interface MinimaxQuotaState {
  status: 'idle' | 'loading' | 'success' | 'error';
  plan?: string | null;
  expiresAtMs?: number | null;
  creditBalance?: string | null;
  /** True when the account has no active coding plan. */
  notSubscribed?: boolean;
  windows: MinimaxQuotaWindow[];
  error?: string;
  errorStatus?: number;
}

// FloatBoat (aoe.chat) quota: the inference gateway's measured allowance.
// These are the gateway's own billing reads, not the credential's login-time
// snapshot and not scheduler cooldown state.
export interface FloatboatQuotaState {
  status: 'idle' | 'loading' | 'success' | 'error';
  currency?: string;
  hardLimit?: number;
  used?: number;
  remaining?: number;
  /**
   * False when either gateway billing read failed: an unknown balance must
   * never be rendered as zero or as unlimited.
   */
  remainingKnown?: boolean;
  hasActiveSubscription?: boolean;
  groups?: string[];
  error?: string;
  errorStatus?: number;
}

export interface XiaohuanxiongQuotaState {
  status: 'idle' | 'loading' | 'success' | 'error';
  available_points?: number;
  daily_points?: number;
  monthly_points?: number;
  reward_points?: number;
  topup_points?: number;
  enterprise_topup_points?: number;
  total_chargeable_points?: number;
  error?: string;
  errorStatus?: number;
}

// Loomy quota: the account's two points pools.
//
// Loomy keeps a permanent pool and a daily allowance that does not refill after
// consumption. `dailyQuota`/`dailyConsumed` are optional because the read-only
// endpoint does not report the daily window at all; an absent value means
// unknown and must never be rendered as zero. This snapshot is neither usage
// accounting nor scheduler cooldown.
export interface LoomyQuotaState {
  status: 'idle' | 'loading' | 'success' | 'error';
  permanent?: number;
  daily?: number;
  total?: number;
  /** Absent when the read endpoint did not report the daily cap. */
  dailyQuota?: number;
  /** Absent when the read endpoint did not report today's consumption. */
  dailyConsumed?: number;
  dailyCycleDate?: string;
  error?: string;
  errorStatus?: number;
}

export interface AirJellyQuotaState {
  status: 'idle' | 'loading' | 'success' | 'error';
  plan?: string;
  subscriptionStatus?: string;
  dailyRemaining?: number;
  dailyLimit?: number;
  monthlyRemaining?: number;
  monthlyLimit?: number;
  permanentRemaining?: number;
  totalRemaining?: number;
  error?: string;
  errorStatus?: number;
}

// Dumate quota: the points wallet from the Baidu Cloud console.
//
// The wallet is measured in points, not tokens, and is authorized by the console
// cookie carried in the credential. Only two bucket families are summed: the plan
// subscription and every granted or event bonus. The console has further package
// types that no observed account has produced, so `availablePoints` stays the
// console's own total and any additional family would show up as a difference
// rather than being folded into a wrong row. A value the console did not report
// stays absent instead of defaulting to zero.
export interface DumateQuotaState {
  status: 'idle' | 'loading' | 'success' | 'error';
  availablePoints?: number;
  usedPoints?: number;
  subscriptionPoints?: number;
  bonusPoints?: number;
  isSubscribed?: boolean;
  throttled?: boolean;
  throttleReason?: string;
  /** Unix seconds of the soonest bucket expiry; absent when none is reported. */
  expiresAt?: number;
  error?: string;
  errorStatus?: number;
}

// LobsterAI (NetEase/Youdao) quota: the account backend's credit/plan snapshot.
//
// The backend exposes two credit reads and they are not interchangeable:
// `credits` is the free-tier bucket from /api/user/quota, which the desktop
// client's low-credit purchase gate watches, while `totalCredits` is the
// account's own total from /api/user/profile-summary, which the client's account
// menu renders. This is neither usage accounting nor scheduler cooldown. A
// balance the backend did not report stays unknown: the corresponding `*Known`
// flag is false and the card renders "--" rather than a fabricated zero or
// "unlimited".
export interface LobsteraiServerQuotaActivity {
  /** True when a check-in / credit activity slot is currently open. */
  available: boolean;
  /** Activity identifier (e.g. "daily_check_in") when available. */
  code?: string;
  /** Activity template when the backend reports one. */
  template?: string;
  /** Slot placement the read targeted. */
  placement?: string;
  /** Raw read-only activity context payload, when any. */
  context?: Record<string, unknown>;
  /** The activity's own "already claimed today" flag. */
  claimedToday?: boolean;
  /** Days already claimed in the activity. */
  claimedDays?: number;
  /** Credits the activity granted so far. */
  claimedCredits?: number;
}

/** One credit bucket behind the account total. */
export interface LobsteraiServerCreditPackage {
  /** Machine group code (e.g. "subscription", "campaign"). */
  type?: string;
  /** Localized bucket name. */
  label?: string;
  /** Bucket name in English when the backend provides one. */
  labelEn?: string;
  /** Remaining amount in this bucket. */
  creditsRemaining: number;
  /** Backend expiry string; empty when the bucket never expires. */
  expiresAt?: string;
}

export interface LobsteraiServerQuotaState {
  status: 'idle' | 'loading' | 'success' | 'error';
  subscriptionStatus?: string;
  /** Free-tier bucket from /api/user/quota, not the account total. */
  credits?: number;
  /** False when the backend omitted the free-tier balance. */
  creditsKnown?: boolean;
  purchasedCredits?: number;
  /** The account's own credit total from /api/user/profile-summary. */
  totalCredits?: number;
  /** False when the backend omitted the total. */
  totalCreditsKnown?: boolean;
  /** The buckets behind totalCredits. */
  creditPackages?: LobsteraiServerCreditPackage[];
  activity?: LobsteraiServerQuotaActivity;
  error?: string;
  errorStatus?: number;
}
