import { useEffect, useState } from 'react';
import { MessageSquare, Search } from 'lucide-react';
import { data } from '@/lib/data';
import { Card, PageHeader, Input, EmptyState, Spinner } from '@/components/ui';
import { ChatThread } from '@/components/ChatThread';
import { classNames } from '@/lib/helpers';
import { useAuth } from '@/lib/auth';
import type { DriverWithProfile, Message } from '@/lib/types';

interface Conversation { driver: DriverWithProfile; lastMsg: Message | null; unread: number; }

export function AdminMessages() {
  const { session } = useAuth();
  const myId = session?.user.id ?? '';
  const [drivers, setDrivers] = useState<DriverWithProfile[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState<DriverWithProfile | null>(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    async function load() {
      const [{ data: d }, { data: msgs }] = await Promise.all([
        data.from('drivers').select('*, profile:profiles!drivers_user_id_fkey(name,phone,email,status)'),
        data.from('messages').select('*').or(`sender_id.eq.${myId},receiver_id.eq.${myId}`).order('created_at', { ascending: false }),
      ]);
      setDrivers((d as unknown as DriverWithProfile[]) ?? []);
      setMessages((msgs as Message[]) ?? []);
      setLoading(false);
    }
    if (myId) load();
    const ch = data.channel('admin-msgs').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (payload) => {
      setMessages((prev) => [payload.new as Message, ...prev]);
    }).subscribe();
    return () => { data.removeChannel(ch); };
  }, [myId]);

  const conversations: Conversation[] = drivers
    .filter((d) => query ? `${d.profile?.name} ${d.plate_number}`.toLowerCase().includes(query.toLowerCase()) : true)
    .map((driver) => {
      const drvMsgs = messages.filter((m) => (m.sender_id === driver.user_id && m.receiver_id === myId) || (m.sender_id === myId && m.receiver_id === driver.user_id));
      const unread = drvMsgs.filter((m) => m.receiver_id === myId && m.status !== 'read').length;
      return { driver, lastMsg: drvMsgs[0] ?? null, unread };
    })
    .sort((a, b) => (b.lastMsg?.created_at ?? b.driver.created_at).localeCompare(a.lastMsg?.created_at ?? a.driver.created_at));

  return (
    <div className="max-w-5xl mx-auto">
      <PageHeader title="Messages" subtitle="Chat with your drivers" />
      <Card className="mt-4 overflow-hidden">
        {loading ? <div className="flex justify-center py-20"><Spinner className="h-8 w-8" /></div> :
          drivers.length === 0 ? <EmptyState icon={<MessageSquare size={28} />} title="No drivers yet" /> :
          <div className="grid md:grid-cols-3 h-[70vh]">
            <div className="border-r border-slate-100 flex flex-col">
              <div className="p-3 border-b border-slate-100">
                <div className="relative">
                  <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <Input className="pl-9" placeholder="Search drivers" value={query} onChange={(e) => setQuery(e.target.value)} />
                </div>
              </div>
              <div className="flex-1 overflow-y-auto">
                {conversations.map((c) => (
                  <button key={c.driver.id} onClick={() => setActive(c.driver)}
                    className={classNames('flex w-full items-center gap-3 px-3 py-3 text-left border-b border-slate-50 transition-colors',
                      active?.id === c.driver.id ? 'bg-slate-50' : 'hover:bg-slate-50')}>
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold text-slate-600">{c.driver.profile?.name?.[0]}</div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between">
                        <p className="truncate text-sm font-medium text-slate-800">{c.driver.profile?.name}</p>
                        {c.unread > 0 && <span className="ml-1 rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white">{c.unread}</span>}
                      </div>
                      <p className="truncate text-xs text-slate-400">{c.lastMsg?.body ?? c.driver.plate_number}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
            <div className="md:col-span-2">
              {active ? <ChatThread myId={myId} otherId={active.user_id} otherName={active.profile?.name ?? 'Driver'} /> :
                <div className="flex h-full items-center justify-center text-sm text-slate-400">Select a driver to start chatting</div>}
            </div>
          </div>
        }
      </Card>
    </div>
  );
}
