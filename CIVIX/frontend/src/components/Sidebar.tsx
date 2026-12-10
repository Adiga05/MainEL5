import React from 'react';
import { NavLink } from 'react-router-dom';
import { LayoutDashboard, Map, Layers } from 'lucide-react';

interface SidebarProps {
  className?: string;
}

export const Sidebar: React.FC<SidebarProps> = ({ className = '' }) => {
  const navItems = [
    { to: '/admin/overview', label: 'Overview', icon: LayoutDashboard },
    { to: '/admin/live-risk-map', label: 'Live Risk Map', icon: Map },
    { to: '/admin/scenario-analysis', label: 'Scenario Analysis', icon: Layers },
  ];

  return (
    <aside className={`w-64 bg-gradient-to-b from-slate-900 via-indigo-950 to-slate-900 text-slate-200 flex flex-col shrink-0 min-h-[calc(100vh-4rem)] border-r border-indigo-500/20 shadow-xl ${className}`}>
      <nav className="flex-1 px-3 py-5 space-y-2">
        <div className="px-3 pb-2 text-[10px] font-bold tracking-wider uppercase text-indigo-300/80">
          Authority Controls
        </div>
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex items-center space-x-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                  isActive
                    ? 'bg-gradient-to-r from-cyan-500/30 to-fuchsia-500/30 text-white border border-cyan-400/50 shadow-md'
                    : 'text-slate-300 hover:text-white hover:bg-white/10'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0 text-cyan-300" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="p-3.5 m-3 rounded-2xl bg-gradient-to-br from-emerald-500/20 to-cyan-500/20 border border-emerald-400/30 text-[11px] text-emerald-100">
        <div className="font-bold text-emerald-300 flex items-center space-x-1.5 mb-0.5">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse inline-block"></span>
          <span>Bengaluru City-Wide</span>
        </div>
        <div className="text-slate-300 text-[10px]">9 Spatial Risk Segments</div>
        <div className="text-[10px] text-cyan-300 mt-1 font-mono">12.834° – 13.144° N</div>
      </div>
    </aside>
  );
};
