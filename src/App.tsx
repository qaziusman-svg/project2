import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { AuthProvider, useAuth } from '@/lib/auth';
import { Spinner } from '@/components/ui';

const AdminShell = lazy(() => import('@/screens/AdminShell').then((module) => ({ default: module.AdminShell })));
const AuthScreen = lazy(() => import('@/screens/AuthScreen').then((module) => ({ default: module.AuthScreen })));
const DriverShell = lazy(() => import('@/screens/DriverShell').then((module) => ({ default: module.DriverShell })));
const ClientTracking = lazy(() => import('@/screens/ClientTracking').then((module) => ({ default: module.ClientTracking })));
const DriverLocationShare = lazy(() => import('@/screens/DriverLocationShare').then((module) => ({ default: module.DriverLocationShare })));

const ADMIN_ROUTES = ['/admin/dashboard', '/admin/drivers', '/admin/trips', '/admin/tracking', '/admin/messages', '/admin/reports'];
const DRIVER_ROUTES = ['/driver/dashboard', '/driver/trips', '/driver/messages', '/driver/history'];

function LoadingScreen() {
  return <div className="flex min-h-screen items-center justify-center"><Spinner className="h-8 w-8" /></div>;
}

function AppContent() {
  const { session, profile, loading } = useAuth();
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  const trackingToken = path.match(/^\/track\/([^/]+)$/)?.[1] ?? null;
  const driverTripToken = path.match(/^\/driver\/share\/([^/]+)$/)?.[1] ?? null;
  const allowedRoutes = profile?.role === 'admin' ? ADMIN_ROUTES : DRIVER_ROUTES;
  const routeAllowed = profile && allowedRoutes.includes(path);

  useEffect(() => {
    if (loading || trackingToken || driverTripToken) return;
    if (!session) {
      if (path === '/' || path === '/login') return;
      window.location.replace('/login');
    } else if (session && profile && !routeAllowed) {
      window.location.replace(profile.role === 'admin' ? '/admin/dashboard' : '/driver/dashboard');
    }
  }, [loading, trackingToken, driverTripToken, session, profile, path, routeAllowed]);

  if (trackingToken) return <Suspense fallback={<LoadingScreen />}><ClientTracking token={trackingToken} /></Suspense>;
  if (driverTripToken) return <Suspense fallback={<LoadingScreen />}><DriverLocationShare token={driverTripToken} /></Suspense>;
  if (loading) return <LoadingScreen />;
  if (!session) return <Suspense fallback={<LoadingScreen />}><AuthScreen /></Suspense>;
  if (!profile) return <LoadingScreen />;
  if (!routeAllowed) return <LoadingScreen />;
  return (
    <Suspense fallback={<LoadingScreen />}>
      {profile.role === 'admin' ? <AdminShell /> : <DriverShell />}
    </Suspense>
  );
}

function App() {
  return (
    <AuthProvider>
      <SyncStatus>
        <AppContent />
      </SyncStatus>
    </AuthProvider>
  );
}

function SyncStatus({ children }: { children: ReactNode }) {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const handleStatus = (event: Event) => setError((event as CustomEvent<string | null>).detail);
    window.addEventListener('dispatch:sync-status', handleStatus);
    return () => window.removeEventListener('dispatch:sync-status', handleStatus);
  }, []);

  return (
    <>
      {children}
      {error && (
        <div role="alert" className="fixed bottom-4 left-4 right-4 z-[10000] mx-auto max-w-xl rounded-xl bg-rose-700 px-4 py-3 text-sm text-white shadow-lg">
          Local network sync failed: {error}. Changes may not be visible on other devices.
        </div>
      )}
    </>
  );
}

export default App;
