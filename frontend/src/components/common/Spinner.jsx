import React from 'react';

const sizes = {
  xs: 'w-3 h-3',
  sm: 'w-4 h-4',
  md: 'w-6 h-6',
  lg: 'w-8 h-8',
  xl: 'w-12 h-12',
};

const colors = {
  white:  'border-white/30 border-t-white',
  gray:   'border-gray-200 border-t-gray-500',
  indigo: 'border-indigo-200 border-t-indigo-600',
};

export default function Spinner({ size = 'md', color = 'indigo', className = '' }) {
  return (
    <span
      className={`${sizes[size]} ${colors[color]} border-2 rounded-full animate-spin inline-block flex-shrink-0 ${className}`}
      role="status"
      aria-label="Loading"
    />
  );
}

export function FullPageSpinner({ message = 'Loading…' }) {
  return (
    <div className="fixed inset-0 flex flex-col items-center justify-center bg-white/80 backdrop-blur-sm z-50">
      <Spinner size="xl" color="indigo" />
      {message && (
        <p className="mt-4 text-sm text-gray-500 font-medium">{message}</p>
      )}
    </div>
  );
}
