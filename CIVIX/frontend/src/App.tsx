import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { authService } from './services/authService';
import { Login } from './pages/Login';
import { AdminLayout } from './layouts/AdminLayout';
import { DriverLayout } from './layouts/DriverLayout';

// Authority Pages (Home: Live Risk Map, Testing Road Blocks, Drainage Map, Scenario Analysis, Model Metrics)
import { LiveRiskMap } from './pages/admin/LiveRiskMap';
import { TestingRoadBlocks } from './pages/admin/TestingRoadBlocks';
import { DrainageMap } from './pages/admin/DrainageMap';
import { ScenarioAnalysis } from './pages/admin/ScenarioAnalysis';
import { ModelMetricsPage } from './pages/admin/ModelMetrics';

// Driver Pages
import { DriverRouting } from './pages/driver/DriverRouting';

const RequireRole: React.FC<{ role: 'admin' | 'driver'; children: React.ReactElement }> = ({
  role,
  children,
}) => {
  const user = authService.getStoredUser();
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (user.role !== role) {
    return <Navigate to={user.role === 'admin' ? '/admin/live-risk-map' : '/driver/routing'} replace />;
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
        <Route index element={<Navigate to="/admin/live-risk-map" replace />} />
        <Route path="live-risk-map" element={<LiveRiskMap />} />
        <Route path="testing-road-blocks" element={<TestingRoadBlocks />} />
        <Route path="drainage-map" element={<DrainageMap />} />
        <Route path="scenario-analysis" element={<ScenarioAnalysis />} />
        <Route path="model-metrics" element={<ModelMetricsPage />} />
        <Route path="overview" element={<Navigate to="/admin/live-risk-map" replace />} />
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
        <Route path="map" element={<Navigate to="/driver/routing" replace />} />
      </Route>

      {/* Always open Login page first */}
      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
};

export default App;
