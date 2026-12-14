import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { SessionProvider } from './context/SessionContext';
import { ToastProvider } from './context/ToastContext';
import { CompareProvider } from './context/CompareContext';
import { LegacySessionProvider } from './services/LegacySessionContext';
import { HomePage } from './pages/public/HomePage';
import { MarketplacePage } from './pages/public/MarketplacePage';
import { PackageDetailPage } from './pages/public/PackageDetailPage';
import { ComparePackagesPage } from './pages/public/ComparePackagesPage';
import { LenderDirectoryPage } from './pages/public/LenderDirectoryPage';
import { LenderPublicDetailPage } from './pages/public/LenderPublicDetailPage';
import { AppGuidePage } from './pages/public/AppGuidePage';
import { LoginPage } from './pages/auth/LoginPage';
import { RegisterOrganizationPage } from './pages/auth/RegisterOrganizationPage';
import { AcceptInvitationPage } from './pages/auth/AcceptInvitationPage';
import {
  AdminWorkspacePage,
  BorrowerAccountPage,
  LenderWorkspacePage,
} from './pages/portal/PortalWorkspaces';
import { BorrowerApplicationsPage } from './pages/portal/BorrowerApplicationsPage';
import { DemoPage } from './pages/DemoPage';
import { FullDemoRoutes } from './full-demo/FullDemoRoutes';
import { NotFoundPage } from './pages/NotFoundPage';

export function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <SessionProvider>
          <CompareProvider>
            <Routes>
              {/* Public */}
              <Route path="/" element={<HomePage />} />
              <Route path="/loans" element={<MarketplacePage />} />
              <Route path="/loans/compare" element={<ComparePackagesPage />} />
              <Route path="/loans/:packageId" element={<PackageDetailPage />} />
              <Route path="/lenders" element={<LenderDirectoryPage />} />
              <Route
                path="/lenders/:orgId"
                element={<LenderPublicDetailPage />}
              />
              <Route path="/app-guide" element={<AppGuidePage />} />

              {/* Auth (fintrust-v0.2-auth.1 + Phase 04 invitations) */}
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterOrganizationPage />} />
              <Route
                path="/invitations/accept"
                element={<AcceptInvitationPage />}
              />

              {/* Role-guarded Portals */}
              <Route
                path="/lender"
                element={<LenderWorkspacePage section="overview" />}
              />
              <Route
                path="/lender/organization"
                element={<LenderWorkspacePage section="organization" />}
              />
              <Route
                path="/lender/staff"
                element={<LenderWorkspacePage section="staff" />}
              />
              <Route
                path="/lender/packages"
                element={<LenderWorkspacePage section="packages" />}
              />
              <Route
                path="/lender/packages/new"
                element={<LenderWorkspacePage section="packages" />}
              />
              <Route
                path="/lender/packages/:packageId/edit"
                element={<LenderWorkspacePage section="packages" />}
              />
              <Route
                path="/lender/applications"
                element={<LenderWorkspacePage section="applications" />}
              />
              <Route
                path="/lender/applications/:applicationId"
                element={<LenderWorkspacePage section="applications" />}
              />
              <Route
                path="/lender/activity"
                element={<LenderWorkspacePage section="activity" />}
              />

              <Route
                path="/admin"
                element={<AdminWorkspacePage section="overview" />}
              />
              <Route
                path="/admin/review-queue"
                element={<AdminWorkspacePage section="review-queue" />}
              />
              <Route
                path="/admin/applications"
                element={<AdminWorkspacePage section="review-queue" />}
              />
              <Route
                path="/admin/applications/:applicationId"
                element={<AdminWorkspacePage section="review-queue" />}
              />
              <Route
                path="/admin/lookups"
                element={<AdminWorkspacePage section="lookups" />}
              />
              <Route
                path="/admin/inbox"
                element={<AdminWorkspacePage section="inbox" />}
              />
              <Route
                path="/admin/organizations"
                element={<AdminWorkspacePage section="organizations" />}
              />
              <Route
                path="/admin/organizations/:orgId"
                element={<AdminWorkspacePage section="organizations" />}
              />
              <Route
                path="/admin/monitoring"
                element={<AdminWorkspacePage section="monitoring" />}
              />

              <Route path="/account" element={<BorrowerAccountPage />} />
              <Route
                path="/account/applications"
                element={<BorrowerApplicationsPage />}
              />
              <Route
                path="/account/applications/:applicationId"
                element={<BorrowerApplicationsPage />}
              />

              {/* Legacy v1 Regression Routes (unlinked from main v0.2 navigation) */}
              <Route
                path="/demo"
                element={
                  <LegacySessionProvider>
                    <DemoPage />
                  </LegacySessionProvider>
                }
              />
              <Route
                path="/full-demo/*"
                element={
                  <LegacySessionProvider>
                    <FullDemoRoutes />
                  </LegacySessionProvider>
                }
              />

              {/* 404 */}
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </CompareProvider>
        </SessionProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}

export default App;
