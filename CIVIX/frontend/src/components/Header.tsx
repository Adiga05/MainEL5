import React from 'react';
import { useNavigate } from 'react-router-dom';
import { authService } from '../services/authService';
import { ShieldAlert, User, LogOut } from 'lucide-react';

interface HeaderProps {
  currentRole: 'admin' | 'driver';
}

export const Header: React.FC<HeaderProps> = ({ currentRole }) => {
  const navigate = useNavigate();
  const user = authService.getStoredUser();

  const handleLogout = () => {
    authService.logout();
    navigate('/login');
  };

  return (
    <header className="h-16 bg-white/80 backdrop-blur-xl border-b border-sky-200/80 px-4 sm:px-6 flex items-center justify-between sticky top-0 z-40 shadow-[0_4px_24px_-6px_rgba(11,95,255,0.08)]">
      <div className="flex items-center space-x-3 min-w-0">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#0B5FFF] to-[#38BDF8] flex items-center justify-center text-white shadow-md shadow-sky-500/20 shrink-0">
          <ShieldAlert className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <h1 className="text-sm sm:text-base font-extrabold text-slate-900 tracking-tight truncate">
            Bengaluru Urban Flood Risk &amp; Emergency Routing
          </h1>
          <p className="text-[11px] text-slate-500 font-medium hidden sm:block">
            3D Pluvial Flood Command &amp; Live Emergency Navigation
          </p>
        </div>
      </div>

      <div className="flex items-center space-x-2.5 sm:space-x-3 shrink-0">
        <div
          className={`flex items-center px-3 py-1.5 rounded-xl text-xs font-bold shadow-xs ${
            currentRole === 'admin'
              ? 'bg-gradient-to-r from-[#0B5FFF] to-[#38BDF8] text-white'
              : 'bg-gradient-to-r from-[#14B8A6] to-[#0B5FFF] text-white'
          }`}
        >
          <span>{currentRole === 'admin' ? 'Authority Portal' : 'Driver Portal'}</span>
        </div>

        <div className="flex items-center space-x-2 pl-2 border-l border-slate-200">
          <div className="flex items-center space-x-2">
            <div className="w-8 h-8 rounded-xl bg-sky-100 border border-sky-200 flex items-center justify-center text-[#0B5FFF] text-xs font-bold">
              <User className="w-4 h-4" />
            </div>
            <div className="hidden md:block text-left">
              <p className="text-xs font-bold text-slate-900 leading-tight">
                {user?.username || 'Officer'}
              </p>
              <p className="text-[10px] font-semibold text-slate-500 capitalize">
                {currentRole === 'admin' ? 'Authority' : 'Driver'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            className="flex items-center space-x-1 px-2.5 py-1.5 text-xs font-bold text-red-600 hover:bg-red-50 rounded-xl border border-red-200/80 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </div>
    </header>
  );
};
