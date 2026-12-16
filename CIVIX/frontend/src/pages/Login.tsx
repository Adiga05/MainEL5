import React, { Suspense, lazy, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authService } from '../services/authService';
import {
  ShieldAlert,
  Lock,
  User,
  ArrowRight,
  Info,
  Navigation,
  BarChart3,
  UserPlus,
} from 'lucide-react';

const LoginThreeScene = lazy(() =>
  import('../components/LoginThreeScene').then((m) => ({ default: m.LoginThreeScene }))
);

export const Login: React.FC = () => {
  const navigate = useNavigate();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [selectedRole, setSelectedRole] = useState<'admin' | 'driver'>('admin');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loginSuccess, setLoginSuccess] = useState(false);
  const [tilt, setTilt] = useState<{ rx: number; ry: number }>({ rx: 0, ry: 0 });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await authService.login(username, password)
          : await authService.register(fullName, username, password, selectedRole);

      const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      setLoginSuccess(true);
      if (!prefersReduced) {
        await new Promise((r) => setTimeout(r, 520));
      }

      if (res.user.role === 'admin') {
        navigate('/admin/live-risk-map');
      } else {
        navigate('/driver/routing');
      }
    } catch (err: any) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const selectPortal = (role: 'admin' | 'driver') => {
    setSelectedRole(role);
    setError(null);
  };

  const switchMode = (newMode: 'login' | 'register') => {
    setMode(newMode);
    setError(null);
    if (newMode === 'register') {
      setFullName('');
      setUsername('');
      setPassword('');
      setSelectedRole('driver');
    } else {
      selectPortal(selectedRole);
    }
  };

  const handleCardMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: -y * 4.5, ry: x * 5.5 });
  };

  return (
    <div
      className="min-h-screen relative flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8 overflow-hidden"
      style={{
        background: 'linear-gradient(180deg, #3A6EA5 0%, #9DB9CC 58%, #2B3945 100%)',
      }}
    >
      {/* Lazy-Loaded Three.js 3D Bengaluru City Digital Twin */}
      <Suspense fallback={null}>
        <LoginThreeScene loginSuccess={loginSuccess} />
      </Suspense>

      {/* Soft Dark-Slate Vignette Behind Card for High Contrast */}
      <div
        className="fixed inset-0 z-[1] pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 50% 52%, rgba(15, 23, 42, 0.36) 0%, rgba(15, 23, 42, 0.14) 42%, rgba(15, 23, 42, 0.0) 75%)',
        }}
        aria-hidden="true"
      />

      {/* Header Branding */}
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center relative z-10 animate-screen-enter">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-gradient-to-br from-[#0B5FFF] to-[#38BDF8] flex items-center justify-center text-white shadow-xl shadow-sky-500/30 mb-3.5">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <div className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full bg-slate-900/65 backdrop-blur-md border border-sky-300/30 text-[11px] font-extrabold text-sky-300 mb-2 shadow-xs">
          <span className="w-2 h-2 rounded-full bg-[#14B8A6]" />
          <span>Bengaluru 3D Pluvial Flood &amp; Emergency Routing</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white drop-shadow-sm">
          Bengaluru Flood Command
        </h1>
        <p className="mt-1 text-xs sm:text-sm text-sky-100/90 font-medium">
          {mode === 'login'
            ? 'Sign in to Authority or Driver portal, or register a new account'
            : 'Register a new Driver / Customer or Authority account'}
        </p>
      </div>

      {/* Floating Dark Frosted-Glass Sign-In Card with Tilt-on-Hover */}
      <div
        className="mt-6 sm:mx-auto sm:w-full sm:max-w-md relative z-10 animate-screen-enter"
        style={{ perspective: '1200px' }}
      >
        <div
          onMouseMove={handleCardMouseMove}
          onMouseLeave={() => setTilt({ rx: 0, ry: 0 })}
          style={{
            background: 'rgba(15, 23, 42, 0.72)',
            backdropFilter: 'blur(20px) saturate(1.4)',
            WebkitBackdropFilter: 'blur(20px) saturate(1.4)',
            border: '1px solid rgba(148, 163, 184, 0.28)',
            borderRadius: '24px',
            boxShadow:
              '0 24px 60px rgba(2, 6, 23, 0.55), 0 4px 16px rgba(11, 95, 255, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.15)',
            transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
            transition: 'transform 180ms ease-out',
          }}
          className="py-7 px-6 sm:px-8 text-slate-100"
        >
          {/* Sign In / Register Mode Switcher */}
          <div className="grid grid-cols-2 gap-1 bg-slate-800/80 p-1 rounded-xl mb-5 text-xs font-bold border border-slate-700/80">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`py-2 rounded-lg transition-all cursor-pointer ${
                mode === 'login'
                  ? 'bg-gradient-to-r from-[#0B5FFF] to-[#38BDF8] text-white shadow-xs'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={`py-2 rounded-lg flex items-center justify-center space-x-1 transition-all cursor-pointer ${
                mode === 'register'
                  ? 'bg-gradient-to-r from-[#0B5FFF] to-[#38BDF8] text-white shadow-xs'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Register</span>
            </button>
          </div>

          {/* Role Selector Cards with Glow Ring */}
          <div className="grid grid-cols-2 gap-3 mb-5">
            <button
              type="button"
              onClick={() => selectPortal('admin')}
              className={`p-3 rounded-2xl border-2 text-left transition-all cursor-pointer ${
                selectedRole === 'admin'
                  ? 'border-[#38BDF8] bg-sky-950/75 ring-4 ring-[#38BDF8]/25 shadow-md'
                  : 'border-slate-700/80 bg-slate-800/55 hover:border-slate-500'
              }`}
            >
              <div className="flex items-center space-x-2 mb-1">
                <BarChart3
                  className={`w-4 h-4 ${
                    selectedRole === 'admin' ? 'text-[#38BDF8]' : 'text-slate-400'
                  }`}
                />
                <span className="text-xs font-extrabold text-white">Authority</span>
              </div>
              <p className="text-[11px] text-slate-300 leading-snug">
                Live 3D Risk Map, Drainage &amp; Routing
              </p>
            </button>

            <button
              type="button"
              onClick={() => selectPortal('driver')}
              className={`p-3 rounded-2xl border-2 text-left transition-all cursor-pointer ${
                selectedRole === 'driver'
                  ? 'border-[#14B8A6] bg-teal-950/70 ring-4 ring-[#14B8A6]/25 shadow-md'
                  : 'border-slate-700/80 bg-slate-800/55 hover:border-slate-500'
              }`}
            >
              <div className="flex items-center space-x-2 mb-1">
                <Navigation
                  className={`w-4 h-4 ${
                    selectedRole === 'driver' ? 'text-[#14B8A6]' : 'text-slate-400'
                  }`}
                />
                <span className="text-xs font-extrabold text-white">Driver / Customer</span>
              </div>
              <p className="text-[11px] text-slate-300 leading-snug">
                Live Optimal Emergency Navigation
              </p>
            </button>
          </div>

          <form className="space-y-4" onSubmit={handleSubmit}>
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-bold text-slate-200 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-700 rounded-xl bg-slate-900/80 text-sm text-white placeholder-slate-400 focus:border-[#38BDF8] focus:outline-none"
                  placeholder="Enter your full name"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-200 mb-1">Username</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <User className="h-4 w-4 text-slate-400" />
                </div>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="block w-full pl-9 pr-3 py-2.5 border border-slate-700 rounded-xl bg-slate-900/80 text-sm text-white placeholder-slate-400 focus:border-[#38BDF8] focus:outline-none"
                  placeholder={
                    mode === 'register'
                      ? 'Choose a username (min 3 chars)'
                      : 'Enter username'
                  }
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-200 mb-1">Password</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <Lock className="h-4 w-4 text-slate-400" />
                </div>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="block w-full pl-9 pr-3 py-2.5 border border-slate-700 rounded-xl bg-slate-900/80 text-sm text-white placeholder-slate-400 focus:border-[#38BDF8] focus:outline-none"
                  placeholder={
                    mode === 'register'
                      ? 'Choose a password (min 4 chars)'
                      : 'Enter password'
                  }
                />
              </div>
            </div>

            {error && (
              <div className="bg-red-950/80 border border-red-500/40 text-red-200 px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center">
                <Info className="w-4 h-4 mr-2 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full flex justify-center items-center py-3 px-4 rounded-xl shadow-lg shadow-sky-500/25 text-sm font-extrabold text-white transition-all cursor-pointer disabled:opacity-60 bg-gradient-to-r from-[#0B5FFF] to-[#38BDF8] hover:brightness-110"
            >
              <span>
                {loading
                  ? mode === 'login'
                    ? 'Authenticating...'
                    : 'Creating Account...'
                  : mode === 'login'
                  ? `Enter ${selectedRole === 'admin' ? 'Authority' : 'Driver'} Portal`
                  : `Register as ${selectedRole === 'admin' ? 'Authority' : 'Driver'}`}
              </span>
              <ArrowRight className="ml-2 w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
