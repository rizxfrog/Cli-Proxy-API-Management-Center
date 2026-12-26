import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const repoRoot = join(import.meta.dir, '..');

const read = (relativePath: string) => readFileSync(join(repoRoot, relativePath), 'utf8');

describe('Xiaohuanxiong OAuth contract', () => {
  test('translates every Xiaohuanxiong label in all seven locales', () => {
    const locales = ['en', 'zh-CN', 'zh-TW', 'ru', 'tr', 'vi', 'ko'];
    const required = [
      'xiaohuanxiong_oauth_title',
      'xiaohuanxiong_oauth_button',
      'xiaohuanxiong_oauth_hint',
      'xiaohuanxiong_qr_method',
      'xiaohuanxiong_qr_scanned',
      'xiaohuanxiong_qr_refreshed',
      'xiaohuanxiong_oauth_cancel',
      'xiaohuanxiong_oauth_cancelled',
      'xiaohuanxiong_oauth_cancel_error',
      'xiaohuanxiong_qr_unsupported',
      'xiaohuanxiong_oauth_status_waiting',
      'xiaohuanxiong_oauth_status_success',
      'xiaohuanxiong_oauth_status_error',
      'xiaohuanxiong_oauth_start_error',
      'xiaohuanxiong_oauth_polling_error',
    ];
    for (const locale of locales) {
      const dict = JSON.parse(read(`src/i18n/locales/${locale}.json`));
      for (const key of required) {
        expect(dict.auth_login?.[key]).toBeTruthy();
      }
      expect(dict.providersPage?.providerNames?.xiaohuanxiong).toBeTruthy();
      for (const key of [
        'refreshToken',
        'refreshTokenHint',
        'refreshTokenCreatePlaceholder',
        'refreshTokenEditPlaceholder',
        'showRefreshToken',
        'hideRefreshToken',
      ]) {
        expect(dict.providersPage?.form?.[key]).toBeTruthy();
      }
    }
  });
});
