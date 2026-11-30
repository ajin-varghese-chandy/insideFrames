module.exports = {
  darkMode: 'class',
  content: [
    "./src/**/*.{js,jsx,ts,tsx}",
    "./public/index.html",
    "./node_modules/flowbite/**/*.js",
    "./node_modules/flowbite-react/**/*.js",
  ],
  theme: {
    extend: {
      colors: {
        // Monochrome theme anchored on the user's primary color (#1e1e1e).
        // Redefining `blue` keeps all existing blue-* utilities consistent
        // without touching hundreds of class names across the codebase.
        blue: {
          50:  '#f5f5f5',
          100: '#e8e8e8',
          200: '#d4d4d4',
          300: '#b3b3b3',
          400: '#8a8a8a',
          500: '#5a5a5a',
          600: '#1e1e1e',
          700: '#1a1a1a',
          800: '#141414',
          900: '#0f0f0f',
          950: '#0a0a0a',
        },
        primary: {
          50:  '#f5f5f5',
          100: '#e8e8e8',
          200: '#d4d4d4',
          300: '#b3b3b3',
          400: '#8a8a8a',
          500: '#5a5a5a',
          600: '#1e1e1e',
          700: '#1a1a1a',
          800: '#141414',
          900: '#0f0f0f',
          950: '#0a0a0a',
          DEFAULT: '#1e1e1e',
        },
        // Matching secondary: a softer mid-gray companion to the primary.
        secondary: {
          50:  '#f7f7f7',
          100: '#eeeeee',
          200: '#dddddd',
          300: '#c2c2c2',
          400: '#9a9a9a',
          500: '#6b6b6b',
          600: '#4a4a4a',
          700: '#3a3a3a',
          800: '#2a2a2a',
          900: '#1f1f1f',
          950: '#141414',
          DEFAULT: '#4a4a4a',
        },
      },
      animation: {
        'spin-slow': 'spin 2s linear infinite',
        'pulse-fast': 'pulse 1s cubic-bezier(0.4, 0, 0.6, 1) infinite',
      },
    },
  },
  plugins: [
    require('flowbite/plugin'),
  ],
};