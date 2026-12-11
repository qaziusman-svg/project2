import { useEffect, useState } from 'react';
import { Clock, Route, CheckCircle2, MapPin, Navigation } from 'lucide-react';
import { data } from '@/lib/data';
import { Card, PageHeader, Badge, EmptyState, Spinner } from '@/components/ui';
import { PassengerInfo } from '@/components/PassengerInfo';
import { TRIP_STATUS_STYLES, formatDuration, formatTime, classNames } from '@/lib/helpers';
import { useAuth } from '@/lib/auth';
import type { Trip } from '@/lib/types';

export function DriverHistory() {
  const { driver } = useAuth();
  const [trips, setTrips] = useState<Trip[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    async function load() {
      if (!driver) return;
      const { data: rows } = await data.from('trips').select('*').eq('driver_id', driver.id).order('created_at', { ascending: false });
      setTrips((rows as Trip[]) ?? []);
      setLoading(false);
    }
    load();
  }, [driver]);

  const filtered = trips.filter((t) => filter === 'all' || t.status === filter);
  const completed = trips.filter((t) => t.status === 'completed' && t.duration_seconds);
  const totalDuration = completed.reduce((s, t) => s + (t.duration_seconds ?? 0), 0);

  if (loading) return <div className="flex justify-center py-20"><Spinner className="h-8 w-8" /></div>;

  return (
    <div className="space-y-4">
      <PageHeader title="Trip History" subtitle="Your completed journeys" />
      <div className="grid grid-cols-3 gap-2.5">
        <Stat icon={<Route size={16} />} label="Total" value={String(trips.length)} />
        <Stat icon={<CheckCircle2 size={16} />} label="Completed" value={String(completed.length)} />
        <Stat icon={<Clock size={16} />} label="Drive time" value={formatDuration(totalDuration)} />
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {['all', 'completed', 'rejected', 'cancelled'].map((s) => (
          <button key={s} onClick={() => setFilter(s)}
            className={classNames('whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium capitalize transition-all',
              filter === s ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50')}>{s}</button>
        ))}
      </div>
      {filtered.length === 0 ? <Card><EmptyState icon={<Clock size={28} />} title="No history yet" /></Card> : (
        <div className="space-y-2.5">
          {filtered.map((t) => (
            <Card key={t.id} className="p-4">
              <div className="flex items-start justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-2 text-sm font-medium text-slate-900 min-w-0">
                  <MapPin size={14} className="text-emerald-500 shrink-0" />
                  <span className="truncate">{t.pickup_address}</span>
                  <Navigation size={14} className="text-slate-300 shrink-0" />
                  <span className="truncate">{t.dropoff_address}</span>
                </div>
                <Badge className={TRIP_STATUS_STYLES[t.status]}>{t.status}</Badge>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 text-xs text-slate-400">
                <span>{formatTime(t.ended_at ?? t.scheduled_at)}</span>
                {t.duration_seconds != null && <span>Duration: {formatDuration(t.duration_seconds)}</span>}
                {t.distance_km != null && <span>Distance: {t.distance_km} km</span>}
              </div>
              <div className="mt-3">
                <PassengerInfo trip={t} compact />
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <Card className="p-3 text-center">
      <div className="mx-auto mb-1 inline-flex rounded-lg bg-slate-100 p-1.5 text-slate-500">{icon}</div>
      <p className="text-lg font-bold text-slate-900">{value}</p>
      <p className="text-xs text-slate-400">{label}</p>
    </Card>
  );
}
