import { useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useRevealGroup } from '@/hooks/motion';
import { useAuthStore, useThemeStore } from '@/stores';
import iconVertex from '@/assets/icons/vertex.svg';
import iconCodex from '@/assets/icons/codex.svg';
import { KIMI_DISPLAY_NAME } from '@/features/providers/kimi';
import { OAuthHeader } from './components/OAuthHeader';
import { ProviderTile } from './components/ProviderTile';
import { SponsorCard, type SponsorCardSite } from './components/SponsorCard';
import { OAuthFlowDialog, type DialogHeading } from './components/OAuthFlowDialog';
import { VertexImportDialog } from './components/VertexImportDialog';
import { SiwcBindDialog } from './components/SiwcBindDialog';
import { MagpieLoginDialog } from './components/MagpieLoginDialog';
import { useMagpieProviders } from './hooks/useMagpieProviders';
import {
  useOAuthFlows,
  usePluginOAuthProviders,
  type ProviderFlowState,
} from './hooks/useOAuthFlows';
import { useVertexImport } from './hooks/useVertexImport';
import {
  isSponsor,
  OAUTH_PROVIDERS,
  resolveThemedIcon,
  supportsManualCallback,
  type OAuthProviderCard,
} from './providers';
import styles from './OAuthPage.module.scss';

/** Vertex is not an OAuth provider, so use a reserved dialog identifier. */
const VERTEX_DIALOG_ID = '__vertex__';
const VERTEX_LABEL = 'Vertex AI';

type DialogTarget = { kind: 'oauth' | 'magpie'; id: string } | { kind: 'vertex' };

/**
 * The provider gallery shows background login progress even when the dialog is closed.
 * Keep the last dialog target mounted for the exit transition.
 */
