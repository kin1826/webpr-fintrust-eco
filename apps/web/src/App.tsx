import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { SessionProvider } from './context/SessionContext';
import { ToastProvider } from './context/ToastContext';
import { CompareProvider } from './context/CompareContext';
import { HomePage } from './pages/public/HomePage';
import { MarketplacePage } from './pages/public/MarketplacePage';
import { PackageDetailPage } from './pages/public/PackageDetailPage';
import { ComparePackagesPage } from './pages/public/ComparePackagesPage';
import { LenderDirectoryPage } from './pages/public/LenderDirectoryPage';
import { LenderPublicDetailPage } from './pages/public/LenderPublicDetailPage';
import { AppGuidePage } from './pages/public/AppGuidePage';
import { DemoPage } from './pages/DemoPage';
import { LenderDashboardPage } from './pages/lender/LenderDashboardPage';
import { LenderOrganizationPage } from './pages/lender/LenderOrganizationPage';
import { LenderPackagesPage } from './pages/lender/LenderPackagesPage';
import { LenderPackageFormPage } from './pages/lender/LenderPackageFormPage';
import { LenderApplicationsPage } from './pages/lender/LenderApplicationsPage';
import { LenderApplicationDetailPage } from './pages/lender/LenderApplicationDetailPage';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import { AdminOrganizationsPage } from './pages/admin/AdminOrganizationsPage';
import { AdminOrganizationDetailPage } from './pages/admin/AdminOrganizationDetailPage';
import { AdminMonitoringPage } from './pages/admin/AdminMonitoringPage';
import { P1PlaceholderPage } from './pages/P1PlaceholderPage';
import { NotFoundPage } from './pages/NotFoundPage';

export function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <SessionProvider>
          <CompareProvider>
            <Routes>
              {/* Public P0 & P1 */}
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
              <Route path="/demo" element={<DemoPage />} />

              {/* Lender Portal P0 & P1 */}
              <Route path="/lender" element={<LenderDashboardPage />} />
              <Route
                path="/lender/organization"
                element={<LenderOrganizationPage />}
              />
              <Route path="/lender/packages" element={<LenderPackagesPage />} />
              <Route
                path="/lender/packages/new"
                element={<LenderPackageFormPage />}
              />
              <Route
                path="/lender/packages/:packageId/edit"
                element={<LenderPackageFormPage />}
              />
              <Route
                path="/lender/applications"
                element={<LenderApplicationsPage />}
              />
              <Route
                path="/lender/applications/:applicationId"
                element={<LenderApplicationDetailPage />}
              />

              {/* Lender P1 stubs */}
              <Route
                path="/lender/staff"
                element={
                  <P1PlaceholderPage
                    scope="lender"
                    title="Quản trị nhân sự (P1)"
                    description="Mời nhân sự mẫu, chấp nhận giả lập, đổi vai trò Manager/Staff và thu hồi quyền thuộc giai đoạn P1."
                    backTo="/lender"
                    backLabel="Về tổng quan Lender"
                  />
                }
              />
              <Route
                path="/lender/activity"
                element={
                  <P1PlaceholderPage
                    scope="lender"
                    title="Khoản vay, kỳ trả & thông báo (P1)"
                    description="Theo dõi khoản vay mẫu, lịch kỳ trả nợ và thông báo người dùng thuộc giai đoạn P1."
                    backTo="/lender"
                    backLabel="Về tổng quan Lender"
                  />
                }
              />

              {/* Admin Portal P0 & P1 */}
              <Route path="/admin" element={<AdminDashboardPage />} />
              <Route
                path="/admin/organizations"
                element={<AdminOrganizationsPage />}
              />
              <Route
                path="/admin/organizations/:orgId"
                element={<AdminOrganizationDetailPage />}
              />
              <Route
                path="/admin/monitoring"
                element={<AdminMonitoringPage />}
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
