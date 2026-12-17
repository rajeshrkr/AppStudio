import ExpoSettingsPage from './features/expo/ExpoSettingsPage';
import MonitorPage from './features/monitor/MonitorPage';
import RoleGuidePage from './features/guides/RoleGuidePage';
import VisualSpBuilderPage from './features/visualSp/VisualSpBuilderPage';
import DevelopmentStatusPage from './features/developmentStatus/DevelopmentStatusPage';
import ProjectTransferPage from './features/projectTransfer/ProjectTransferPage';
import ProjectSqlMappingPage from './features/dataSources/ProjectSqlMappingPage';
import ProjectAssetsPage from './features/assets/ProjectAssetsPage';
import ProjectPluginsPage from './features/plugins/ProjectPluginsPage';
import ApiTesterPage from './features/apiTester/ApiTesterPage';
import ProjectApiEndpointsPage from './features/apiEndpoints/ProjectApiEndpointsPage';
import AiAppDesignerPage from './features/aiDesigner/AiAppDesignerPage';
import AiSettingsPage from './features/aiSettings/AiSettingsPage';
import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import RequireAuth from './shared/auth/RequireAuth';
import AppLayout from './shared/components/layout/AppLayout';
import LoginPage from './features/auth/LoginPage';
import DashboardPage from './features/dashboard/DashboardPage';
import ProjectListPage from './features/projects/ProjectListPage';
import ProjectFormPage from './features/projects/ProjectFormPage';
import ProjectDetailsPage from './features/projects/ProjectDetailsPage';
import ScreenListPage from './features/screens/ScreenListPage';
import AllScreensPage from './features/screens/AllScreensPage';
import ScreenFormPage from './features/screens/ScreenFormPage';
import { InlineLoading } from './shared/components/feedback/LoadingOverlay';

import AuditLogPage from './features/audit/AuditLogPage';
import GatewayOperationFormPage from './features/dataSources/GatewayOperationFormPage';
import GatewayOperationDetailsPage from './features/dataSources/GatewayOperationDetailsPage';
import NotFoundPage from './features/planned/NotFoundPage';
import ActionsOverviewPage from './features/actions/ActionsOverviewPage';
import StyleGuidePage from './features/styleGuide/StyleGuidePage';
import RoleAdminPage from './features/roles/RoleAdminPage';
import ComponentLibraryPage from './features/components/ComponentLibraryPage';

import ComponentRequestsPage from './features/components/ComponentRequestsPage';
import AssignmentsPage from './features/roles/AssignmentsPage';
import BuildRequestsPage from './features/roles/BuildRequestsPage';
import ExternalAppsPage from './features/externalApps/ExternalAppsPage';
import ExternalAppPage from './features/externalApps/ExternalAppPage';
import { useAuth } from './shared/auth/AuthContext';
import TechnicalDocsPage from './features/technicalDocs/TechnicalDocsPage';
import PreviewLauncherPage from './features/preview/PreviewLauncherPage';
import AppSessionsPage from './features/appSessions/AppSessionsPage';

/** The designer (with react-native-web previews) loads on demand to keep the rest of the Studio light. */
const ScreenDesignerPage = lazy(() => import('./features/screenDesigner/ScreenDesignerPage'));
const PreviewPage = lazy(() => import('./features/preview/PreviewPage'));
// The component editor shows live component previews (the canvas components): loaded on demand too.
const ComponentEditorPage = lazy(() => import('./features/components/ComponentEditorPage'));
const previewFallback = (
  <div className="surface-card">
    <InlineLoading text="Loading preview..." />
  </div>
);
const designerFallback = (
  <div className="surface-card">
    <InlineLoading text="Loading designer..." />
  </div>
);

