import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { SessionProvider } from './context/SessionContext';
import { ToastProvider } from './context/ToastContext';
import { CompareProvider } from './context/CompareContext';
import { HomePage } from './pages/public/HomePage';
import { MarketplacePage } from './pages/public/MarketplacePage';
import { PackageDetailPage } from './pages/public/PackageDetailPage';
import { AppGuidePage } from './pages/public/AppGuidePage';
import { DemoPage } from './pages/DemoPage';
import { LenderDashboardPage } from './pages/lender/LenderDashboardPage';
import { LenderOrganizationPage } from './pages/lender/LenderOrganizationPage';
import { LenderPackagesPage } from './pages/lender/LenderPackagesPage';
import { LenderPackageFormPage } from './pages/lender/LenderPackageFormPage';
import { LenderApplicationsPage } from './pages/lender/LenderApplicationsPage';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import { AdminOrganizationsPage } from './pages/admin/AdminOrganizationsPage';
import { AdminOrganizationDetailPage } from './pages/admin/AdminOrganizationDetailPage';
import { P1PlaceholderPage } from './pages/P1PlaceholderPage';
import { NotFoundPage } from './pages/NotFoundPage';

export function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <SessionProvider>
          <CompareProvider>
            <Routes>
              {/* Public P0 */}
              <Route path="/" element={<HomePage />} />
              <Route path="/loans" element={<MarketplacePage />} />
              <Route path="/loans/:packageId" element={<PackageDetailPage />} />
              <Route path="/app-guide" element={<AppGuidePage />} />
              <Route path="/demo" element={<DemoPage />} />

              {/* Public P1 stubs */}
              <Route
                path="/loans/compare"
                element={
                  <P1PlaceholderPage
                    scope="public"
                    title="So sánh gói vay (P1)"
                    description="Bảng so sánh chi tiết 2–3 gói vay theo cùng cột lãi suất, hạn mức và điều kiện thuộc giai đoạn P1."
                    backTo="/loans"
                    backLabel="Quay lại Marketplace"
                  />
                }
              />

              {/* Lender Portal P0 */}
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

              {/* Lender P1 stubs */}
              <Route
                path="/lender/applications/:applicationId"
                element={
                  <P1PlaceholderPage
                    scope="lender"
                    title="Chi tiết hồ sơ & FHS (P1)"
                    description="Xem snapshot điều khoản lúc nộp, điểm FHS, kiểm tra đạt/chưa đạt, phân công Staff và chứng cứ SIM-* thuộc giai đoạn P1."
                    backTo="/lender/applications"
                    backLabel="Quay lại danh sách hồ sơ"
                  />
                }
              />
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

              {/* Admin Portal P0 */}
              <Route path="/admin" element={<AdminDashboardPage />} />
              <Route
                path="/admin/organizations"
                element={<AdminOrganizationsPage />}
              />
              <Route
                path="/admin/organizations/:orgId"
                element={<AdminOrganizationDetailPage />}
              />

              {/* Admin P1 stub */}
              <Route
                path="/admin/monitoring"
                element={
                  <P1PlaceholderPage
                    scope="admin"
                    title="Giám sát & Nhật ký kiểm toán (P1)"
                    description="Các tab tài khoản mẫu, giám sát gói, chứng cứ SIM-* và lọc audit log thuộc giai đoạn P1."
                    backTo="/admin"
                    backLabel="Về tổng quan Admin"
                  />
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
