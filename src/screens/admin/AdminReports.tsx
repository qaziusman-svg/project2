import { useEffect, useState, useMemo } from 'react';
import { BarChart3, Download, TrendingUp, Clock, Route } from 'lucide-react';
import { data } from '@/lib/data';
import { Card, PageHeader, Select, Button, Spinner, EmptyState } from '@/components/ui';
import { TRIP_STATUS_STYLES, formatDuration, classNames } from '@/lib/helpers';
import type { Trip } from '@/lib/types';

export function AdminReports() {
  const [trips, setTrips] = useState<Trip[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [driverFilter, setDriverFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  useEffect(() => {
    async function load() {
      const { data: rows } = await data.from('trips').select('*').order('created_at', { ascending: false });
      setTrips((rows as Trip[]) ?? []);
      setLoading(false);
    }
    load();
  }, []);

  const filtered = useMemo(() => trips.filter((t) => {
    if (statusFilter !== 'all' && t.status !== statusFilter) return false;
    if (driverFilter !== 'all' && t.driver_id !== driverFilter) return false;
    if (dateFrom && t.created_at < new Date(dateFrom).toISOString()) return false;
    if (dateTo && t.created_at > new Date(dateTo + 'T23:59:59').toISOString()) return false;
    return true;
  }), [trips, statusFilter, driverFilter, dateFrom, dateTo]);

  const completed = filtered.filter((t) => t.status === 'completed' && t.duration_seconds);
  const avgDuration = completed.length ? Math.round(completed.reduce((s, t) => s + (t.duration_seconds ?? 0), 0) / completed.length) : 0;
  const totalDistance = completed.reduce((s, t) => s + (t.distance_km ?? 0), 0);

  function exportCsv() {
    const rows = [['Status', 'Pickup', 'Drop-off', 'Passenger', 'Scheduled', 'Started', 'Ended', 'Duration (s)', 'Distance (km)']];
    filtered.forEach((t) => rows.push([
      t.status, t.pickup_address, t.dropoff_address, t.passenger_name ?? '',
      t.scheduled_at ?? '', t.started_at ?? '', t.ended_at ?? '',
      String(t.duration_seconds ?? ''), String(t.distance_km ?? ''),
    ]));
    const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'trips-report.csv'; a.click();
    URL.revokeObjectURL(url);
  }

  if (loading) return <div className="flex justify-center py-20"><Spinner className="h-8 w-8" /></div>;

  return (
    <div className="space-y-5 max-w-5xl mx-auto">
      <PageHeader title="Reports & History" subtitle="Every trip, filterable and exportable"
        action={<Button variant="secondary" onClick={exportCsv} disabled={filtered.length === 0}><Download size={16} /> Export CSV</Button>} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <MetricCard icon={<Route size={18} />} label="Total Trips" value={String(filtered.length)} />
        <MetricCard icon={<TrendingUp size={18} />} label="Completed" value={String(completed.length)} />
        <MetricCard icon={<Clock size={18} />} label="Avg Duration" value={formatDuration(avgDuration)} />
        <MetricCard icon={<BarChart3 size={18} />} label="Total Distance" value={`${totalDistance.toFixed(1)} km`} />
      </div>

      <Card className="p-3.5">
        <div className="grid gap-2.5 sm:grid-cols-4">
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">All statuses</option>
            {Object.keys(TRIP_STATUS_STYLES).map((s) => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}
          </Select>
          <Select value={driverFilter} onChange={(e) => setDriverFilter(e.target.value)}>
            <option value="all">All drivers</option>
          </Select>
          <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
        </div>
      </Card>

      <Card className="overflow-hidden">
        {filtered.length === 0 ? <EmptyState icon={<BarChart3 size={28} />} title="No trips match these filters" /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">Status</th>
                  <th className="px-4 py-2.5 text-left font-medium">Pickup</th>
                  <th className="px-4 py-2.5 text-left font-medium">Drop-off</th>
                  <th className="px-4 py-2.5 text-left font-medium">Scheduled</th>
                  <th className="px-4 py-2.5 text-right font-medium">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {filtered.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5"><span className={classNames('inline-flex rounded-full border px-2 py-0.5 text-xs font-medium capitalize', TRIP_STATUS_STYLES[t.status])}>{t.status.replace('_', ' ')}</span></td>
                    <td className="px-4 py-2.5 max-w-[160px] truncate text-slate-700">{t.pickup_address}</td>
                    <td className="px-4 py-2.5 max-w-[160px] truncate text-slate-700">{t.dropoff_address}</td>
                    <td className="px-4 py-2.5 text-slate-500 text-xs">{t.scheduled_at ? new Date(t.scheduled_at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'}</td>
                    <td className="px-4 py-2.5 text-right text-slate-600">{formatDuration(t.duration_seconds)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function MetricCard({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <Card className="p-4">
      <div className="mb-2 inline-flex rounded-lg bg-slate-100 p-1.5 text-slate-500">{icon}</div>
      <p className="text-2xl font-bold text-slate-900">{value}</p>
      <p className="text-xs text-slate-500">{label}</p>
    </Card>
  );
}
