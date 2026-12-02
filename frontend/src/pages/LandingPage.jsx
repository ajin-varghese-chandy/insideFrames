import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  ScanLine,
  Search,
  Sparkles,
  Video,
  ShieldAlert,
  BarChart3,
  ArrowRight,
  Play,
  Clock,
  Film,
  Users,
  Zap,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import Button from '../components/common/Button';

const FEATURES = [
  {
    icon: Search,
    title: 'Search by sentence',
    description: '"Person in a red jacket near the entrance" finds the exact moment, not just the file.',
  },
  {
    icon: ScanLine,
    title: 'Every frame indexed',
    description: 'AI detects faces, objects and motion across your whole library, automatically.',
  },
  {
    icon: Video,
    title: 'Clips, not hours',
    description: 'Save and export the moments that matter as short, shareable evidence clips.',
  },
  {
    icon: ShieldAlert,
    title: 'Incidents surfaced',
    description: 'Detections group into a review queue with confidence scores, so nothing slips by.',
  },
  {
    icon: BarChart3,
    title: 'Clear overview',
    description: 'Processing status, detection volume and coverage on one calm dashboard.',
  },
  {
    icon: Sparkles,
    title: 'Zero busywork',
    description: 'Upload and walk away. The pipeline does the watching while you do the deciding.',
  },
];

const STATS = [
  { icon: Clock, value: 'hrs → sec', label: 'From hours of footage to an answer in seconds' },
  { icon: Film, value: '100%', label: 'Frames scanned, faces, objects and motion indexed' },
  { icon: Users, value: '0', label: 'Manual scrubbing, endless timeline dragging' },
  { icon: Zap, value: '1', label: 'Plain-English search across your whole library' },
];

/* Scroll-reveal via IntersectionObserver. */
function useReveal() {
  useEffect(() => {
    const nodes = document.querySelectorAll('.reveal');
    if (!('IntersectionObserver' in window)) {
      nodes.forEach((n) => n.classList.add('is-visible'));
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.15 },
    );
    nodes.forEach((n) => observer.observe(n));
    return () => observer.disconnect();
  }, []);
}

