import React from 'react';
import { Outlet } from 'react-router-dom';
import { Header } from '../components/Header';
import { ShieldAlert } from 'lucide-react';

export const DriverLayout: React.FC = () => {
  return (
    <div
      className="min-h-screen flex flex-col text-slate-800"
      style={{
        background: 'linear-gradient(135deg, #e0f2fe 0%, #fce7f3 50%, #dcfce7 100%)',
      }}
    >
      <Header currentRole="driver" />

      <div className="bg-white/80 backdrop-blur-md border-b border-rose-200/70 px-6 py-2.5 flex items-center justify-between shadow-2xs">
        <div className="flex items-center space-x-2 text-xs">
          <span className="font-semibold text-slate-700 flex items-center">
            <ShieldAlert className="w-4 h-4 text-rose-600 mr-1.5" />
            Driver Navigation Interface
          </span>
          <span className="text-slate-300">|</span>
          <span className="text-slate-500">Live Bengaluru Weather &amp; Optimal Routing</span>
        </div>
      </div>

      <main className="flex-1 p-6 max-w-7xl mx-auto w-full">
        <Outlet />
      </main>
    </div>
  );
};
