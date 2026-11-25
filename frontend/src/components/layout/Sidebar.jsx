import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Search,
  Briefcase,
  Film,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Siren,
  UserX,
  ScanFace,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';

const navItems = [
  { to: '/',          icon: LayoutDashboard, label: 'Dashboard'       },
  { to: '/incidents', icon: Siren,           label: 'Incident Review' },
  { to: '/faces',     icon: ScanFace,        label: 'Faces'           },
  { to: '/search',    icon: Search,          label: 'Search'          },
  { to: '/jobs',      icon: Briefcase,       label: 'Jobs'            },
  { to: '/clips',     icon: Film,            label: 'Saved Clips'     },
];

export default function Sidebar({ collapsed, onToggle, mobileOpen, onMobileClose }) {
  const { user, logout, logoutAll } = useAuth();
  const location = useLocation();

  const sidebarContent = (
    <div
      className={`h-full flex flex-col bg-sidebar text-white transition-all duration-300 sidebar-scrollbar overflow-y-auto ${
        collapsed ? 'w-16' : 'w-64'
      }`}
    >
      {/* Logo */}
      <div className={`flex items-center gap-3 px-4 py-5 border-b border-sidebar-border flex-shrink-0 ${collapsed ? 'justify-center' : ''}`}>
        <div className="w-8 h-8 bg-indigo-600 rounded-lg flex items-center justify-center flex-shrink-0">
          <Cpu size={18} className="text-white" />
        </div>
        {!collapsed && (
          <div>
            <span className="font-bold text-white text-base tracking-tight">VideoAI</span>
            <p className="text-xs text-gray-400 leading-none mt-0.5">Analysis Platform</p>
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-2 py-4 space-y-1">
        {navItems.map(({ to, icon: Icon, label }) => {
          const isActive = to === '/'
            ? location.pathname === '/'
            : location.pathname.startsWith(to);

          return (
            <NavLink
              key={to}
              to={to}
              onClick={onMobileClose}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors group ${
                isActive
                  ? 'bg-indigo-600 text-white'
                  : 'text-gray-400 hover:bg-sidebar-hover hover:text-white'
              } ${collapsed ? 'justify-center' : ''}`}
              title={collapsed ? label : undefined}
            >
              <Icon size={20} className="flex-shrink-0" />
              {!collapsed && <span className="text-sm font-medium">{label}</span>}
            </NavLink>
          );
        })}
      </nav>

      {/* Bottom: user + logout */}
      <div className="px-2 py-4 border-t border-sidebar-border flex-shrink-0 space-y-1">
        {/* Collapse toggle — desktop only */}
        <button
          onClick={onToggle}
          className={`hidden md:flex items-center gap-3 w-full px-3 py-2.5 rounded-lg text-gray-400 hover:bg-sidebar-hover hover:text-white transition-colors ${
            collapsed ? 'justify-center' : ''
          }`}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          {!collapsed && <span className="text-sm font-medium">Collapse</span>}
        </button>

        {/* User info */}
        {!collapsed && user && (
          <div className="px-3 py-2">
            <p className="text-xs text-gray-400 truncate">Signed in as</p>
            <p className="text-sm text-white font-medium truncate">{user.email ?? user.username}</p>
          </div>
        )}

        {/* Logout */}
        <button
          onClick={logout}
          className={`flex items-center gap-3 w-full px-3 py-2.5 rounded-lg text-gray-400 hover:bg-red-900/40 hover:text-red-300 transition-colors ${
            collapsed ? 'justify-center' : ''
          }`}
          title="Sign out"
        >
          <LogOut size={18} className="flex-shrink-0" />
          {!collapsed && <span className="text-sm font-medium">Sign out</span>}
        </button>

        {/* Revoke every session */}
        <button
          onClick={logoutAll}
          className={`flex items-center gap-3 w-full px-3 py-2.5 rounded-lg text-gray-500 hover:bg-red-900/40 hover:text-red-300 transition-colors ${
            collapsed ? 'justify-center' : ''
          }`}
          title="Sign out everywhere"
        >
          <UserX size={18} className="flex-shrink-0" />
          {!collapsed && <span className="text-xs font-medium">Sign out everywhere</span>}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden md:flex h-screen sticky top-0 flex-shrink-0">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <>
          <div
            className="fixed inset-0 bg-black/50 z-40 md:hidden"
            onClick={onMobileClose}
          />
          <aside className="fixed inset-y-0 left-0 z-50 md:hidden flex">
            <div className="w-64 h-full flex flex-col bg-sidebar text-white overflow-y-auto sidebar-scrollbar">
              {/* Logo */}
              <div className="flex items-center gap-3 px-4 py-5 border-b border-sidebar-border flex-shrink-0">
                <div className="w-8 h-8 bg-indigo-600 rounded-lg flex items-center justify-center flex-shrink-0">
                  <Cpu size={18} className="text-white" />
                </div>
                <div>
                  <span className="font-bold text-white text-base tracking-tight">VideoAI</span>
                  <p className="text-xs text-gray-400 leading-none mt-0.5">Analysis Platform</p>
                </div>
              </div>

              <nav className="flex-1 px-2 py-4 space-y-1">
                {navItems.map(({ to, icon: Icon, label }) => {
                  const isActive = to === '/'
                    ? location.pathname === '/'
                    : location.pathname.startsWith(to);
                  return (
                    <NavLink
                      key={to}
                      to={to}
                      onClick={onMobileClose}
                      className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors ${
                        isActive
                          ? 'bg-indigo-600 text-white'
                          : 'text-gray-400 hover:bg-sidebar-hover hover:text-white'
                      }`}
                    >
                      <Icon size={20} />
                      <span className="text-sm font-medium">{label}</span>
                    </NavLink>
                  );
                })}
              </nav>

              <div className="px-2 py-4 border-t border-sidebar-border space-y-1">
                {user && (
                  <div className="px-3 py-2">
                    <p className="text-xs text-gray-400">Signed in as</p>
                    <p className="text-sm text-white font-medium truncate">{user.email ?? user.username}</p>
                  </div>
                )}
                <button
                  onClick={() => { logout(); onMobileClose(); }}
                  className="flex items-center gap-3 w-full px-3 py-2.5 rounded-lg text-gray-400 hover:bg-red-900/40 hover:text-red-300 transition-colors"
                >
                  <LogOut size={18} />
                  <span className="text-sm font-medium">Sign out</span>
                </button>
                <button
                  onClick={() => { logoutAll(); onMobileClose(); }}
                  className="flex items-center gap-3 w-full px-3 py-2.5 rounded-lg text-gray-500 hover:bg-red-900/40 hover:text-red-300 transition-colors"
                >
                  <UserX size={18} />
                  <span className="text-xs font-medium">Sign out everywhere</span>
                </button>
              </div>
            </div>
          </aside>
        </>
      )}
    </>
  );
}
