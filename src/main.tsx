import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { initializeLocalData } from './lib/data';
import './index.css';

const rootElement = document.getElementById('root')!;

void initializeLocalData().then(() => {
  createRoot(rootElement).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}).catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Unable to connect to the local data server.';
  createRoot(rootElement).render(
    <main className="mx-auto mt-[12vh] max-w-xl p-6 font-sans text-slate-900">
      <h1 className="text-2xl font-semibold">Local data server unavailable</h1>
      <p className="mt-3 leading-relaxed">{message}</p>
      <p className="mt-3 leading-relaxed text-slate-600">For Netlify, deploy from the connected repository and make sure site access protection allows driver and client devices to reach the data API.</p>
    </main>,
  );
});
