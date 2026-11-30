import React from 'react';
import ReactDOM from 'react-dom/client';
import { initThemeMode } from 'flowbite-react';
import './index.css';
import App from './App';

initThemeMode();

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
