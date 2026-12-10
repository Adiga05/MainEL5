import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { authService } from './services/authService';
import { Login } from './pages/Login';
import { AdminLayout } from './layouts/AdminLayout';
import { DriverLayout } from './layouts/DriverLayout';

// Authority Pages (Only Overview, Live Risk Map, Scenario Analysis)
import { Overview } from './pages/admin/Overview';
import { LiveRiskMap } from './pages/admin/LiveRiskMap';
import { ScenarioAnalysis } from './pages/admin/ScenarioAnalysis';

// Driver Pages
import { DriverRouting } from './pages/driver/DriverRouting';
import { DriverMap } from './pages/driver/DriverMap';

const RequireRole: React.FC<{ role: 'admin' | 'driver'; children: React.ReactElement }> = ({
  role,
  children,
}) => {
  const user = authService.getStoredUser();
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (user.role !== role) {
    return <Navigate to={user.role === 'admin' ? '/admin/overview' : '/driver/routing'} replace />;
  }
  return children;
};

export const App: React.FC = () => {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />

      {/* Authority Section: Strictly for Authority role */}
      <Route
        path="/admin"
        element={
          <RequireRole role="admin">
            <AdminLayout />
          </RequireRole>
        }
      >
        <Route index element={<Navigate to="/admin/overview" replace />} />
        <Route path="overview" element={<Overview />} />
        <Route path="live-risk-map" element={<LiveRiskMap />} />
        <Route path="scenario-analysis" element={<ScenarioAnalysis />} />
      </Route>

      {/* Driver Section: Strictly for Driver role */}
      <Route
        path="/driver"
        element={
          <RequireRole role="driver">
            <DriverLayout />
          </RequireRole>
        }
      >
        <Route index element={<Navigate to="/driver/routing" replace />} />
        <Route path="routing" element={<DriverRouting />} />
        <Route path="map" element={<DriverMap />} />
      </Route>

      {/* Always open Login page first */}
      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
};

export default App;
