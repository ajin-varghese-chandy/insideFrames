import React from 'react';
import { useLocation } from 'react-router-dom';
import { Menu, Bell } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';

const PAGE_TITLES = {
  '/':           'Dashboard',
  '/incidents':  'Incident Review',
  '/faces':      'Faces',
  '/search':     'Search',
  '/jobs':       'Processing Jobs',
  '/clips':      'Saved Clips',
};

function getPageTitle(pathname) {
  if (PAGE_TITLES[pathname]) return PAGE_TITLES[pathname];
  if (pathname.startsWith('/videos/')) return 'Video Detail';
  return 'VideoAI';
}

export default function Topbar({ onMobileMenuToggle }) {
  const { user } = useAuth();
  const location = useLocation();
  const title = getPageTitle(location.pathname);

  const initials = user
    ? (user.name ?? user.username ?? user.email ?? 'U')
        .split(' ')
        .slice(0, 2)
        .map((p) => p[0])
        .join('')
        .toUpperCase()
    : 'U';

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-gray-200 flex items-center px-4 md:px-6 h-14 gap-4">
      {/* Mobile hamburger */}
      <button
        onClick={onMobileMenuToggle}
        className="md:hidden p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 transition-colors"
        aria-label="Open menu"
      >
        <Menu size={20} />
      </button>

      {/* Page title */}
      <h1 className="text-base font-semibold text-gray-900 flex-1 truncate">{title}</h1>

      {/* Right actions */}
      <div className="flex items-center gap-2">
        <button
          className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors relative"
          aria-label="Notifications"
        >
          <Bell size={18} />
        </button>

        {/* Avatar */}
        <div className="w-8 h-8 rounded-full bg-indigo-600 flex items-center justify-center flex-shrink-0">
          <span className="text-xs font-semibold text-white">{initials}</span>
        </div>
      </div>
    </header>
  );
}
