import { useEffect, useState } from 'react';
import { MessageSquare } from 'lucide-react';
import { data } from '@/lib/data';
import { Card, PageHeader, EmptyState, Spinner } from '@/components/ui';
import { ChatThread } from '@/components/ChatThread';
import { useAuth } from '@/lib/auth';
import type { Profile } from '@/lib/types';

export function DriverMessages() {
  const { session } = useAuth();
  const myId = session?.user.id ?? '';
  const [admin, setAdmin] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const { data: profile } = await data.from('profiles').select('*').eq('role', 'admin').limit(1).maybeSingle();
      setAdmin(profile as Profile | null);
      setLoading(false);
    }
    if (myId) load();
  }, [myId]);

  return (
    <div>
      <PageHeader title="Messages" subtitle="Chat with Kingdomride" />
      <Card className="mt-4 h-[70vh] overflow-hidden">
        {loading ? <div className="flex justify-center py-20"><Spinner className="h-8 w-8" /></div> :
          admin ? <ChatThread myId={myId} otherId={admin.id} otherName={admin.name || 'Kingdomride'} /> :
            <EmptyState icon={<MessageSquare size={28} />} title="No admin available" subtitle="An admin account hasn't been set up yet" />
        }
      </Card>
    </div>
  );
}