export function OAuthPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const apiBase = useAuthStore((state) => state.apiBase);
  const resolvedTheme = useThemeStore((state) => state.resolvedTheme);
  const revealRef = useRevealGroup<HTMLDivElement>();
  const otherMethodsId = useId();
  const magpieHeading = useId();

  const pluginProviders = usePluginOAuthProviders(apiBase);
  const magpieProviders = useMagpieProviders();
  const providerCards = useMemo<OAuthProviderCard[]>(
    () => [...OAUTH_PROVIDERS, ...pluginProviders],
    [pluginProviders]
  );

  const focusedRef = useRef<string | null>(null);
  const [dialog, setDialog] = useState<DialogTarget | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [siwcOpen, setSiwcOpen] = useState(false);
  // Remount with a fresh selection and session on every open.
  const [siwcKey, setSiwcKey] = useState(0);
  const openSiwc = () => {
    setSiwcKey((key) => key + 1);
    setSiwcOpen(true);
  };

  const flows = useOAuthFlows({
    providerCards,
    isFocused: (provider) => focusedRef.current === provider,
  });
  const vertexImport = useVertexImport({
    isFocused: () => focusedRef.current === VERTEX_DIALOG_ID,
    onCredentialAdded: flows.recordCredentialAdded,
  });

  const labelOf = (card: OAuthProviderCard) =>
    card.kind === 'plugin'
      ? card.title
      : typeof card.label === 'string'
        ? card.label
        : t(card.label.key);

  const captionOf = (card: OAuthProviderCard) => {
    if (card.kind === 'plugin') return t('auth_login.method_plugin');
    if (card.flow === 'qrcode') return t('auth_login.xiaohuanxiong_qr_method');
    if (card.id === 'loomy') {
      return `${t('auth_login.method_sms')} · ${t('loomy_login_extra.wechat')} · JSON`;
    }
    const method = t(
      card.flow === 'device'
        ? 'auth_login.method_device'
        : card.flow === 'sms'
          ? 'auth_login.method_sms'
          : 'auth_login.method_browser'
    );
    return card.domain ? `${card.domain} · ${method}` : method;
  };

  const iconOf = (card: OAuthProviderCard) =>
    card.kind === 'plugin' ? card.icon : resolveThemedIcon(card.icon, resolvedTheme);

  const headingOf = (card: OAuthProviderCard): DialogHeading => ({
    title:
      card.kind === 'plugin'
        ? t('auth_login.plugin_oauth_title', { name: card.title })
        : t(card.titleKey),
    caption: captionOf(card),
    icon: iconOf(card),
  });

  const sponsorOf = (card: OAuthProviderCard) =>
    isSponsor(card)
      ? { url: card.sponsor.signUpUrl, label: t('auth_login.kimi_sign_up_button') }
      : undefined;

  const tileStatusLabel = (status: ProviderFlowState['status']) =>
    status === 'waiting'
      ? t('auth_login.tile_waiting')
      : status === 'success'
        ? t('auth_login.tile_success')
        : status === 'error'
          ? t('auth_login.tile_error')
          : undefined;

  const openProvider = (card: OAuthProviderCard) => {
    focusedRef.current = card.id;
    setDialog({ kind: 'oauth', id: card.id });
    setDialogOpen(true);
    // SMS needs a phone number; DevEco requires agreement confirmation before either login.
    if (card.kind === 'builtin' && (card.flow === 'sms' || card.id === 'deveco')) return;
    if (!flows.states[card.id]?.status) void flows.startAuth(card.id);
  };

  const openVertex = () => {
    focusedRef.current = VERTEX_DIALOG_ID;
    setDialog({ kind: 'vertex' });
    setDialogOpen(true);
  };

  const closeDialog = () => {
    if (dialog?.kind === 'oauth') flows.dismissSuccess(dialog.id);
    if (dialog?.kind === 'vertex' && vertexImport.vertex.result) vertexImport.resetForAnother();
    focusedRef.current = null;
    setDialogOpen(false);
  };

  const viewAuthFiles = () => navigate('/auth-files');

  const dialogCard =
    dialog?.kind === 'oauth' ? providerCards.find((card) => card.id === dialog.id) : undefined;
  const providerCount = providerCards.length + magpieProviders.length;
  const sponsorCards = providerCards.filter(isSponsor);
  const regularCards = providerCards.filter((card) => !isSponsor(card));
  // Reserve the first animation slot for the sponsor card.
  const tileIndexOffset = sponsorCards.length > 0 ? 1 : 0;

  const sponsorSites: SponsorCardSite[] = sponsorCards.map((card) => {
    const status = flows.states[card.id]?.status;
    return {
      id: card.id,
      name: labelOf(card),
      region: t(card.sponsor.siteKey),
      domain: card.domain ?? '',
      status,
      statusLabel: tileStatusLabel(status),
      signUpUrl: card.sponsor.signUpUrl,
    };
  });

  const renderTile = (card: OAuthProviderCard, index: number) => {
    const status = flows.states[card.id]?.status;
    return (
      <ProviderTile
        key={card.id}
        label={labelOf(card)}
        caption={captionOf(card)}
        icon={iconOf(card)}
        index={index + tileIndexOffset}
        status={status}
        statusLabel={tileStatusLabel(status)}
        onOpen={() => openProvider(card)}
      />
    );
  };
  const waitingCount = Object.values(flows.states).filter(
    (state) => state.status === 'waiting'
  ).length;

  return (
    <div className={styles.page} ref={revealRef}>
      <OAuthHeader
        providerCount={providerCount}
        waitingCount={waitingCount}
        addedCount={flows.addedCount}
      />

      {sponsorCards.length > 0 && (
        <SponsorCard
          title={KIMI_DISPLAY_NAME}
          caption={t('auth_login.sponsor_kimi_caption')}
          icon={iconOf(sponsorCards[0])}
          signUpLabel={t('auth_login.sponsor_sign_up')}
          sites={sponsorSites}
          onOpen={(siteId) => {
            const card = sponsorCards.find((sponsor) => sponsor.id === siteId);
            if (card) openProvider(card);
          }}
        />
      )}
      <div className={styles.grid}>{regularCards.map(renderTile)}</div>

      {magpieProviders.length > 0 && (
        <section className={styles.section} aria-labelledby={magpieHeading}>
          <h2 className={styles.sectionLabel} id={magpieHeading}>
            {t('magpie_login.title')}
          </h2>
          <div className={styles.grid}>
            {magpieProviders.map(({ id, provider }, index) => (
              <ProviderTile
                key={id}
                label={provider}
                caption={id}
                icon=""
                index={index}
                onOpen={() => {
                  setDialog({ kind: 'magpie', id });
                  setDialogOpen(true);
                }}
              />
            ))}
          </div>
        </section>
      )}

      <section className={styles.section} aria-labelledby={otherMethodsId}>
        <h2 className={styles.sectionLabel} id={otherMethodsId} data-reveal>
          {t('auth_login.other_login_methods')}
        </h2>
        <div className={styles.grid}>
          <ProviderTile
            label={VERTEX_LABEL}
            caption={t('vertex_import.file_label')}
            icon={iconVertex}
            index={regularCards.length + tileIndexOffset}
            onOpen={openVertex}
          />
          <ProviderTile
            label={t('siwc.bind')}
            caption={t('siwc.tile_caption')}
            icon={iconCodex}
            index={regularCards.length + tileIndexOffset + 1}
            onOpen={openSiwc}
          />
        </div>
      </section>

      {dialogOpen && dialog?.kind === 'magpie' && (
        <MagpieLoginDialog
          pluginId={dialog.id}
          onClose={closeDialog}
          onSuccess={flows.recordCredentialAdded}
        />
      )}

      {dialogCard && (
        <OAuthFlowDialog
          key={apiBase}
          open={dialogOpen && dialog?.kind === 'oauth'}
          providerId={dialogCard.id}
          heading={headingOf(dialogCard)}
          state={flows.states[dialogCard.id] ?? {}}
          text={(suffix) => flows.providerText(dialogCard.id, suffix)}
          supportsCallback={supportsManualCallback(dialogCard)}
          sponsor={sponsorOf(dialogCard)}
          sms={
            dialogCard.kind === 'builtin' && dialogCard.flow === 'sms'
              ? {
                  phone: flows.states[dialogCard.id]?.phone ?? '',
                  code: flows.states[dialogCard.id]?.code ?? '',
                  msgId: flows.states[dialogCard.id]?.msgId,
                  sending: flows.states[dialogCard.id]?.smsBusy,
                  busy: flows.states[dialogCard.id]?.polling || flows.states[dialogCard.id]?.cancelling,
                  onMethod: flows.selectLoomyMethod,
                  onImport: flows.importLoomy,
                  onScan: flows.startLoomyWeChat,
                  onCancelScan: flows.cancelLoomyWeChat,
                  onPhoneChange: (value) => flows.setSmsPhone(dialogCard.id, value),
                  onCodeChange: (value) => flows.setSmsCode(dialogCard.id, value),
                  onSend: () => void flows.sendLoomyCode(dialogCard.id),
                  onSubmit: () => void flows.submitLoomyCode(dialogCard.id),
                }
              : undefined
          }
          airjelly={
            dialogCard.kind === 'builtin' && dialogCard.id === 'airjelly'
              ? {
                  email: flows.states[dialogCard.id]?.email ?? '',
                  password: flows.states[dialogCard.id]?.password ?? '',
                  signupCode: flows.states[dialogCard.id]?.signupCode ?? '',
                  signupPending: flows.states[dialogCard.id]?.signupPending,
                  busy: flows.states[dialogCard.id]?.polling,
                  onEmailChange: (value) => flows.setAirJellyEmail(dialogCard.id, value),
                  onPasswordChange: (value) => flows.setAirJellyPassword(dialogCard.id, value),
                  onSignupCodeChange: (value) => flows.setAirJellySignupCode(dialogCard.id, value),
                  onPasswordLogin: () => void flows.loginAirJellyPassword(dialogCard.id),
                  onSignup: () => void flows.signupAirJelly(dialogCard.id),
                  onVerify: () => void flows.verifyAirJellySignup(dialogCard.id),
                  onResend: () => void flows.resendAirJellySignupCode(dialogCard.id),
                }
              : undefined
          }
          onDevEcoLogin={dialogCard.id === 'deveco' ? flows.loginDevEco : undefined}
          onStart={() => {
            if (dialogCard.id === 'deveco' && flows.states.deveco?.status === 'success') {
              flows.dismissSuccess('deveco');
              return;
            }
            void flows.startAuth(dialogCard.id);
          }}
          onCancel={() => void flows.cancelAuth(dialogCard.id)}
          onCallbackChange={(value) => flows.setCallbackInput(dialogCard.id, value)}
          onCallbackSubmit={() => void flows.submitCallback(dialogCard.id)}
          onViewAuthFiles={viewAuthFiles}
          onClose={closeDialog}
        />
      )}

      <VertexImportDialog
        open={dialogOpen && dialog?.kind === 'vertex'}
        heading={{
          title: t('vertex_import.title'),
          caption: t('vertex_import.file_label'),
          icon: iconVertex,
        }}
        vertex={vertexImport.vertex}
        onPickFile={vertexImport.pickFile}
        onLocationChange={vertexImport.setLocation}
        onImport={() => void vertexImport.importCredential()}
        onImportAnother={vertexImport.resetForAnother}
        onViewAuthFiles={viewAuthFiles}
        onClose={closeDialog}
      />

      {siwcKey > 0 && (
        <SiwcBindDialog
          key={siwcKey}
          open={siwcOpen}
          onClose={() => setSiwcOpen(false)}
          onViewAuthFiles={viewAuthFiles}
        />
      )}
    </div>
  );
}
