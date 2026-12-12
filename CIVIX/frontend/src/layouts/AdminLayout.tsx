import React from 'react';
import { Outlet, NavLink } from 'react-router-dom';
import { Header } from '../components/Header';
import { LayoutDashboard, Map, Layers } from 'lucide-react';

export const AdminLayout: React.FC = () => {
  const navItems = [
    { to: '/admin/overview', label: 'Overview', icon: LayoutDashboard },
    { to: '/admin/live-risk-map', label: 'Live Risk Map', icon: Map },
    { to: '/admin/scenario-analysis', label: 'Scenario Analysis', icon: Layers },
  ];

  return (
    <div
      className="min-h-screen flex flex-col text-slate-800"
      style={{
        background:
          'linear-gradient(135deg, #d1fae5 0%, #e0f2fe 35%, #fce7f3 70%, #dcfce7 100%)',
      }}
    >
      <Header currentRole="admin" />

      {/* Top Navigation Bar (No Left Sidebar) */}
      <div className="bg-white/75 backdrop-blur-md border-b border-sky-200/70 px-6 py-2.5 shadow-2xs">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `flex items-center space-x-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                      isActive
                        ? 'bg-gradient-to-r from-sky-500 to-emerald-500 text-white shadow-md'
                        : 'bg-white/80 text-slate-700 hover:bg-sky-50 border border-sky-100'
                    }`
                  }
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </div>

          <div className="text-[11px] font-semibold text-slate-600 bg-white/80 px-3 py-1.5 rounded-full border border-emerald-200">
            Bengaluru Urban District • City-Wide Coverage
          </div>
        </div>
      </div>

      <main className="flex-1 p-6 overflow-y-auto max-w-7xl mx-auto w-full">
        <Outlet />
      </main>
    </div>
  );
};
