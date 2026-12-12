import React from 'react';
import { useNavigate } from 'react-router-dom';
import { authService } from '../services/authService';
import { ShieldAlert, User, LogOut, Navigation, BarChart3 } from 'lucide-react';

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
    <header className="h-16 bg-white/90 backdrop-blur-md border-b border-sky-200/70 px-6 flex items-center justify-between sticky top-0 z-30 shadow-xs">
      <div className="flex items-center space-x-3">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-r from-sky-500 to-emerald-500 flex items-center justify-center text-white shadow-md">
          <ShieldAlert className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-sm sm:text-base font-bold text-slate-900 leading-tight">
            Bengaluru Urban Flood Risk &amp; Emergency Routing
          </h1>
        </div>
      </div>

      <div className="flex items-center space-x-3">
        {/* Active Portal Badge (no cross-portal switching) */}
        <div
          className={`flex items-center px-3 py-1.5 rounded-xl text-xs font-bold shadow-2xs ${
            currentRole === 'admin'
              ? 'bg-gradient-to-r from-sky-500 to-emerald-500 text-white'
              : 'bg-gradient-to-r from-rose-500 to-amber-500 text-white'
          }`}
        >
          {currentRole === 'admin' ? (
            <>
              <BarChart3 className="w-3.5 h-3.5 mr-1.5" />
              <span>Authority Portal</span>
            </>
          ) : (
            <>
              <Navigation className="w-3.5 h-3.5 mr-1.5" />
              <span>Driver Portal</span>
            </>
          )}
        </div>

        <div className="flex items-center space-x-2.5 pl-2 border-l border-slate-200">
          <div className="flex items-center space-x-2">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-400 to-sky-500 flex items-center justify-center text-white text-xs font-bold shadow-xs">
              <User className="w-4 h-4" />
            </div>
            <div className="hidden sm:block text-left">
              <p className="text-xs font-semibold text-slate-800">{user?.username || 'Officer'}</p>
              <p className="text-[10px] text-slate-500 capitalize">
                {currentRole === 'admin' ? 'Authority' : 'Driver'}
              </p>
            </div>
          </div>
          <button
            onClick={handleLogout}
            title="Sign out"
            className="flex items-center space-x-1 px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 rounded-lg border border-rose-200 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </div>
    </header>
  );
};
