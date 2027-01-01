import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { apiClient } from '@/services/api/client';
import { loomyApi } from '@/services/api/loomy';
import {
  captureQuotaCacheGeneration,
  commitIfQuotaCacheCurrent,
  useNotificationStore,
  useQuotaStore,
} from '@/stores';
import type { AuthFileItem, LoomyQuotaState } from '@/types';
import { normalizeAuthIndex } from '@/utils/authIndex';

interface LoomyActionsProps {
  file: AuthFileItem;
  quota?: LoomyQuotaState;
  disabled: boolean;
  onRefresh: () => void;
}

export function LoomyActions({ file, quota, disabled, onRefresh }: LoomyActionsProps) {
  const { t } = useTranslation();
  const notify = useNotificationStore((state) => state.showNotification);
  const [revision] = useState(() => apiClient.getConnectionRevision());
  const [editing, setEditing] = useState(false);
  const [cookie, setCookie] = useState('');
  const [busy, setBusy] = useState<'save' | 'remove' | 'checkin' | null>(null);
  const authIndex = normalizeAuthIndex(file.auth_index ?? file.authIndex);
  const configured = quota?.webSessionConfigured;
  const blocked =
    disabled || !authIndex || busy !== null || revision !== apiClient.getConnectionRevision();
  const close = () => {
    setEditing(false);
    setCookie('');
  };

  const run = async (action: 'save' | 'remove' | 'checkin') => {
    if (blocked || !authIndex || revision !== apiClient.getConnectionRevision()) return;
    const generation = captureQuotaCacheGeneration(file.name);
    setBusy(action);
    try {
      let message: string;
      if (action === 'checkin') {
        const date = await loomyApi.checkIn(authIndex);
        message = t('loomy_quota.checked_in', { date });
      } else {
        await loomyApi.updateWebSession(authIndex, action === 'remove' ? '' : cookie.trim());
        message = t(action === 'remove' ? 'loomy_quota.removed' : 'loomy_quota.saved');
        close();
      }
      if (revision !== apiClient.getConnectionRevision()) return;
      commitIfQuotaCacheCurrent(generation, () => {
        // A read started before the mutation may still be in flight.
        useQuotaStore.getState().clearQuotaCache([file.name]);
        notify(message, 'success');
        onRefresh();
      });
    } catch {
      if (revision !== apiClient.getConnectionRevision()) return;
      commitIfQuotaCacheCurrent(generation, () => {
        // Never echo a credential-bearing request or raw server response.
        notify(
          t(action === 'checkin' ? 'loomy_quota.checkin_error' : 'loomy_quota.save_error'),
          'error'
        );
      });
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 6 }}>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={blocked}
          onClick={() => setEditing(true)}
        >
          {t(configured === false ? 'loomy_quota.add_cookie' : 'loomy_quota.cookie')}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={blocked || configured === false}
          loading={busy === 'checkin'}
          onClick={() => void run('checkin')}
        >
          {t('loomy_quota.checkin')}
        </Button>
      </div>
      {editing && (
        <Modal
          open
          title={`${t('loomy_quota.cookie')} · ${file.name}`}
          onClose={close}
          closeDisabled={busy !== null}
          footer={
            <>
              {configured !== false && (
                <Button
                  type="button"
                  variant="danger"
                  disabled={blocked}
                  loading={busy === 'remove'}
                  onClick={() => void run('remove')}
                >
                  {t('common.delete')}
                </Button>
              )}
              <Button type="button" variant="secondary" disabled={busy !== null} onClick={close}>
                {t('common.cancel')}
              </Button>
              <Button
                type="button"
                disabled={blocked || !cookie.trim()}
                loading={busy === 'save'}
                onClick={() => void run('save')}
              >
                {t('common.save')}
              </Button>
            </>
          }
        >
          <Input
            type="password"
            autoComplete="new-password"
            label="loomy_web_session"
            hint={t('loomy_quota.cookie_hint')}
            disabled={blocked}
            value={cookie}
            onChange={(event) => setCookie(event.target.value)}
          />
        </Modal>
      )}
    </>
  );
}
