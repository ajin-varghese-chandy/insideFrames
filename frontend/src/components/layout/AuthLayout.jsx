import React from 'react';
import { Link } from 'react-router-dom';
import { ScanLine } from 'lucide-react';

/**
 * Full-page auth shell that visually matches the landing page:
 * dark nav + animated dark hero backdrop + a floating glass card for the form.
 */
export default function AuthLayout({ title, subtitle, children }) {
  return (
    <div className="flex min-h-screen flex-col bg-gray-950">

      {/* ── Nav (mirrors landing Nav) ── */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-gray-900/90 shadow-lg backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center px-5">
          <Link to="/" className="group inline-flex items-center gap-2.5" aria-label="insideFrames home">
            <span className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white shadow-md shadow-blue-600/30 transition-transform group-hover:scale-105">
              <ScanLine size={20} aria-hidden="true" />
              <span className="absolute inset-0 rounded-xl border border-blue-400/50 animate-ping-ring" aria-hidden="true" />
            </span>
            <span className="text-lg font-semibold tracking-tight text-white">insideFrames</span>
          </Link>
        </div>
      </header>

      {/* ── Hero backdrop (same as landing) ── */}
      <main className="relative flex flex-1 items-center justify-center overflow-hidden px-4 py-14">

        {/* animated grid overlay */}
        <div aria-hidden="true" className="hero-grid pointer-events-none absolute inset-0" />

        {/* drifting glow blobs */}
        <div
          aria-hidden="true"
          className="animate-drift pointer-events-none absolute -top-32 left-1/2 h-96 w-[42rem] -translate-x-1/2 rounded-full bg-blue-200/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="animate-drift pointer-events-none absolute -right-24 top-40 h-64 w-64 rounded-full bg-violet-500/15 blur-3xl"
          style={{ animationDelay: '4s' }}
        />
        <div
          aria-hidden="true"
          className="animate-drift pointer-events-none absolute -left-24 bottom-20 h-56 w-56 rounded-full bg-cyan-400/10 blur-3xl"
          style={{ animationDelay: '8s' }}
        />

        {/* ── Glass card ── */}
        <div className="animate-rise-in relative z-10 w-full max-w-md">
          {/* title block above card */}
          <div className="mb-6 text-center">
            <h1 className="text-3xl font-bold tracking-tight text-white">{title}</h1>
            {subtitle && (
              <p className="mt-2 text-sm text-gray-400">{subtitle}</p>
            )}
          </div>

          <div className="rounded-2xl border border-white/10 bg-gray-900/80 p-8 shadow-2xl shadow-black/40 backdrop-blur-xl">
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}