export default function App() {
  const {user}=useAuth();
  const role=user?.role;
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="projects" element={<ProjectListPage />} />
        <Route path="projects/new" element={role==='Admin'?<ProjectFormPage />:<Navigate to="/projects" replace />} />
        <Route path="projects/:projectId" element={<ProjectDetailsPage />} />
        <Route path="projects/:projectId/development-status" element={role==='Project Manager'||role==='Developer'?<DevelopmentStatusPage />:<Navigate to="/projects" replace />} />
        <Route path="projects/:projectId/edit" element={role==='Admin'?<ProjectFormPage />:<Navigate to="/projects" replace />} />
        <Route path="projects/:projectId/screens" element={role==='Project Manager'||role==='Developer'?<ScreenListPage />:<Navigate to="/projects" replace />} />
        <Route path="projects/:projectId/screens/new" element={role==='Project Manager'?<ScreenFormPage />:<Navigate to="/screens" replace />} />
        <Route path="projects/:projectId/screens/:screenId/edit" element={role==='Project Manager'?<ScreenFormPage />:<Navigate to="/screens" replace />} />
        <Route
          path="projects/:projectId/screens/:screenId/designer"
          element={
            <Suspense fallback={designerFallback}>
              <ScreenDesignerPage />
            </Suspense>
          }
        />
        <Route path="screens" element={role==='Project Manager'||role==='Developer'?<AllScreensPage />:<Navigate to="/projects" replace />} />
        <Route path="style-guide" element={role==='Admin'?<StyleGuidePage />:<Navigate to="/" replace />} />
        <Route path="components" element={<ComponentLibraryPage />} />
        {/* Built-in component editor: Admin only. */}
        <Route path="components/:componentId/edit" element={role==='Admin'?<Suspense fallback={designerFallback}><ComponentEditorPage /></Suspense>:<Navigate to="/components" replace />} />
        <Route path="component-requests" element={role==='Admin'||role==='Project Manager'?<ComponentRequestsPage />:<Navigate to="/" replace />} />
        <Route path="users" element={role==='Admin'?<RoleAdminPage />:<Navigate to="/" replace />} />
        <Route path="assignments" element={role==='Admin'||role==='Project Manager'?<AssignmentsPage />:<Navigate to="/" replace />} />
        <Route path="app-monitor" element={<MonitorPage />} />
        <Route path="app-sessions" element={role==='Admin'||role==='Project Manager'?<AppSessionsPage />:<Navigate to="/" replace />} />
        <Route path="studio-monitor" element={role==='Admin'?<MonitorPage studio />:<Navigate to="/" replace />} />
        <Route path="audit-logs" element={role==='Admin'?<AuditLogPage />:<Navigate to="/" replace />} />
        <Route path="api-endpoints" element={role==='Project Manager'?<ProjectApiEndpointsPage />:<Navigate to="/" replace />} />
        <Route path="data-sources" element={role==='Project Manager'?<ProjectSqlMappingPage />:<Navigate to="/" replace />} />
        <Route path="assets" element={role==='Project Manager'||role==='Developer'?<ProjectAssetsPage />:<Navigate to="/" replace />} />
        <Route path="tools/api-tester" element={role==='Admin'||role==='Project Manager'?<ApiTesterPage />:<Navigate to="/" replace />} />
        <Route path="plugins" element={role==='Project Manager'||role==='Developer'?<ProjectPluginsPage />:<Navigate to="/" replace />} />
        <Route path="data-sources/new" element={role==='Admin'?<GatewayOperationFormPage />:<Navigate to="/" replace />} />
        <Route path="data-sources/:operationId" element={role==='Admin'?<GatewayOperationDetailsPage />:<Navigate to="/" replace />} />
        <Route path="data-sources/:operationId/edit" element={role==='Admin'?<GatewayOperationFormPage />:<Navigate to="/" replace />} />
        <Route path="admin/project-transfer" element={role==='Admin'?<ProjectTransferPage />:<Navigate to="/" replace />} />
        <Route path="admin/ai-settings" element={role==='Admin'?<AiSettingsPage />:<Navigate to="/" replace />} />
        <Route path="ai-designer" element={role==='Project Manager'||role==='Developer'?<AiAppDesignerPage />:<Navigate to="/" replace />} />
        <Route path="development-tools/visual-sp-builder" element={role==='Admin'||role==='Project Manager'||role==='Developer'?<VisualSpBuilderPage />:<Navigate to="/" replace />} />
        <Route path="actions" element={role==='Project Manager'||role==='Developer'?<ActionsOverviewPage />:<Navigate to="/" replace />} />
        <Route path="workflows" element={<Navigate to="/actions" replace />} />
        {/* Preview: Project Managers and Developers (not the Admin). */}
        <Route path="preview" element={role==='Admin'?<Navigate to="/" replace />:<PreviewLauncherPage />} />
        <Route
          path="projects/:projectId/preview"
          element={
            role==='Admin'?<Navigate to="/projects" replace />:
            <Suspense fallback={previewFallback}>
              <PreviewPage />
            </Suspense>
          }
        />
        <Route path="help-center" element={<RoleGuidePage />} />
        <Route path="technical-docs" element={role==='Admin'||role==='Project Manager'?<TechnicalDocsPage />:<Navigate to="/" replace />} />
        <Route path="admin/expo-settings" element={role==='Admin'?<ExpoSettingsPage />:<Navigate to="/" replace />} />
        <Route path="builds" element={role==='Admin'||role==='Project Manager'?<BuildRequestsPage />:<Navigate to="/" replace />} />
        <Route path="external-apps" element={role==='Admin'||role==='Project Manager'?<ExternalAppsPage />:<Navigate to="/" replace />} />
        <Route path="external-apps/:externalAppId" element={role==='Admin'||role==='Project Manager'?<ExternalAppPage />:<Navigate to="/" replace />} />
        <Route path="home" element={<Navigate to="/" replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
