import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Dropdown, DropdownDivider, DropdownHeader, DropdownItem, Navbar } from 'flowbite-react';
import { ChevronsUpDown, LogOut, Menu, Moon, Palette, Search, Sun, UserX } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useTheme } from '../../context/ThemeContext';
import Brand from './Brand';

const navbarTheme = {
  root: {
    inner: { base: 'flex h-16 flex-nowrap items-center justify-between gap-3' },
  },
};

export default function Topbar({ onMobileMenuToggle, mobileOpen, menuButtonRef }) {
  const { user, logout, logoutAll } = useAuth();
  const { toggleMode, themes, colorTheme, setColorTheme } = useTheme();
  const { pathname } = useLocation();
  const name = user?.name || user?.username || user?.email || 'Account';
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();

  return (
    <header className="z-30 shrink-0">
      <Navbar fluid aria-label="Workspace toolbar" theme={navbarTheme}
        className="border-b border-gray-700 bg-gray-900 px-4 py-0 sm:px-5 sm:py-0">
        <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-5">
          <button
            ref={menuButtonRef}
            type="button"
            onClick={onMobileMenuToggle}
            aria-label="Open navigation"
            aria-expanded={mobileOpen}
            className="rounded-lg p-2 text-gray-300 hover:bg-gray-800 md:hidden"
          >
            <Menu size={20} aria-hidden="true" />
          </button>
          <Brand compactOnNarrowScreens dark />
          {pathname !== '/search' && (
            <Link
              to="/search"
              className="hidden min-w-0 max-w-72 flex-1 items-center gap-2.5 rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-sm text-gray-300 hover:border-gray-600 hover:bg-gray-700 md:flex"
            >
              <Search size={16} aria-hidden="true" />
              Search videos
            </Link>
          )}
        </div>

        <Dropdown
          placement="bottom-end"
          renderTrigger={() => (
            <button
              type="button"
              aria-label="Choose color theme"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-gray-300 hover:bg-gray-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400"
            >
              <Palette size={19} aria-hidden="true" />
              <span className="sr-only">Choose color theme</span>
            </button>
          )}
        >
          <DropdownHeader>
            <span className="block text-sm font-medium">Color theme</span>
          </DropdownHeader>
          {themes.map((theme) => (
            <DropdownItem
              key={theme.id}
              onClick={() => setColorTheme(theme.id)}
              className={colorTheme === theme.id ? 'bg-blue-50 text-blue-800' : ''}
            >
              <span
                className="mr-2 inline-block h-3 w-3 rounded-full border border-gray-200"
                style={{ backgroundColor: theme.swatch }}
                aria-hidden="true"
              />
              {theme.name}
              {colorTheme === theme.id && <span className="ml-2 text-blue-600">✓</span>}
            </DropdownItem>
          ))}
        </Dropdown>

        <button
          type="button"
          onClick={toggleMode}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-gray-300 hover:bg-gray-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400"
        >
          <Moon size={19} aria-hidden="true" className="dark:hidden" />
          <Sun size={19} aria-hidden="true" className="hidden dark:block" />
          <span className="sr-only dark:hidden">Switch to dark mode</span>
          <span className="sr-only hidden dark:block">Switch to light mode</span>
        </button>

        <Dropdown
          placement="bottom-end"
          renderTrigger={() => (
            <button type="button" aria-label="Account menu"
              className="flex shrink-0 items-center gap-2 rounded-lg p-1.5 text-gray-200 hover:bg-gray-800">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-blue-600 text-xs font-semibold text-white">
                {initials || 'A'}
              </span>
              <span className="hidden max-w-32 truncate text-sm font-medium sm:block">{name}</span>
              <ChevronsUpDown size={14} className="hidden text-gray-400 sm:block" aria-hidden="true" />
            </button>
          )}
        >
          <DropdownHeader>
            <span className="block max-w-64 truncate text-sm font-medium">{name}</span>
            {user?.email && user.email !== name && (
              <span className="block max-w-64 truncate text-sm text-gray-500">{user.email}</span>
            )}
          </DropdownHeader>
          <DropdownDivider />
          <DropdownItem icon={LogOut} onClick={logout}>Sign out</DropdownItem>
          <DropdownItem icon={UserX} onClick={logoutAll}>Sign out everywhere</DropdownItem>
        </Dropdown>
      </Navbar>
    </header>
  );
}
