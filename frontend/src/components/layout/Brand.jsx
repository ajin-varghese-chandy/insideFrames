import React from 'react';
import { Link } from 'react-router-dom';
import { ScanLine } from 'lucide-react';

export default function Brand({ compactOnNarrowScreens = false, dark = false }) {
  return (
    <Link to="/dashboard" aria-label="insideFrames dashboard" className="inline-flex shrink-0 items-center gap-2.5 rounded-lg">
      <span className="relative flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white">
        <ScanLine size={20} aria-hidden="true" />
        <span className="absolute inset-0 rounded-lg border border-blue-400/50 animate-ping-ring" aria-hidden="true" />
      </span>
      <span className={`text-xl font-bold tracking-tight ${dark ? 'text-white' : 'text-gray-900'} ${compactOnNarrowScreens ? 'max-[360px]:sr-only' : ''}`}>
        insideFrames
      </span>
    </Link>
  );
}
