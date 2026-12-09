import { useEffect, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { data } from '@/lib/data';
import { Input, Button, Spinner } from '@/components/ui';
import { classNames } from '@/lib/helpers';
import type { Message } from '@/lib/types';

export function ChatThread({ myId, otherId, otherName }: { myId: string; otherId: string; otherName: string }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    async function load() {
      setLoading(true);
      const or = `and(sender_id.eq.${myId},receiver_id.eq.${otherId}),and(sender_id.eq.${otherId},receiver_id.eq.${myId})`;
      const { data: rows } = await data.from('messages').select('*').or(or).order('created_at', { ascending: true });
      setMessages((rows as Message[]) ?? []);
      setLoading(false);
      // mark received as read
      await data.from('messages').update({ status: 'read' }).eq('sender_id', otherId).eq('receiver_id', myId).neq('status', 'read');
    }
    load();
    const ch = data.channel(`chat-${myId}-${otherId}`).on('postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'messages' },
      (payload) => {
        const m = payload.new as Message;
        if ((m.sender_id === otherId && m.receiver_id === myId) || (m.sender_id === myId && m.receiver_id === otherId)) {
          setMessages((prev) => [...prev, m]);
          if (m.sender_id === otherId) {
            data.from('messages').update({ status: 'read' }).eq('id', m.id).neq('status', 'read').then(() => {});
          }
        }
      }
    ).subscribe();
    return () => { data.removeChannel(ch); };
  }, [myId, otherId]);

  useEffect(() => { scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' }); }, [messages]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    const body = text.trim();
    setText('');
    const { data: message } = await data.from('messages').insert({ sender_id: myId, receiver_id: otherId, body }).select().single();
    if (message) setMessages((prev) => [...prev, message as Message]);
  }

  const quickReplies = ['Arrived', 'Running late', 'Need help'];

  return (
    <div className="flex flex-col h-full">
      <div className="border-b border-slate-100 px-4 py-3">
        <p className="text-sm font-semibold text-slate-900">{otherName}</p>
        <p className="text-xs text-emerald-500">● Online</p>
      </div>
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-slate-50">
        {loading ? <div className="flex justify-center py-8"><Spinner /></div> :
          messages.length === 0 ? <p className="text-center text-sm text-slate-400 py-8">No messages yet. Say hello.</p> :
          messages.map((m) => {
            const mine = m.sender_id === myId;
            return (
              <div key={m.id} className={classNames('flex', mine ? 'justify-end' : 'justify-start')}>
                <div className={classNames('max-w-[75%] rounded-2xl px-3.5 py-2 text-sm',
                  mine ? 'bg-slate-900 text-white rounded-br-md' : 'bg-white border border-slate-200 text-slate-800 rounded-bl-md')}>
                  <p className="whitespace-pre-wrap">{m.body}</p>
                  <p className={classNames('mt-1 text-[10px]', mine ? 'text-slate-400' : 'text-slate-400')}>
                    {new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} {mine && '· ' + m.status}
                  </p>
                </div>
              </div>
            );
          })
        }
      </div>
      <div className="border-t border-slate-100 p-3">
        <div className="mb-2 flex gap-1.5">
          {quickReplies.map((q) => (
            <button key={q} onClick={() => setText(q)} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-200 transition-colors">{q}</button>
          ))}
        </div>
        <form onSubmit={send} className="flex gap-2">
          <Input className="flex-1" placeholder="Type a message…" value={text} onChange={(e) => setText(e.target.value)} />
          <Button type="submit" disabled={!text.trim()}><Send size={16} /></Button>
        </form>
      </div>
    </div>
  );
}
