import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import { createInstance } from 'i18next';
import { OAuthPage } from '@/features/oauth/OAuthPage';
import { OAuthFlowDialog } from '@/features/oauth/components/OAuthFlowDialog';
import { OAUTH_PROVIDERS, supportsManualCallback } from '@/features/oauth/providers';
import en from '@/i18n/locales/en.json';
import zhCN from '@/i18n/locales/zh-CN.json';
import zhTW from '@/i18n/locales/zh-TW.json';
import ru from '@/i18n/locales/ru.json';

import type { ProviderFlowState } from '@/features/oauth/hooks/useOAuthFlows';

const i18n = createInstance();
await i18n.init({ lng: 'en', resources: { en: { translation: en } } });

const renderPage = () =>
  renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n },
      createElement(MemoryRouter, null, createElement(OAuthPage))
    )
  );

const renderDialog = (state: ProviderFlowState = {}) => {
  const card = OAUTH_PROVIDERS.find((provider) => provider.id === 'xiaohuanxiong');
  return renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n },
      createElement(OAuthFlowDialog, {
        open: true,
        providerId: 'xiaohuanxiong',
        heading: {
          title: en.auth_login.xiaohuanxiong_oauth_title,
          caption: en.auth_login.xiaohuanxiong_qr_method,
          icon: '',
        },
        state,
        text: (suffix: string) => i18n.t(`auth_login.xiaohuanxiong_${suffix}`),
        supportsCallback: card ? supportsManualCallback(card) : false,
        onStart: () => {},
        onCancel: () => {},
        onCallbackChange: () => {},
        onCallbackSubmit: () => {},
        onViewAuthFiles: () => {},
        onClose: () => {},
      })
    )
  );
};

describe('Xiaohuanxiong OAuth login UI', () => {
  test('renders the tile and caption without raw i18n keys', () => {
    const markup = renderPage();
    expect(markup).toContain('Xiaohuanxiong');
    expect(markup).toContain(en.auth_login.xiaohuanxiong_qr_method);
    expect(markup).not.toContain('auth_login.xiaohuanxiong_');
  });

  test('renders the WeChat code without a callback or external QR service', () => {
    const card = OAUTH_PROVIDERS.find((item) => item.id === 'xiaohuanxiong')!;
    expect(supportsManualCallback(card)).toBe(false);
    const url = 'https://xiaohuanxiong.com/login/mp?code=fixture';
    const markup = renderDialog({ state: 'local', status: 'waiting', url });
    expect(markup).toContain(en.auth_login.xiaohuanxiong_oauth_hint);
    expect(markup).toContain('aria-label="WeChat QR code"');
    expect(markup).toContain(en.auth_login.xiaohuanxiong_oauth_cancel);
    expect(markup).not.toContain(url);
    expect(markup).not.toContain('<input');
    expect(markup).not.toContain('office-raccoon');
    expect(markup).not.toContain('auth_login.');
    const scanned = renderDialog({ state: 'local', status: 'waiting', url, qrStatus: 'logging' });
    expect(scanned).toContain(en.auth_login.xiaohuanxiong_qr_scanned);
    const refreshed = renderDialog({
      state: 'local',
      status: 'waiting',
      url,
      qrStatus: 'refreshed',
    });
    expect(refreshed).toContain(en.auth_login.xiaohuanxiong_qr_refreshed);
  });
});

describe('Xiaohuanxiong provider form labels', () => {
  test('translates the refresh-token field in all four languages', () => {
    const keys = [
      'refreshToken',
      'refreshTokenHint',
      'refreshTokenCreatePlaceholder',
      'refreshTokenEditPlaceholder',
      'showRefreshToken',
      'hideRefreshToken',
    ];
    for (const locale of [en, zhCN, zhTW, ru]) {
      for (const key of keys) {
        expect((locale.providersPage.form as Record<string, string>)[key]?.trim()).toBeTruthy();
      }
      // The hint must name the rotation endpoint so operators can verify it.
      expect(locale.providersPage.form.refreshTokenHint).toContain('/api/web/auth/v1/refresh');
    }
  });

  test('names the provider in every locale', () => {
    for (const locale of [en, zhCN, zhTW, ru]) {
      expect(locale.providersPage.providerNames.xiaohuanxiong?.trim()).toBeTruthy();
    }
    // The Simplified Chinese name is the product's own name.
    expect(zhCN.providersPage.providerNames.xiaohuanxiong).toContain('小浣熊');
  });
});
