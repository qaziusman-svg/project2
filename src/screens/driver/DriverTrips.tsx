import { useEffect, useState } from 'react';
import { Route, MapPin, Navigation, Clock, Play, Square, Check, X } from 'lucide-react';
import { data } from '@/lib/data';
import { Card, PageHeader, Badge, EmptyState, Spinner, Modal, Button } from '@/components/ui';
import { PassengerInfo } from '@/components/PassengerInfo';
import { TRIP_STATUS_STYLES, formatTime, formatDuration, classNames } from '@/lib/helpers';
import { useAuth } from '@/lib/auth';
import type { Trip } from '@/lib/types';
import { requestCurrentPosition } from '@/lib/geolocation';

export function DriverTrips() {
  const { driver, session } = useAuth();
  const [trips, setTrips] = useState<Trip[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'upcoming' | 'active' | 'completed'>('all');
  const [endTarget, setEndTarget] = useState<Trip | null>(null);
  const [startingTripId, setStartingTripId] = useState<string | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);

  async function load() {
    if (!driver) return;
    const { data: rows } = await data.from('trips').select('*').eq('driver_id', driver.id).order('created_at', { ascending: false });
    setTrips((rows as Trip[]) ?? []);
    setLoading(false);
  }
  useEffect(() => { load();
    if (!driver) return;
    const ch = data.channel('drv-trips-list').on('postgres_changes', { event: '*', schema: 'public', table: 'trips', filter: `driver_id=eq.${driver.id}` }, () => load()).subscribe();
    return () => { data.removeChannel(ch); };
  }, [driver]);

  const filtered = trips.filter((t) => {
    if (filter === 'upcoming') return t.status === 'assigned' || t.status === 'accepted';
    if (filter === 'active') return t.status === 'in_progress';
    if (filter === 'completed') return t.status === 'completed' || t.status === 'rejected' || t.status === 'cancelled';
    return true;
  });

  async function accept(t: Trip) { await data.from('trips').update({ status: 'accepted' }).eq('id', t.id); await data.from('trip_events').insert({ trip_id: t.id, type: 'accepted', actor_id: session?.user.id }); load(); }
  async function reject(t: Trip) { await data.from('trips').update({ status: 'rejected' }).eq('id', t.id); await data.from('trip_events').insert({ trip_id: t.id, type: 'rejected', actor_id: session?.user.id }); load(); }
  async function start(t: Trip) {
    if (startingTripId) return;
    setStartingTripId(t.id);
    setLocationError(null);
    try {
      await requestCurrentPosition();
      await data.from('trips').update({ status: 'in_progress', started_at: new Date().toISOString() }).eq('id', t.id);
      await data.from('trip_events').insert({ trip_id: t.id, type: 'started', actor_id: session?.user.id });
      window.location.assign('/driver/dashboard');
    } catch (error) {
      setLocationError(error instanceof Error ? error.message : 'Unable to access your location.');
      setStartingTripId(null);
    }
  }
  async function end(t: Trip) { await data.rpc('end_trip', { p_trip_id: t.id, p_actor: session?.user.id ?? null }); setEndTarget(null); load(); }

  if (loading) return <div className="flex justify-center py-20"><Spinner className="h-8 w-8" /></div>;

  return (
    <div className="space-y-4">
      <PageHeader title="My Trips" subtitle={`${trips.length} trips assigned to you`} />
      <div className="flex gap-2 overflow-x-auto pb-1">
        {([['all', 'All'], ['upcoming', 'Upcoming'], ['active', 'Active'], ['completed', 'Past']] as const).map(([f, l]) => (
          <button key={f} onClick={() => setFilter(f)}
            className={classNames('whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition-all',
              filter === f ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50')}>{l}</button>
        ))}
      </div>

      {filtered.length === 0 ? <Card><EmptyState icon={<Route size={28} />} title="No trips here" /></Card> : (
        <div className="space-y-2.5">
          {filtered.map((t) => (
            <Card key={t.id} className="p-4">
              <div className="flex items-start justify-between gap-2 mb-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 min-w-0">
                  <MapPin size={14} className="text-emerald-500 shrink-0" />
                  <span className="truncate">{t.pickup_address}</span>
                  <Navigation size={14} className="text-slate-300 shrink-0" />
                  <span className="truncate">{t.dropoff_address}</span>
                </div>
                <Badge className={TRIP_STATUS_STYLES[t.status]}>{t.status.replace('_', ' ')}</Badge>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400 mb-3">
                {t.scheduled_at && <span className="flex items-center gap-1"><Clock size={12} /> {formatTime(t.scheduled_at)}</span>}
                {t.duration_seconds != null && <span>Duration: {formatDuration(t.duration_seconds)}</span>}
              </div>
              <PassengerInfo trip={t} compact />
              {t.status === 'assigned' && (
                <div className="flex gap-2"><Button size="sm" variant="success" onClick={() => accept(t)}><Check size={14} /> Accept</Button><Button size="sm" variant="danger" onClick={() => reject(t)}><X size={14} /> Reject</Button></div>
              )}
              {t.status === 'accepted' && (
                <Button size="sm" disabled={startingTripId === t.id} onClick={() => start(t)}>
                  <Play size={14} /> {startingTripId === t.id ? 'Getting location…' : 'Start Journey'}
                </Button>
              )}
              {t.status === 'in_progress' && (
                <Button size="sm" variant="danger" onClick={() => setEndTarget(t)}><Square size={14} /> End Journey</Button>
              )}
              {t.reject_reason && <p className="text-xs text-rose-500 mt-2">Rejected: {t.reject_reason}</p>}
              {locationError && startingTripId === null && <p role="alert" className="text-xs text-rose-600 mt-2">{locationError}</p>}
            </Card>
          ))}
        </div>
      )}

      <Modal open={!!endTarget} onClose={() => setEndTarget(null)} title="End Journey?">
        <p className="text-sm text-slate-600">The trip will be marked completed and duration saved.</p>
        <div className="mt-4 flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={() => setEndTarget(null)}>Cancel</Button>
          <Button variant="danger" className="flex-1" onClick={() => endTarget && end(endTarget)}>End Journey</Button>
        </div>
      </Modal>
    </div>
  );
}
