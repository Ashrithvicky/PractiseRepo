import React from 'react';
import ReactDOM from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { App } from './App';
import { BrandLogo } from './components/BrandLogo';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './components/Toast';
import { getMobileConfigError } from './services/mobileConfig';
import './index.css';

const mobileConfigError = getMobileConfigError(import.meta.env.VITE_API_URL, Capacitor.isNativePlatform());

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    {mobileConfigError ? (
      <main role="alert" className="min-h-screen flex flex-col items-center justify-center bg-slate-950 px-6 text-center text-white">
        <BrandLogo className="flex flex-col items-center gap-3" iconClassName="w-20 h-20 object-contain" textClassName="text-2xl font-extrabold text-white" />
        <h1 className="mt-8 text-lg font-bold">App setup is incomplete</h1>
        <p className="mt-2 max-w-xs text-sm leading-relaxed text-slate-300">{mobileConfigError} Please contact your app administrator.</p>
      </main>
    ) : (
      <ToastProvider>
        <AuthProvider>
          <App />
        </AuthProvider>
      </ToastProvider>
    )}
  </React.StrictMode>
);
