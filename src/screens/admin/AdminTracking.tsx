import { useEffect, useState } from 'react';
import { MapPin, Filter, Radio } from 'lucide-react';
import { data } from '@/lib/data';
import { Card, PageHeader, EmptyState, Spinner } from '@/components/ui';
import { LiveMap, markerFromDriver } from '@/components/LiveMap';
import { AVAILABILITY_STYLES, classNames } from '@/lib/helpers';
import type { DriverWithProfile, LocationPoint } from '@/lib/types';

export function AdminTracking() {
  const [drivers, setDrivers] = useState<DriverWithProfile[]>([]);
  const [locationPoints, setLocationPoints] = useState<LocationPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'on_trip' | 'online' | 'offline'>('all');
  const [focusId, setFocusId] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      const { data: rows } = await data.from('drivers').select('*, profile:profiles!drivers_user_id_fkey(name,phone,email,status)');
      const driverList = (rows as unknown as DriverWithProfile[]) ?? [];
      const { data: points } = driverList.length
        ? await data.from('location_points').select('*').in('driver_id', driverList.map((driver) => driver.id)).order('recorded_at', { ascending: false })
        : { data: [] };
      setDrivers(driverList);
      setLocationPoints((points as LocationPoint[]) ?? []);
      setLoading(false);
    }
    load();
    const ch = data.channel('tracking').on('postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'drivers' },
      () => load()
    ).subscribe();
    const locationChannel = data.channel('tracking-locations').on('postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'location_points' },
      () => load()
    ).subscribe();
    return () => {
      data.removeChannel(ch);
      data.removeChannel(locationChannel);
    };
  }, []);

  const filtered = drivers.filter((d) => {
    if (filter === 'all') return true;
    const hasLocation = d.last_lat !== null && d.last_lng !== null;
    if (filter === 'online') return d.availability === 'online' && hasLocation;
    if (filter === 'on_trip') return d.availability === 'on_trip' && hasLocation;
    if (filter === 'offline') return d.availability === 'offline' || !hasLocation;
    return true;
  });
  const latestLocation = new Map<string, LocationPoint>();
  for (const point of locationPoints) {
    if (!latestLocation.has(point.driver_id)) latestLocation.set(point.driver_id, point);
  }
  const markers = filtered
    .filter((d) => d.last_lat !== null && d.last_lng !== null)
    .map((driver) => markerFromDriver(driver, latestLocation.get(driver.id)?.accuracy ?? undefined));

  const isStale = (d: DriverWithProfile) => {
    if (!d.last_seen_at) return true;
    return Date.now() - new Date(d.last_seen_at).getTime() > 60000;
  };

  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <PageHeader title="Live Tracking" subtitle="Real-time fleet positions" />

      <div className="flex gap-2 overflow-x-auto pb-1">
        {([['all', 'All'], ['on_trip', 'On Trip'], ['online', 'Online'], ['offline', 'Offline']] as const).map(([f, l]) => (
          <button key={f} onClick={() => setFilter(f)}
            className={classNames('flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition-all',
              filter === f ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50')}>
            <Filter size={12} />{l}
          </button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-4">
        <Card className="lg:col-span-3 p-3">
          {loading ? <div className="flex h-80 justify-center items-center"><Spinner className="h-8 w-8" /></div> :
            markers.length > 0 ? (
              <LiveMap markers={markers} focusId={focusId} className="h-80 w-full" />
            ) : (
              <div className="flex h-80 items-center justify-center rounded-2xl bg-slate-50">
                <EmptyState icon={<MapPin size={28} />} title="No live positions" subtitle="No drivers are sharing location right now" />
              </div>
            )
          }
        </Card>

        <Card className="p-3 max-h-96 overflow-y-auto">
          <h3 className="mb-2 text-sm font-semibold text-slate-900">Drivers ({filtered.length})</h3>
          {filtered.length === 0 ? <p className="py-8 text-center text-xs text-slate-400">No drivers</p> : (
            <div className="space-y-1.5">
              {filtered.map((d) => (
                <button key={d.id} onClick={() => setFocusId(focusId === d.id ? null : d.id)}
                  className={classNames('w-full rounded-xl border px-3 py-2 text-left transition-all',
                    focusId === d.id ? 'border-slate-900 bg-slate-50' : 'border-slate-100 hover:bg-slate-50')}>
                  <div className="flex items-center justify-between">
                    <span className="truncate text-sm font-medium text-slate-800">{d.profile?.name}</span>
                    <span className={classNames('h-2 w-2 rounded-full', AVAILABILITY_STYLES[d.availability])} />
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-400">
                    <span>{d.plate_number}</span>
                    {d.last_lat !== null && d.last_lng !== null ? (
                      <span className={classNames('flex items-center gap-1', isStale(d) && 'text-amber-500')}>
                        <Radio size={10} />{isStale(d) ? 'stale' : 'live'}
                      </span>
                    ) : <span className="text-slate-300">no GPS</span>}
                  </div>
                </button>
              ))}
            </div>
          )}
        </Card>
      </div>

      {focusId && (() => {
        const d = drivers.find((x) => x.id === focusId);
        if (!d) return null;
        const accuracy = latestLocation.get(d.id)?.accuracy;
        return (
          <Card className="p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold text-slate-600">{d.profile?.name?.[0]}</div>
                <div>
                  <p className="text-sm font-semibold text-slate-900">{d.profile?.name}</p>
                  <p className="text-xs text-slate-400">{d.plate_number} · {d.vehicle_make_model ?? '—'}</p>
                </div>
              </div>
              <div className="text-right text-xs text-slate-500">
                <p>{d.last_lat?.toFixed(6)}, {d.last_lng?.toFixed(6)}</p>
                {accuracy != null && <p>GPS accuracy: ±{Math.round(accuracy)} m</p>}
                <p>Last seen: {d.last_seen_at ? new Date(d.last_seen_at).toLocaleTimeString() : '—'}</p>
              </div>
            </div>
          </Card>
        );
      })()}
    </div>
  );
}
