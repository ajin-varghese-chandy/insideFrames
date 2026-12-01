import React, { createContext, useContext, useEffect, useState } from 'react';

export const THEMES = [
  { id: 'ocean',   name: 'Ocean Blue',    swatch: '#2563eb' },
  { id: 'emerald', name: 'Emerald',       swatch: '#059669' },
  { id: 'violet',  name: 'Violet',        swatch: '#7c3aed' },
  { id: 'amber',   name: 'Amber',         swatch: '#d97706' },
  { id: 'rose',    name: 'Rose',          swatch: '#e11d48' },
  { id: 'slate',   name: 'Slate',         swatch: '#475569' },
];

const MODE_KEY = 'insideframes:color-mode';
const THEME_KEY = 'insideframes:color-theme';

const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  const [mode, setMode] = useState(() => {
    const stored = localStorage.getItem(MODE_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  const [colorTheme, setColorTheme] = useState(() => {
    const stored = localStorage.getItem(THEME_KEY);
    return THEMES.some((theme) => theme.id === stored) ? stored : 'ocean';
  });

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', mode === 'dark');
    root.setAttribute('data-theme', colorTheme);
    root.style.colorScheme = mode;
    localStorage.setItem(MODE_KEY, mode);
    localStorage.setItem(THEME_KEY, colorTheme);
  }, [mode, colorTheme]);

  const toggleMode = () => setMode((current) => (current === 'dark' ? 'light' : 'dark'));

  return (
    <ThemeContext.Provider
      value={{ mode, setMode, toggleMode, colorTheme, setColorTheme, themes: THEMES }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}