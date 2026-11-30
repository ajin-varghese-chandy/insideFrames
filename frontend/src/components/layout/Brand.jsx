import React from 'react';
import { Link } from 'react-router-dom';
import { ScanLine } from 'lucide-react';

export default function Brand({ compactOnNarrowScreens = false }) {
  return (
    <Link to="/" aria-label="insideFrames home" className="inline-flex shrink-0 items-center gap-2.5 rounded-lg">
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-700 text-white">
        <ScanLine size={20} aria-hidden="true" />
      </span>
      <span className={`text-xl font-bold tracking-tight text-gray-900 ${compactOnNarrowScreens ? 'max-[360px]:sr-only' : ''}`}>
        insideFrames
      </span>
    </Link>
  );
}
