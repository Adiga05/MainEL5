import React from 'react';
import { Outlet, NavLink } from 'react-router-dom';
import { Header } from '../components/Header';

export const AdminLayout: React.FC = () => {
  const navItems = [
    { to: '/admin/live-risk-map', label: 'Home (Live Risk Map)' },
    { to: '/admin/testing-road-blocks', label: 'Testing Road Blocks' },
    { to: '/admin/drainage-map', label: 'Drainage Map' },
    { to: '/admin/scenario-analysis', label: 'Scenario Analysis' },
    { to: '/admin/model-metrics', label: 'Model Metrics' },
  ];

  return (
    <div
      className="min-h-screen flex flex-col text-slate-900"
      style={{
        background:
          'linear-gradient(155deg, #E0F2FE 0%, #F0F9FF 40%, #FFFFFF 75%, #ECFEFF 100%)',
      }}
    >
      <Header currentRole="admin" />

      <nav
        aria-label="Authority navigation"
        className="bg-white/80 backdrop-blur-xl border-b border-sky-200/70 px-4 sm:px-6 py-2.5 sticky top-16 z-30"
      >
        <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
                    isActive
                      ? 'bg-gradient-to-r from-[#0B5FFF] to-[#38BDF8] text-white shadow-md shadow-sky-500/20'
                      : 'bg-white/85 text-slate-700 hover:bg-sky-50 hover:text-[#0B5FFF] border border-sky-100'
                  }`
                }
              >
                <span>{item.label}</span>
              </NavLink>
            ))}
          </div>

          <div className="text-[11px] font-bold text-[#0B5FFF] bg-sky-50/90 px-3 py-1.5 rounded-full border border-sky-200 hidden xl:inline-flex items-center space-x-1.5">
            <span className="w-2 h-2 rounded-full bg-[#14B8A6]" />
            <span>Bengaluru Urban District • 3D City Command</span>
          </div>
        </div>
      </nav>

      <main className="flex-1 p-2 sm:p-4 max-w-[1600px] mx-auto w-full">
        <Outlet />
      </main>
    </div>
  );
};
