import React, { useEffect, useRef, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Drawer, DrawerHeader, DrawerItems } from 'flowbite-react';
import Sidebar from './Sidebar';
import Topbar from './Topbar';

const drawerTheme = {
  root: { backdrop: 'fixed inset-0 z-40 bg-gray-900/50 md:hidden' },
};

export default function Layout() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuButtonRef = useRef(null);
  const drawerRef = useRef(null);
  const workspaceRef = useRef(null);

  useEffect(() => {
    if (!mobileOpen) return;
    const workspace = workspaceRef.current;
    const menuButton = menuButtonRef.current;
    const desktop = window.matchMedia('(min-width: 768px)');
    const closeOnDesktop = ({ matches }) => {
      if (matches) setMobileOpen(false);
    };

    workspace.inert = true;
    drawerRef.current?.focus();
    desktop.addEventListener('change', closeOnDesktop);
    return () => {
      workspace.inert = false;
      desktop.removeEventListener('change', closeOnDesktop);
      if (!desktop.matches) menuButton?.focus();
    };
  }, [mobileOpen]);

  return (
    <>
      <div ref={workspaceRef} className="flex h-screen h-dvh flex-col overflow-hidden bg-gray-50">
        <Topbar
          mobileOpen={mobileOpen}
          menuButtonRef={menuButtonRef}
          onMobileMenuToggle={() => setMobileOpen(true)}
        />

        <div className="flex min-h-0 flex-1">
          <div className="hidden shrink-0 md:block">
            <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((value) => !value)} />
          </div>

          <main className="min-w-0 flex-1 overflow-y-auto">
            <div className="mx-auto max-w-screen-2xl p-4 md:p-6">
              <Outlet />
            </div>
          </main>
        </div>
      </div>

      {mobileOpen && (
        <Drawer ref={drawerRef} open onClose={() => setMobileOpen(false)} theme={drawerTheme}
          aria-label="Navigation" aria-describedby={undefined} className="z-50 h-dvh w-64 p-0 md:hidden">
          <DrawerHeader title="Navigation" titleIcon={() => null} className="border-b border-gray-200 p-4"
            theme={{ inner: { titleText: 'mb-0 text-sm font-semibold text-gray-900' } }} />
          <DrawerItems>
            <Sidebar onNavigate={() => setMobileOpen(false)} />
          </DrawerItems>
        </Drawer>
      )}
    </>
  );
}
