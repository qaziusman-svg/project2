import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Home, Route, MessageSquare, Clock, LogOut } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { classNames } from '@/lib/helpers';
import { data } from '@/lib/data';

const DriverDashboard = lazy(() => import('@/screens/driver/DriverDashboard').then((module) => ({ default: module.DriverDashboard })));
const DriverTrips = lazy(() => import('@/screens/driver/DriverTrips').then((module) => ({ default: module.DriverTrips })));
const DriverMessages = lazy(() => import('@/screens/driver/DriverMessages').then((module) => ({ default: module.DriverMessages })));
const DriverHistory = lazy(() => import('@/screens/driver/DriverHistory').then((module) => ({ default: module.DriverHistory })));

type Tab = 'dashboard' | 'trips' | 'messages' | 'history';

const NAV: { id: Tab; label: string; icon: ReactNode }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: <Home size={18} /> },
  { id: 'trips', label: 'My Trips', icon: <Route size={18} /> },
  { id: 'messages', label: 'Messages', icon: <MessageSquare size={18} /> },
  { id: 'history', label: 'History', icon: <Clock size={18} /> },
];

export function DriverShell() {
  const { session, profile, signOut } = useAuth();
  const myId = session?.user.id ?? '';
  const [unreadMessages, setUnreadMessages] = useState(0);
  const tab = window.location.pathname.split('/')[2] as Tab;
  const navigate = (nextTab: Tab) => window.location.assign(`/driver/${nextTab}`);

  useEffect(() => {
    if (!myId) return;

    let active = true;
    const loadUnreadMessages = async () => {
      const { data: messages, error } = await data.from('messages')
        .select('id')
        .eq('receiver_id', myId)
        .neq('status', 'read');
      if (!active) return;
      if (error) {
        console.error('Unable to load unread messages.', error);
        return;
      }
      setUnreadMessages(messages?.length ?? 0);
    };

    void loadUnreadMessages();
    const channel = data.channel(`driver-unread-${myId}`).on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'messages' },
      () => void loadUnreadMessages(),
    ).subscribe();

    return () => {
      active = false;
      data.removeChannel(channel);
    };
  }, [myId]);

  return (
    <div className="flex flex-col h-screen bg-slate-50">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3">
        <div className="flex items-center gap-2.5">
          <img src="/kingdomride.jpg" alt="Kingdomride" className="h-8 w-12 rounded-lg bg-white object-contain" />
          <div>
            <span className="font-semibold text-slate-900 text-sm">Kingdomride</span>
            <p className="text-[11px] text-slate-400">Driver</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <a
            href="/driver/messages"
            aria-label={`Messages${unreadMessages > 0 ? `, ${unreadMessages} unread` : ''}`}
            title="Messages"
            className="relative rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
          >
            <MessageSquare size={18} />
            {unreadMessages > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white">
                {unreadMessages > 99 ? '99+' : unreadMessages}
              </span>
            )}
          </a>
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold text-slate-600">{profile?.name?.[0] ?? 'D'}</div>
          </div>
          <button onClick={signOut} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600"><LogOut size={18} /></button>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto p-4 pb-20">
        <div className="max-w-2xl mx-auto">
          <Suspense fallback={<div role="status" className="py-20 text-center text-sm text-slate-500">Loading page…</div>}>
            {tab === 'dashboard' && <DriverDashboard onNavigate={navigate} />}
            {tab === 'trips' && <DriverTrips />}
            {tab === 'messages' && <DriverMessages />}
            {tab === 'history' && <DriverHistory />}
          </Suspense>
        </div>
      </main>

      <nav className="fixed bottom-0 left-0 right-0 border-t border-slate-200 bg-white px-2 py-1.5 flex justify-around md:relative md:border-t">
        {NAV.map((n) => (
          <a key={n.id} href={`/driver/${n.id}`} aria-current={tab === n.id ? 'page' : undefined}
            className={classNames('flex flex-col items-center gap-0.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
              tab === n.id ? 'text-slate-900' : 'text-slate-400 hover:text-slate-600')}>
            {n.icon}{n.label}
          </a>
        ))}
      </nav>
    </div>
  );
}
