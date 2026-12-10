import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authService } from '../services/authService';
import { ShieldAlert, Lock, User, ArrowRight, Info, Navigation, BarChart3 } from 'lucide-react';

export const Login: React.FC = () => {
  const navigate = useNavigate();
  const [selectedRole, setSelectedRole] = useState<'admin' | 'driver'>('admin');
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('admin123');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await authService.login(username, password);
      if (res.user.role === 'admin') {
        navigate('/admin/overview');
      } else {
        navigate('/driver/routing');
      }
    } catch (err: any) {
      setError(err.message || 'Invalid username or password.');
    } finally {
      setLoading(false);
    }
  };

  const selectPortal = (role: 'admin' | 'driver') => {
    setSelectedRole(role);
    setError(null);
    if (role === 'admin') {
      setUsername('admin');
      setPassword('admin123');
    } else {
      setUsername('driver1');
      setPassword('driver123');
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-950 via-purple-900 to-cyan-900 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8 relative overflow-hidden">
      <div className="absolute -top-24 -left-24 w-96 h-96 bg-cyan-500/20 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-24 -right-24 w-96 h-96 bg-fuchsia-500/20 rounded-full blur-3xl pointer-events-none" />

      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center relative z-10">
        <div className="mx-auto w-16 h-16 rounded-2xl bg-gradient-to-br from-cyan-400 to-indigo-600 flex items-center justify-center text-white shadow-2xl mb-4">
          <ShieldAlert className="w-9 h-9" />
        </div>
        <h2 className="text-2xl font-extrabold tracking-tight text-white">
          Bengaluru Flood Risk &amp; Emergency Routing
        </h2>
        <p className="mt-1.5 text-xs text-cyan-200 font-medium">
          Choose your portal below to sign in to Authority or Driver section
        </p>
      </div>

      <div className="mt-7 sm:mx-auto sm:w-full sm:max-w-md relative z-10">
        <div className="bg-white/95 backdrop-blur-md py-7 px-6 shadow-2xl rounded-3xl sm:px-9 border border-white/40">
          {/* Role Selector Cards */}
          <div className="grid grid-cols-2 gap-3 mb-5">
            <button
              type="button"
              onClick={() => selectPortal('admin')}
              className={`p-3 rounded-2xl border-2 text-left transition-all ${
                selectedRole === 'admin'
                  ? 'border-indigo-600 bg-gradient-to-br from-indigo-50 to-cyan-50 shadow-md'
                  : 'border-slate-200 bg-slate-50 hover:border-indigo-300'
              }`}
            >
              <div className="flex items-center space-x-2 mb-1">
                <BarChart3 className={`w-4 h-4 ${selectedRole === 'admin' ? 'text-indigo-600' : 'text-slate-500'}`} />
                <span className="text-xs font-bold text-slate-900">Authority</span>
              </div>
              <p className="text-[10px] text-slate-500">Overview, Live Risk Map &amp; Scenario Analysis</p>
            </button>

            <button
              type="button"
              onClick={() => selectPortal('driver')}
              className={`p-3 rounded-2xl border-2 text-left transition-all ${
                selectedRole === 'driver'
                  ? 'border-rose-500 bg-gradient-to-br from-rose-50 to-amber-50 shadow-md'
                  : 'border-slate-200 bg-slate-50 hover:border-rose-300'
              }`}
            >
              <div className="flex items-center space-x-2 mb-1">
                <Navigation className={`w-4 h-4 ${selectedRole === 'driver' ? 'text-rose-600' : 'text-slate-500'}`} />
                <span className="text-xs font-bold text-slate-900">Driver</span>
              </div>
              <p className="text-[10px] text-slate-500">Live Optimal Emergency Navigation</p>
            </button>
          </div>

          <form className="space-y-4" onSubmit={handleSubmit}>
            {error && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-start space-x-2">
                <Info className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Username</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <User className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="block w-full pl-9 pr-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-hidden focus:ring-2 focus:ring-indigo-400 bg-slate-50"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="block w-full pl-9 pr-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-hidden focus:ring-2 focus:ring-indigo-400 bg-slate-50"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className={`w-full flex justify-center items-center py-2.5 px-4 rounded-xl shadow-md text-xs font-bold text-white transition-all ${
                selectedRole === 'admin'
                  ? 'bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-700 hover:to-cyan-700'
                  : 'bg-gradient-to-r from-rose-500 to-amber-500 hover:from-rose-600 hover:to-amber-600'
              }`}
            >
              <span>{loading ? 'Signing In...' : `Sign In to ${selectedRole === 'admin' ? 'Authority' : 'Driver'} Section`}</span>
              <ArrowRight className="w-4 h-4 ml-1.5" />
            </button>
          </form>

          <div className="mt-4 pt-3 border-t border-slate-100 flex justify-between text-[11px] text-slate-500">
            <span>Authority: <strong>admin</strong> / <strong>admin123</strong></span>
            <span>Driver: <strong>driver1</strong> / <strong>driver123</strong></span>
          </div>
        </div>
      </div>
    </div>
  );
};
