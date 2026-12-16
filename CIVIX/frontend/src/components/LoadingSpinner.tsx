import React from 'react';

interface LoadingSpinnerProps {
  message?: string;
}

export const LoadingSpinner: React.FC<LoadingSpinnerProps> = ({
  message = 'Loading Bengaluru 3D Flood Command...',
}) => {
  return (
    <div className="space-y-4 animate-screen-enter p-2" role="status" aria-live="polite">
      <div className="glass-panel rounded-3xl p-5 flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-2xl bg-sky-100 border border-sky-200 flex items-center justify-center">
            <div className="w-5 h-5 rounded-full border-2 border-[#0B5FFF] border-t-transparent animate-spin" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900">{message}</p>
            <p className="text-xs text-slate-500">
              Preparing 146,424 street segments &amp; 2,111 emergency centers...
            </p>
          </div>
        </div>
        <div className="hidden sm:flex space-x-2">
          <div className="h-8 w-24 rounded-xl bg-sky-100/80 animate-pulse" />
          <div className="h-8 w-24 rounded-xl bg-sky-100/80 animate-pulse" />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="glass-panel rounded-2xl p-5 space-y-3">
            <div className="h-3 w-28 bg-sky-100 rounded-full animate-pulse" />
            <div className="h-7 w-20 bg-slate-200/80 rounded-lg animate-pulse" />
            <div className="h-2.5 w-36 bg-slate-100 rounded-full animate-pulse" />
          </div>
        ))}
      </div>

      <div className="glass-panel rounded-3xl h-[420px] p-6 flex flex-col justify-between">
        <div className="flex justify-between">
          <div className="h-10 w-64 bg-sky-100/80 rounded-2xl animate-pulse" />
          <div className="h-10 w-40 bg-sky-100/80 rounded-2xl animate-pulse" />
        </div>
        <div className="h-3 w-48 bg-slate-200/70 rounded-full animate-pulse mx-auto" />
      </div>
    </div>
  );
};