/* Decorative animated vector illustration: a video frame being scanned by AI. */
function HeroVisual() {
  return (
    <svg
      viewBox="0 0 560 380"
      className="h-auto w-full drop-shadow-xl"
      role="img"
      aria-label="Illustration of a video frame being scanned and indexed by AI"
    >
      <defs>
        <linearGradient id="if-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#eff6ff" />
          <stop offset="100%" stopColor="#e0e7ff" />
        </linearGradient>
        <linearGradient id="if-scan" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#3b82f6" stopOpacity="0" />
          <stop offset="50%" stopColor="#3b82f6" stopOpacity="1" />
          <stop offset="100%" stopColor="#3b82f6" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="if-accent" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#2563eb" />
          <stop offset="100%" stopColor="#7c3aed" />
        </linearGradient>
        <radialGradient id="if-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#60a5fa" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#60a5fa" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* soft glow */}
      <circle cx="280" cy="180" r="170" fill="url(#if-glow)" />

      {/* film strip */}
      <g className="animate-floaty-slow">
        <rect x="70" y="70" width="420" height="240" rx="16" fill="url(#if-bg)" stroke="#c7d2fe" strokeWidth="2" />
        {Array.from({ length: 12 }).map((_, i) => (
          <rect key={`top-${i}`} x={94 + i * 34} y="84" width="14" height="10" rx="2" fill="#c7d2fe" />
        ))}
        {Array.from({ length: 12 }).map((_, i) => (
          <rect key={`bottom-${i}`} x={94 + i * 34} y="286" width="14" height="10" rx="2" fill="#c7d2fe" />
        ))}
      </g>

      {/* scene inside the frame */}
      <g>
        <rect x="110" y="115" width="340" height="150" rx="10" fill="#ffffff" />
        <path d="M110 235 L170 190 L210 225 L260 170 L320 230 L370 200 L450 235" fill="none" stroke="#cbd5e1" strokeWidth="2" />
        <line x1="110" y1="240" x2="450" y2="240" stroke="#e2e8f0" strokeWidth="3" />
        <rect x="415" y="170" width="26" height="70" rx="3" fill="#e0e7ff" stroke="#a5b4fc" strokeWidth="1.5" />
      </g>

      {/* person vector */}
      <g className="animate-floaty">
        <circle cx="240" cy="185" r="13" fill="none" stroke="url(#if-accent)" strokeWidth="3" />
        <path d="M225 205 q15 -6 30 0 l6 38 h-42 z" fill="none" stroke="url(#if-accent)" strokeWidth="3" strokeLinejoin="round" />
      </g>

      {/* bounding box with label */}
      <g className="animate-blink-box">
        <rect x="212" y="160" width="66" height="96" rx="6" fill="none" stroke="#2563eb" strokeWidth="2.5" strokeDasharray="8 5" />
        <rect x="212" y="146" width="72" height="15" rx="4" fill="#2563eb" />
        <text x="248" y="157" textAnchor="middle" fontSize="9" fill="#fff" fontFamily="Inter, sans-serif" fontWeight="600">person 0.94</text>
      </g>

      {/* object bounding box */}
      <g className="animate-blink-box" style={{ animationDelay: '0.7s' }}>
        <rect x="330" y="212" width="42" height="30" rx="4" fill="none" stroke="#7c3aed" strokeWidth="2" strokeDasharray="6 4" />
        <rect x="330" y="199" width="56" height="13" rx="4" fill="#7c3aed" />
        <text x="358" y="208.5" textAnchor="middle" fontSize="8" fill="#fff" fontFamily="Inter, sans-serif" fontWeight="600">bag 0.88</text>
      </g>

      {/* scanning line */}
      <g className="animate-scanline">
        <rect x="110" y="120" width="340" height="3" rx="1.5" fill="url(#if-scan)" />
      </g>

      {/* orbit ring */}
      <circle cx="280" cy="180" r="150" fill="none" stroke="#bfdbfe" strokeWidth="1.5" strokeDasharray="4 8" />

      {/* magnifier: search the frame */}
      <g className="animate-floaty" style={{ animationDelay: '1s' }}>
        <circle cx="452" cy="132" r="26" fill="#fff" stroke="url(#if-accent)" strokeWidth="4" />
        <line x1="471" y1="151" x2="492" y2="172" stroke="url(#if-accent)" strokeWidth="5" strokeLinecap="round" />
        <path d="M440 132 q6 -10 16 -8" fill="none" stroke="#93c5fd" strokeWidth="3" strokeLinecap="round" />
      </g>

      {/* clip badge */}
      <g className="animate-floaty-slow" style={{ animationDelay: '0.5s' }}>
        <rect x="92" y="250" width="26" height="26" rx="7" fill="#2563eb" />
        <path d="M99 258 l10 5 l-10 5 z" fill="#fff" />
      </g>
    </svg>
  );
}

/* Section divider wave. */
function WaveDivider({ flip = false, className = '' }) {
  return (
    <svg
      viewBox="0 0 1440 70"
      preserveAspectRatio="none"
      className={`block h-[42px] w-full sm:h-[70px] ${flip ? 'rotate-180' : ''} ${className}`}
      aria-hidden="true"
    >
      <path
        d="M0,32 C240,72 480,0 720,28 C960,56 1200,64 1440,32 L1440,70 L0,70 Z"
        fill="currentColor"
      />
    </svg>
  );
}

