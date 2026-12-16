import React from 'react';
import { Outlet } from 'react-router-dom';
import { Header } from '../components/Header';

export const DriverLayout: React.FC = () => {
  return (
    <div
      className="min-h-screen flex flex-col text-slate-900"
      style={{
        background:
          'linear-gradient(155deg, #E0F2FE 0%, #F0FDFA 48%, #FFFFFF 100%)',
      }}
    >
      <Header currentRole="driver" />

      <div className="bg-white/75 backdrop-blur-xl border-b border-sky-200/70 px-4 sm:px-6 py-2 flex items-center justify-between">
        <div className="max-w-7xl mx-auto w-full flex items-center justify-between text-xs">
          <div className="flex items-center space-x-2">
            <span className="font-bold text-slate-900">Driver Navigation Interface</span>
            <span className="text-slate-300">|</span>
            <span className="text-slate-600 font-medium">
              Live Bengaluru Weather &amp; Flood-Safe Routing
            </span>
          </div>
          <span className="hidden sm:inline-flex items-center space-x-1.5 text-[11px] font-bold text-teal-700 bg-teal-50 px-2.5 py-1 rounded-full border border-teal-200">
            <span className="w-2 h-2 rounded-full bg-[#14B8A6]" />
            <span>Live Sync Active</span>
          </span>
        </div>
      </div>

      <main className="flex-1 p-3 sm:p-5 lg:p-6 max-w-7xl mx-auto w-full">
        <Outlet />
      </main>
    </div>
  );
};
