import React from 'react';

const variants = {
  gray:    'bg-gray-100 text-gray-600',
  yellow:  'bg-yellow-100 text-yellow-700',
  blue:    'bg-blue-100 text-blue-700',
  green:   'bg-green-100 text-green-700',
  red:     'bg-red-100 text-red-700',
  indigo:  'bg-indigo-100 text-indigo-700',
  purple:  'bg-purple-100 text-purple-700',
  orange:  'bg-orange-100 text-orange-700',
};

const sizes = {
  sm: 'px-2 py-0.5 text-xs',
  md: 'px-2.5 py-1 text-xs',
  lg: 'px-3 py-1 text-sm',
};

export default function Badge({
  children,
  variant = 'gray',
  size = 'md',
  dot = false,
  pulse = false,
  className = '',
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-medium rounded-full ${variants[variant]} ${sizes[size]} ${className}`}
    >
      {dot && (
        <span
          className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${
            variant === 'gray' ? 'bg-gray-400' :
            variant === 'yellow' ? 'bg-yellow-500' :
            variant === 'blue' ? `bg-blue-500 ${pulse ? 'animate-pulse' : ''}` :
            variant === 'green' ? 'bg-green-500' :
            variant === 'red' ? 'bg-red-500' :
            'bg-current'
          }`}
        />
      )}
      {children}
    </span>
  );
}

/**
 * Convenience component that maps a processingStatus string to the correct badge.
 */
export function StatusBadge({ status, size = 'md' }) {
  const config = {
    pending:    { variant: 'gray',   label: 'Pending',    dot: true,  pulse: false },
    queued:     { variant: 'yellow', label: 'Queued',     dot: true,  pulse: false },
    processing: { variant: 'blue',   label: 'Processing', dot: true,  pulse: true  },
    completed:  { variant: 'green',  label: 'Completed',  dot: true,  pulse: false },
    failed:     { variant: 'red',    label: 'Failed',     dot: true,  pulse: false },
    cancelled:  { variant: 'gray',   label: 'Cancelled',  dot: false, pulse: false },
  };

  const c = config[status] ?? { variant: 'gray', label: status ?? 'Unknown', dot: false };

  return (
    <Badge variant={c.variant} size={size} dot={c.dot} pulse={c.pulse}>
      {c.label}
    </Badge>
  );
}
