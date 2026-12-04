import { Route, Routes } from 'react-router-dom';
import { FullDemoHomePage } from './pages/FullDemoHomePage';
import {
  FullDemoOrganizationPage,
  FullDemoPackagesPage,
  FullDemoStaffPage,
} from './pages/FullDemoOrgStaffPackagesPage';
import {
  FullDemoApplicationsListPage,
  FullDemoBankApplicationDetailPage,
} from './pages/FullDemoApplicationsPage';
import {
  FullDemoAdminApplicationDetailPage,
  FullDemoAdminOrganizationsPage,
  FullDemoAdminQueuePage,
} from './pages/FullDemoAdminPage';
import { FullDemoNotificationsPage } from './pages/FullDemoNotificationsPage';

export function FullDemoRoutes() {
  return (
    <Routes>
      <Route index element={<FullDemoHomePage />} />
      <Route
        path="lender/organization"
        element={<FullDemoOrganizationPage />}
      />
      <Route path="lender/staff" element={<FullDemoStaffPage />} />
      <Route path="lender/packages" element={<FullDemoPackagesPage />} />
      <Route
        path="lender/applications"
        element={<FullDemoApplicationsListPage />}
      />
      <Route
        path="lender/applications/:applicationId"
        element={<FullDemoBankApplicationDetailPage />}
      />
      <Route
        path="admin/organizations"
        element={<FullDemoAdminOrganizationsPage />}
      />
      <Route path="admin/queue" element={<FullDemoAdminQueuePage />} />
      <Route
        path="admin/applications/:applicationId"
        element={<FullDemoAdminApplicationDetailPage />}
      />
      <Route path="notifications" element={<FullDemoNotificationsPage />} />
    </Routes>
  );
}
