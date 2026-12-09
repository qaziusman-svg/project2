import { useEffect, useState } from 'react';
import { Users, Route, MapPin, CheckCircle2, Clock, UserCheck, ArrowRight } from 'lucide-react';
import { data } from '@/lib/data';
import { Card, PageHeader, Button, Badge, Spinner } from '@/components/ui';
import { LiveMap, markerFromDriver } from '@/components/LiveMap';
import { TRIP_STATUS_STYLES, classNames } from '@/lib/helpers';
import type { DriverWithProfile, LocationPoint, Trip } from '@/lib/types';

interface Stats {
  totalDrivers: number; onlineDrivers: number; activeTrips: number;
  tripsToday: number; completedToday: number; pendingApprovals: number;
}

export function AdminDashboard({ onNavigate }: { onNavigate: (t: 'drivers' | 'trips' | 'tracking' | 'messages' | 'reports') => void }) {
  const [stats, setStats] = useState<Stats | null>(null);
  const [drivers, setDrivers] = useState<DriverWithProfile[]>([]);
  const [locationPoints, setLocationPoints] = useState<LocationPoint[]>([]);
  const [activeTrips, setActiveTrips] = useState<Trip[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const [{ data: drvs }, { data: trps }] = await Promise.all([
        data.from('drivers').select('*, profile:profiles!drivers_user_id_fkey(name,phone,email,status)'),
        data.from('trips').select('*').order('created_at', { ascending: false }).limit(8),
      ]);
      const driverList = (drvs as unknown as DriverWithProfile[]) ?? [];
      const { data: points } = driverList.length
        ? await data.from('location_points').select('*').in('driver_id', driverList.map((driver) => driver.id)).order('recorded_at', { ascending: false })
        : { data: [] };
      setDrivers(driverList);
      setLocationPoints((points as LocationPoint[]) ?? []);
      setActiveTrips((trps as Trip[]) ?? []);
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const todayIso = today.toISOString();
      setStats({
        totalDrivers: driverList.length,
        onlineDrivers: driverList.filter((d) => d.availability !== 'offline' && d.last_lat !== null && d.last_lng !== null).length,
        activeTrips: driverList.filter((d) => d.availability === 'on_trip').length,
        tripsToday: (trps as Trip[])?.filter((t) => t.created_at >= todayIso).length ?? 0,
        completedToday: (trps as Trip[])?.filter((t) => t.status === 'completed' && t.ended_at && t.ended_at >= todayIso).length ?? 0,
        pendingApprovals: driverList.filter((d) => d.profile?.status === 'pending').length,
      });
      setLoading(false);
    }
    load();
    const ch = data.channel('admin-dash')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'drivers' }, () => load())
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'location_points' }, () => load())
      .subscribe();
    return () => { data.removeChannel(ch); };
  }, []);

  if (loading) return <div className="flex justify-center py-20"><Spinner className="h-8 w-8" /></div>;

  const latestLocation = new Map<string, LocationPoint>();
  for (const point of locationPoints) {
    if (!latestLocation.has(point.driver_id)) latestLocation.set(point.driver_id, point);
  }
  const liveMarkers = drivers
    .filter((d) => d.last_lat !== null && d.last_lng !== null && d.availability !== 'offline')
    .map((driver) => markerFromDriver(driver, latestLocation.get(driver.id)?.accuracy ?? undefined));

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      <PageHeader title="Dashboard" subtitle="Overview of your fleet at a glance" />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        <StatCard icon={<Users size={18} />} label="Total Drivers" value={stats?.totalDrivers ?? 0} />
        <StatCard icon={<MapPin size={18} />} label="Online Now" value={stats?.onlineDrivers ?? 0} accent="emerald" />
        <StatCard icon={<Route size={18} />} label="Active Trips" value={stats?.activeTrips ?? 0} accent="sky" />
        <StatCard icon={<Clock size={18} />} label="Trips Today" value={stats?.tripsToday ?? 0} />
        <StatCard icon={<CheckCircle2 size={18} />} label="Completed" value={stats?.completedToday ?? 0} accent="slate" />
        <StatCard icon={<UserCheck size={18} />} label="Pending" value={stats?.pendingApprovals ?? 0} accent="amber" onClick={() => onNavigate('drivers')} />
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2 p-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Live Fleet Map</h3>
              <p className="text-xs text-slate-400">{liveMarkers.length} drivers sharing location</p>
            </div>
            <Button variant="secondary" size="sm" onClick={() => onNavigate('tracking')}>Open tracking <ArrowRight size={14} /></Button>
          </div>
          {liveMarkers.length > 0 ? (
            <LiveMap markers={liveMarkers} className="h-72 w-full" />
          ) : (
            <div className="flex h-72 items-center justify-center rounded-2xl bg-slate-50 text-sm text-slate-400">No drivers online right now</div>
          )}
        </Card>

        <Card className="p-4">
          <h3 className="mb-3 text-sm font-semibold text-slate-900">Quick Actions</h3>
          <div className="space-y-2">
            <ActionRow label="Create trip" hint="Assign a new journey" onClick={() => onNavigate('trips')} />
            <ActionRow label="Approve drivers" hint={stats?.pendingApprovals ? `${stats.pendingApprovals} waiting` : 'All cleared'} onClick={() => onNavigate('drivers')} />
            <ActionRow label="Open messages" hint="Chat with drivers" onClick={() => onNavigate('messages')} />
            <ActionRow label="View reports" hint="History & metrics" onClick={() => onNavigate('reports')} />
          </div>
        </Card>
      </div>

      <Card className="p-4">
        <h3 className="mb-3 text-sm font-semibold text-slate-900">Recent Trips</h3>
        {activeTrips.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-400">No trips yet — create one to get started</p>
        ) : (
          <div className="space-y-2">
            {activeTrips.map((t) => (
              <div key={t.id} className="flex items-center justify-between rounded-xl border border-slate-100 px-3.5 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-800">{t.pickup_address} → {t.dropoff_address}</p>
                  <p className="text-xs text-slate-400">{t.passenger_name ?? 'No passenger'} · {new Date(t.scheduled_at ?? t.created_at).toLocaleString([], { hour: '2-digit', minute: '2-digit', month: 'short', day: 'numeric' })}</p>
                </div>
                <Badge className={TRIP_STATUS_STYLES[t.status]}>{t.status.replace('_', ' ')}</Badge>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function StatCard({ icon, label, value, accent, onClick }: { icon: React.ReactNode; label: string; value: number; accent?: 'emerald' | 'sky' | 'amber' | 'slate'; onClick?: () => void }) {
  const accents = { emerald: 'bg-emerald-50 text-emerald-600', sky: 'bg-sky-50 text-sky-600', amber: 'bg-amber-50 text-amber-600', slate: 'bg-slate-100 text-slate-500' };
  return (
    <Card className={classNames('p-3.5', onClick && 'cursor-pointer hover:shadow-md transition-shadow')} >
      <button onClick={onClick} disabled={!onClick} className="text-left w-full disabled:cursor-default">
        <div className={classNames('mb-2 inline-flex rounded-lg p-1.5', accents[accent ?? 'slate'])}>{icon}</div>
        <p className="text-2xl font-bold text-slate-900">{value}</p>
        <p className="text-xs text-slate-500">{label}</p>
      </button>
    </Card>
  );
}

function ActionRow({ label, hint, onClick }: { label: string; hint: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex w-full items-center justify-between rounded-xl border border-slate-100 px-3.5 py-2.5 text-left hover:bg-slate-50 transition-colors">
      <div>
        <p className="text-sm font-medium text-slate-800">{label}</p>
        <p className="text-xs text-slate-400">{hint}</p>
      </div>
      <ArrowRight size={16} className="text-slate-300" />
    </button>
  );
}
