import type { DevEcoQuotaData, DevEcoQuotaState } from '@/types';
import { devEcoQuotaApi } from '@/services/api/devEcoQuota';
import { normalizeAuthIndex } from '@/utils/authIndex';
import { isDevEcoFile, isDisabledAuthFile } from '@/utils/quota';
import type { QuotaProviderData } from '../types';

export const DEVECO_CONFIG: QuotaProviderData<DevEcoQuotaState, DevEcoQuotaData> = {
  type: 'deveco',
  i18nPrefix: 'deveco_quota',
  filterFn: (file) => isDevEcoFile(file) && !isDisabledAuthFile(file),
  async fetchQuota(file, t) {
    const authIndex = normalizeAuthIndex(file['auth_index'] ?? file.authIndex);
    if (!authIndex) throw new Error(t('deveco_quota.missing_auth_index'));
    const data = await devEcoQuotaApi.fetchQuota(authIndex);
    if (!data) throw new Error(t('deveco_quota.empty_data'));
    return data;
  },
  storeSelector: (state) => state.devEcoQuota,
  storeSetter: 'setDevEcoQuota',
  buildLoadingState: () => ({ status: 'loading' }),
  buildSuccessState: (data) => ({ status: 'success', ...data }),
  buildErrorState: (error, errorStatus) => ({ status: 'error', error, errorStatus }),
};
