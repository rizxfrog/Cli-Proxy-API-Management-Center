import { Navigate, useRoutes, type Location } from 'react-router-dom';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { ProvidersWorkbenchPage } from '@/features/providers/ProvidersWorkbenchPage';
import { ProviderModelsPage } from '@/features/models/ProviderModelsPage';
import { AuthFilesPage } from '@/features/authFiles/AuthFilesPage';
import { AuthFilesOAuthExcludedEditPage } from '@/pages/AuthFilesOAuthExcludedEditPage';
import { AuthFilesOAuthModelAliasEditPage } from '@/pages/AuthFilesOAuthModelAliasEditPage';
import { WebLoginPage } from '@/features/webLogin/WebLoginPage';
import { OAuthPage } from '@/features/oauth/OAuthPage';
import { QuotaPage } from '@/features/quota/QuotaPage';
import { RoutingPage } from '@/features/routing/RoutingPage';
import { PluginResourcePage } from '@/features/plugins/PluginResourcePage';
import { PluginsPage } from '@/features/plugins/PluginsPage';
import { PluginStorePage } from '@/features/plugins/PluginStorePage';
import { ConfigPage } from '@/features/config/ConfigPage';
import { AutoCheckinPage } from '@/features/autoCheckin/AutoCheckinPage';
import { ScheduledTasksPage } from '@/features/scheduledTasks/ScheduledTasksPage';
import { LogsPage } from '@/features/logs/LogsPage';
import { SystemPage } from '@/pages/SystemPage';
import { apiClient } from '@/services/api/client';
import { useAuthStore } from '@/stores';

const createMainRoutes = (
  supportsPlugin: boolean,
  supportsBun: boolean | undefined,
  session: string
) => [
  { path: '/', element: <DashboardPage /> },
  { path: '/dashboard', element: <DashboardPage /> },
  { path: '/settings', element: <Navigate to="/config" replace /> },
  { path: '/api-keys', element: <Navigate to="/config" replace /> },
  { path: '/quick-start', element: <ProvidersWorkbenchPage fixedBrand="apikeyFun" /> },
  { path: '/quick-start/*', element: <Navigate to="/quick-start" replace /> },
  { path: '/ai-providers', element: <ProvidersWorkbenchPage /> },
  { path: '/ai-providers/*', element: <Navigate to="/ai-providers" replace /> },
  { path: '/models', element: <ProviderModelsPage /> },
  { path: '/auth-files', element: <AuthFilesPage /> },
  { path: '/auth-files/oauth-excluded', element: <AuthFilesOAuthExcludedEditPage /> },
  { path: '/auth-files/oauth-model-alias', element: <AuthFilesOAuthModelAliasEditPage /> },
  { path: '/oauth', element: <OAuthPage /> },
  { path: '/web-login', element: <WebLoginPage /> },
  { path: '/routing', element: <RoutingPage /> },
  { path: '/quota', element: <QuotaPage /> },
  supportsPlugin
    ? { path: '/plugin-pages/:pluginId/:menuIndex', element: <PluginResourcePage /> }
    : { path: '/plugin-pages/*', element: <Navigate to="/" replace /> },
  // Keep deep links in place until the Bun probe has finished. Only the native ABI gets pages.
  ...(supportsPlugin || supportsBun
    ? [
        { path: '/plugins', element: <PluginsPage key={session} /> },
        {
          path: '/plugin-store',
          element: <PluginStorePage key={session} supportsBun={supportsBun === true} />,
        },
        { path: '/plugins/*', element: <Navigate to="/plugins" replace /> },
      ]
    : [
        { path: '/plugins/*', element: supportsBun === false ? <Navigate to="/" replace /> : null },
        {
          path: '/plugin-store',
          element: supportsBun === false ? <Navigate to="/" replace /> : null,
        },
      ]),
  { path: '/config', element: <ConfigPage /> },
  { path: '/auto-checkin', element: <AutoCheckinPage /> },
  { path: '/scheduled-tasks', element: <ScheduledTasksPage /> },
  { path: '/logs', element: <LogsPage /> },
  { path: '/system', element: <SystemPage /> },
  { path: '*', element: <Navigate to="/" replace /> },
];

export function MainRoutes({
  location,
  supportsBun,
}: {
  location?: Location;
  supportsBun?: boolean;
}) {
  const supportsPlugin = useAuthStore((state) => state.supportsPlugin);
  const session = useAuthStore(
    (state) =>
      `${apiClient.getConnectionRevision()}:${state.connectionStatus}:${state.supportsPlugin}`
  );
  return useRoutes(createMainRoutes(supportsPlugin, supportsBun, session), location);
}