function Nav() {
  const { isAuthenticated } = useAuth();

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-gray-900/90 shadow-lg backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-5">
        <Link to="/" className="group inline-flex items-center gap-2.5" aria-label="insideFrames home">
          <span className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white shadow-md shadow-blue-600/30 transition-transform group-hover:scale-105">
            <ScanLine size={20} aria-hidden="true" />
            <span className="absolute inset-0 rounded-xl border border-blue-400/50 animate-ping-ring" aria-hidden="true" />
          </span>
          <span className="text-lg font-semibold tracking-tight text-white">insideFrames</span>
        </Link>
        <div className="flex items-center gap-4">
          {isAuthenticated ? (
            <Link to="/dashboard">
              <Button size="sm" icon={Play}>Dashboard</Button>
            </Link>
          ) : (
            <>
              <Link
                to="/login"
                className="hidden text-sm font-medium text-gray-300 transition-colors hover:text-white sm:block"
              >
                Sign in
              </Link>
              <Link to="/register" className="transition-transform hover:scale-105">
                <Button size="sm">Get started</Button>
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

function Hero() {
  const { isAuthenticated } = useAuth();

  return (
    <section className="relative overflow-hidden px-5 pb-16 pt-16 sm:pt-24">
      {/* animated background */}
      <div aria-hidden="true" className="hero-grid pointer-events-none absolute inset-0" />
      <div
        aria-hidden="true"
        className="animate-drift pointer-events-none absolute -top-32 left-1/2 h-96 w-[42rem] -translate-x-1/2 rounded-full bg-blue-200/50 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="animate-drift pointer-events-none absolute -right-24 top-40 h-64 w-64 rounded-full bg-violet-200/40 blur-3xl"
        style={{ animationDelay: '4s' }}
      />
      <div
        aria-hidden="true"
        className="animate-drift pointer-events-none absolute -left-24 top-72 h-56 w-56 rounded-full bg-cyan-200/40 blur-3xl"
        style={{ animationDelay: '8s' }}
      />

      <div className="relative mx-auto grid max-w-5xl items-center gap-12 lg:grid-cols-2">
        <div className="animate-rise-in text-center lg:text-left">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-100 bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700 shadow-sm">
            <Sparkles size={13} aria-hidden="true" />
            AI video intelligence
          </span>
          <h1 className="mt-6 text-4xl font-semibold tracking-tight text-gray-900 sm:text-6xl">
            Find any moment,
            <br className="hidden sm:block" /> in{' '}
            <span className="gradient-text">any video.</span>
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-lg leading-relaxed text-gray-500 lg:mx-0">
            Upload footage, let AI index every frame, then search it in plain English.
            Hours of video, answers in seconds.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row lg:justify-start">
            {isAuthenticated ? (
              <Link to="/dashboard" className="transition-transform hover:scale-105">
                <Button size="lg" icon={Play}>Go to dashboard</Button>
              </Link>
            ) : (
              <>
                <Link to="/register" className="transition-transform hover:scale-105">
                  <Button size="lg" icon={ArrowRight} iconPosition="right">Start free</Button>
                </Link>
                <Link to="/login">
                  <Button variant="secondary" size="lg">Sign in</Button>
                </Link>
              </>
            )}
          </div>
          <p className="mt-4 text-xs text-gray-400">No credit card required</p>
        </div>

        <div className="animate-rise-in" style={{ animationDelay: '0.25s' }}>
          <HeroVisual />
        </div>
      </div>
    </section>
  );
}

function Features() {
  return (
    <section className="bg-white px-5 pb-24 pt-14">
      <div className="mx-auto max-w-5xl">
        <div className="reveal mx-auto max-w-xl text-center">
          <h2 className="text-2xl font-semibold tracking-tight text-gray-900 sm:text-3xl">
            Simple on the surface. Deep underneath.
          </h2>
          <p className="mt-3 text-gray-500">
            One pipeline from upload to evidence — here's what it does for you.
          </p>
        </div>
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, description }, i) => (
            <div
              key={title}
              className={`reveal reveal-delay-${(i % 3) + 1} group relative overflow-hidden rounded-2xl border border-gray-200/80 bg-white p-6 transition-all duration-300 hover:-translate-y-1 hover:border-blue-300 hover:shadow-lg hover:shadow-blue-100`}
            >
              <div
                aria-hidden="true"
                className="absolute -right-10 -top-10 h-24 w-24 rounded-full bg-blue-50 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
              />
              <span className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 transition-all duration-300 group-hover:scale-110 group-hover:bg-blue-600 group-hover:text-white">
                <Icon size={20} aria-hidden="true" />
              </span>
              <h3 className="relative mt-4 font-medium text-gray-900">{title}</h3>
              <p className="relative mt-1.5 text-sm leading-relaxed text-gray-500">{description}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function HowItWorks() {
  const steps = [
    { n: '01', title: 'Upload', text: 'Drop in footage from any camera or file. Nothing to configure.' },
    { n: '02', title: 'AI indexes', text: 'Faces, objects and motion are detected across every single frame.' },
    { n: '03', title: 'You search', text: 'Type what you\'re looking for in plain English. Jump straight to it.' },
  ];

  return (
    <section className="relative overflow-hidden bg-gray-900 px-5 py-24">
      <div
        aria-hidden="true"
        className="animate-drift pointer-events-none absolute -top-24 left-1/4 h-72 w-72 rounded-full bg-blue-600/20 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="animate-drift pointer-events-none absolute -bottom-24 right-1/4 h-72 w-72 rounded-full bg-violet-600/20 blur-3xl"
        style={{ animationDelay: '6s' }}
      />
      <div className="relative mx-auto max-w-5xl">
        <div className="reveal mx-auto max-w-xl text-center">
          <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
            From footage to answer, in three steps.
          </h2>
          <p className="mt-3 text-gray-400">
            The pipeline runs itself. You only ever touch the result.
          </p>
        </div>
        <div className="relative mt-14 grid gap-10 sm:grid-cols-3">
          <div
            aria-hidden="true"
            className="absolute left-0 right-0 top-7 hidden border-t-2 border-dashed border-blue-500/30 sm:block"
          />
          {steps.map((step, i) => (
            <div key={step.n} className={`reveal reveal-delay-${i + 1} relative text-center`}>
              <span className="relative mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-600 text-lg font-bold text-white shadow-lg shadow-blue-600/40">
                {step.n}
                <span className="absolute inset-0 rounded-2xl border border-blue-400/60 animate-ping-ring" aria-hidden="true" />
              </span>
              <h3 className="mt-5 text-lg font-semibold text-white">{step.title}</h3>
              <p className="mx-auto mt-2 max-w-xs text-sm leading-relaxed text-gray-400">{step.text}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Stats() {
  return (
    <section className="bg-gray-50 px-5 py-20">
      <div className="mx-auto grid max-w-5xl gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {STATS.map(({ icon: Icon, value, label }, i) => (
          <div
            key={label}
            className={`reveal reveal-delay-${(i % 4) + 1} flex flex-col items-center rounded-2xl border border-gray-200/70 bg-white p-6 text-center shadow-sm transition-transform hover:-translate-y-1`}
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <Icon size={18} aria-hidden="true" />
            </span>
            <span className="mt-4 text-2xl font-bold tracking-tight text-gray-900">{value}</span>
            <span className="mt-2 text-xs leading-relaxed text-gray-500">{label}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function Cta() {
  const { isAuthenticated } = useAuth();

  return (
    <section className="relative overflow-hidden px-5 py-24">
      <div className="reveal relative mx-auto max-w-5xl overflow-hidden rounded-3xl bg-gradient-to-br from-blue-600 via-indigo-600 to-violet-600 px-8 py-14 text-center shadow-2xl shadow-blue-600/20">
        <div
          aria-hidden="true"
          className="animate-drift pointer-events-none absolute -top-20 left-1/4 h-56 w-96 rounded-full bg-white/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="animate-drift pointer-events-none absolute -bottom-20 right-1/4 h-56 w-80 rounded-full bg-cyan-300/20 blur-3xl"
          style={{ animationDelay: '5s' }}
        />
        <h2 className="relative text-2xl font-semibold tracking-tight text-white sm:text-3xl">
          Your footage already has the answers.
        </h2>
        <p className="relative mx-auto mt-3 max-w-md text-blue-100">
          Create an account and let insideFrames go looking for them.
        </p>
        <div className="relative mt-7">
          <Link to={isAuthenticated ? '/dashboard' : '/register'} className="inline-block transition-transform hover:scale-105">
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3 text-sm font-semibold text-blue-700 shadow-md transition-colors hover:bg-blue-50"
            >
              {isAuthenticated ? 'Open dashboard' : 'Create free account'}
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          </Link>
        </div>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-gray-200/60 px-5 py-8">
      <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-3 text-sm text-gray-400 sm:flex-row">
        <span>© {new Date().getFullYear()} insideFrames</span>
        <nav className="flex items-center gap-5">
          <Link to="/login" className="transition-colors hover:text-gray-700">Sign in</Link>
          <Link to="/register" className="transition-colors hover:text-gray-700">Create account</Link>
        </nav>
      </div>
    </footer>
  );
}

export default function LandingPage() {
  useReveal();

  return (
    <div className="min-h-screen bg-gray-50">
      <Nav />
      <main>
        <Hero />
        {/* gray-50 -> white */}
        <WaveDivider className="text-white" />
        <Features />
        {/* white -> dark */}
        <WaveDivider className="text-gray-900" />
        <HowItWorks />
        {/* dark -> gray-50 */}
        <div className="bg-gray-50">
          <WaveDivider flip className="text-gray-900" />
        </div>
        <Stats />
        <Cta />
      </main>
      <Footer />
    </div>
  );
}
