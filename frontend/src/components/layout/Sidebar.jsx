import React from 'react';
import { NavLink, matchPath, useLocation } from 'react-router-dom';
import { Sidebar as FlowbiteSidebar, SidebarItem, SidebarItemGroup, SidebarItems } from 'flowbite-react';
import { Bot, Briefcase, ChevronLeft, ChevronRight, Film, LayoutDashboard, ScanFace, Search, Siren } from 'lucide-react';

const navGroups = [
  [
    { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
    { to: '/search', icon: Search, label: 'Search' },
    { to: '/ai-search', icon: Bot, label: 'AI Search' },
    { to: '/faces', icon: ScanFace, label: 'Faces' },
    { to: '/incidents', icon: Siren, label: 'Review queue' },
  ],
  [
    { to: '/clips', icon: Film, label: 'Saved Clips' },
    { to: '/jobs', icon: Briefcase, label: 'Processing Jobs' },
  ],
];

const sidebarTheme = {
  root: { inner: 'flex h-full flex-col overflow-y-auto bg-white px-3 py-4' },
  item: {
    base: 'flex w-full items-center justify-center rounded-lg px-2.5 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-100',
    active: 'bg-blue-50 text-blue-800 hover:bg-blue-100',
    icon: { base: 'h-5 w-5 shrink-0 text-gray-500', active: 'text-blue-700' },
  },
  itemGroup: { base: 'mt-4 space-y-1 border-t border-gray-200 pt-4 first:mt-0 first:border-t-0 first:pt-0' },
};

export default function Sidebar({ collapsed = false, onToggle, onNavigate }) {
  const { pathname } = useLocation();

  return (
    <FlowbiteSidebar aria-label="Main navigation" collapsed={collapsed} theme={sidebarTheme}
      className="shrink-0 border-r border-gray-200">
      <SidebarItems className="flex-1">
        {navGroups.map((group) => (
          <SidebarItemGroup key={group[0].to}>
            {group.map(({ to, icon, label }) => (
              <SidebarItem
                key={to}
                as={NavLink}
                end={to === '/dashboard'}
                to={to}
                icon={icon}
                active={Boolean(matchPath(to, pathname) || (to === '/dashboard' && matchPath('/dashboard/videos/:id', pathname)))}
                onClick={onNavigate}
              >
                {label}
              </SidebarItem>
            ))}
          </SidebarItemGroup>
        ))}
      </SidebarItems>
      {onToggle && (
        <SidebarItems className="mt-4 border-t border-gray-200 pt-3">
          <SidebarItemGroup>
            <SidebarItem as="button" type="button" onClick={onToggle} aria-expanded={!collapsed}
              icon={collapsed ? ChevronRight : ChevronLeft}>
              {collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            </SidebarItem>
          </SidebarItemGroup>
        </SidebarItems>
      )}
    </FlowbiteSidebar>
  );
}
