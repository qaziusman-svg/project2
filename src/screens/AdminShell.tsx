import { lazy, Suspense, type ReactNode } from 'react';
import { LayoutDashboard, Users, Route, MapPin, MessageSquare, BarChart3, LogOut } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { classNames } from '@/lib/helpers';

const AdminDashboard = lazy(() => import('@/screens/admin/AdminDashboard').then((module) => ({ default: module.AdminDashboard })));
const AdminDrivers = lazy(() => import('@/screens/admin/AdminDrivers').then((module) => ({ default: module.AdminDrivers })));
const AdminTrips = lazy(() => import('@/screens/admin/AdminTrips').then((module) => ({ default: module.AdminTrips })));
const AdminTracking = lazy(() => import('@/screens/admin/AdminTracking').then((module) => ({ default: module.AdminTracking })));
const AdminMessages = lazy(() => import('@/screens/admin/AdminMessages').then((module) => ({ default: module.AdminMessages })));
const AdminReports = lazy(() => import('@/screens/admin/AdminReports').then((module) => ({ default: module.AdminReports })));

type Tab = 'dashboard' | 'drivers' | 'trips' | 'tracking' | 'messages' | 'reports';

const NAV: { id: Tab; label: string; icon: ReactNode }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard size={18} /> },
  { id: 'drivers', label: 'Drivers', icon: <Users size={18} /> },
  { id: 'trips', label: 'Trips', icon: <Route size={18} /> },
  { id: 'tracking', label: 'Live Tracking', icon: <MapPin size={18} /> },
  { id: 'messages', label: 'Messages', icon: <MessageSquare size={18} /> },
  { id: 'reports', label: 'Reports', icon: <BarChart3 size={18} /> },
];

export function AdminShell() {
  const { profile, signOut } = useAuth();
  const tab = window.location.pathname.split('/')[2] as Tab;
  const navigate = (nextTab: Tab) => window.location.assign(`/admin/${nextTab}`);

  return (
    <div className="flex h-screen bg-slate-50">
      <aside className="hidden md:flex w-60 flex-col border-r border-slate-200 bg-white">
        <div className="flex items-center gap-2.5 px-5 py-5 border-b border-slate-100">
          <img src="/kingdomride.jpg" alt="Kingdomride" className="h-10 w-14 rounded-lg bg-white object-contain" />
          <div>
            <p className="text-sm font-bold text-slate-900">Kingdomride</p>
            <p className="text-[11px] text-slate-400">Admin Panel</p>
          </div>
        </div>
        <nav className="flex-1 space-y-1 p-3">
          {NAV.map((n) => (
            <a key={n.id} href={`/admin/${n.id}`} aria-current={tab === n.id ? 'page' : undefined}
              className={classNames('flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all',
                tab === n.id ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100')}>
              {n.icon}{n.label}
            </a>
          ))}
        </nav>
        <div className="border-t border-slate-100 p-3">
          <div className="mb-2 flex items-center gap-2.5 px-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-200 text-sm font-semibold text-slate-600">{profile?.name?.[0] ?? 'A'}</div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-slate-700">{profile?.name}</p>
              <p className="truncate text-[11px] text-slate-400">Administrator</p>
            </div>
          </div>
          <button onClick={signOut} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-slate-500 hover:bg-slate-100 hover:text-slate-700">
            <LogOut size={16} /> Sign out
          </button>
        </div>
      </aside>

      <div className="flex flex-1 flex-col overflow-hidden">
        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 md:hidden">
          <div className="flex items-center gap-2"><img src="/kingdomride.jpg" alt="Kingdomride" className="h-8 w-12 rounded-lg bg-white object-contain" /><span className="font-semibold">Kingdomride</span></div>
          <button onClick={signOut} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><LogOut size={18} /></button>
        </header>
        <div className="md:hidden flex gap-1 overflow-x-auto border-b border-slate-200 bg-white px-2 py-2">
          {NAV.map((n) => (
            <a key={n.id} href={`/admin/${n.id}`} aria-current={tab === n.id ? 'page' : undefined}
              className={classNames('flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium',
                tab === n.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100')}>
              {n.icon}{n.label}
            </a>
          ))}
        </div>
        <main className="flex-1 overflow-y-auto p-4 md:p-6">
          <Suspense fallback={<div role="status" className="py-20 text-center text-sm text-slate-500">Loading page…</div>}>
            {tab === 'dashboard' && <AdminDashboard onNavigate={navigate} />}
            {tab === 'drivers' && <AdminDrivers />}
            {tab === 'trips' && <AdminTrips />}
            {tab === 'tracking' && <AdminTracking />}
            {tab === 'messages' && <AdminMessages />}
            {tab === 'reports' && <AdminReports />}
          </Suspense>
        </main>
      </div>
    </div>
  );
}
