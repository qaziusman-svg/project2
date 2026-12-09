import { AlertCircle, Check, Clock3, MapPin, Navigation, Play, UserRound } from 'lucide-react';
import { LiveMap } from '@/components/LiveMap';
import { Button } from '@/components/ui';
import { formatTime } from '@/lib/helpers';
import type { Trip } from '@/lib/types';

export type DriverTripStage = 'not_started' | 'way_to_pickup' | 'pob';

interface DriverActiveTripProps {
  trip: Trip;
  driverLocation: { lat: number; lng: number; accuracy: number } | null;
  elapsed: string;
  stage: DriverTripStage;
  error: string | null;
  gpsError: string | null;
  onRetryLocation: () => void;
  onWayToPickup: () => void;
  onPob: () => void;
  onComplete: () => void;
}

export function DriverActiveTrip({
  trip,
  driverLocation,
  elapsed,
  stage,
  error,
  gpsError,
  onRetryLocation,
  onWayToPickup,
  onPob,
  onComplete,
}: DriverActiveTripProps) {
  const markers = [
    ...(trip.pickup_lat != null && trip.pickup_lng != null ? [{
      id: 'pickup', lat: trip.pickup_lat, lng: trip.pickup_lng, label: 'Pickup', sublabel: trip.pickup_address, color: '#10b981', icon: 'pickup' as const,
    }] : []),
    ...(trip.dropoff_lat != null && trip.dropoff_lng != null ? [{
      id: 'dropoff', lat: trip.dropoff_lat, lng: trip.dropoff_lng, label: 'Drop-off', sublabel: trip.dropoff_address, color: '#f43f5e', icon: 'dropoff' as const,
    }] : []),
    ...(driverLocation ? [{
      id: 'driver', ...driverLocation, label: 'You', sublabel: 'Your live location', color: '#0ea5e9', icon: 'minibus' as const,
    }] : []),
  ];
  const milestones = [
    { label: 'Way to Pickup', done: stage !== 'not_started', active: stage === 'not_started', onClick: onWayToPickup },
    { label: 'POB', detail: 'Passenger on board', done: stage === 'pob', active: stage === 'way_to_pickup', onClick: onPob },
  ];

  return (
    <section className="fixed inset-0 z-40 overflow-hidden bg-slate-100 text-slate-900">
      <LiveMap markers={markers} focusId={driverLocation ? 'driver' : null} followFocus={false} className="absolute inset-0 h-full w-full rounded-none" />

      <header className="absolute left-4 right-4 top-[max(1rem,env(safe-area-inset-top))] z-[500] flex items-center justify-between rounded-2xl bg-white/95 p-3 shadow-lg backdrop-blur">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-slate-400">Driver booking</p>
            <h1 className="mt-0.5 text-xl font-bold tracking-tight">Active journey</h1>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Elapsed</p>
              <p className="font-mono text-lg font-bold tabular-nums text-slate-900">{elapsed}</p>
            </div>
            <div className="flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              In progress
            </div>
          </div>
      </header>

      {gpsError && (
        <div className="absolute left-4 right-4 top-24 z-[500] mx-auto flex max-w-2xl items-center gap-2 rounded-xl bg-rose-50 px-3 py-2.5 text-sm text-rose-700 shadow-lg">
            <AlertCircle size={17} className="shrink-0" />
            <span className="min-w-0 flex-1">Location is required to go online. {gpsError}</span>
            <Button size="sm" variant="secondary" onClick={onRetryLocation}>Retry</Button>
        </div>
      )}

      <main className="absolute inset-x-0 bottom-0 z-[500] px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
        <div className="mx-auto max-h-[76vh] max-w-3xl overflow-y-auto rounded-t-[2rem] rounded-b-3xl border border-white/80 bg-white p-4 shadow-[0_-12px_40px_rgba(15,23,42,0.18)] sm:rounded-[2rem] sm:p-6">
          <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-slate-200 sm:hidden" />
          <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Booking time</p>
                <p className="mt-0.5 flex items-center gap-2 text-sm font-semibold text-slate-700">
                  <Clock3 size={15} className="text-slate-400" />
                  {formatTime(trip.scheduled_at)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Started</p>
                <p className="mt-0.5 text-sm font-semibold text-slate-700">
                  {trip.started_at ? new Date(trip.started_at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'}
                </p>
              </div>
            </div>

            <div className="flex items-stretch gap-3">
              <div className="flex w-7 shrink-0 flex-col items-center py-0.5">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-100 text-emerald-700"><MapPin size={14} /></span>
                <span className="my-0.5 w-px flex-1 border-l-2 border-dashed border-slate-200" />
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-rose-100 text-rose-600"><Navigation size={13} /></span>
              </div>
              <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Pickup</p>
                  <p className="mt-0.5 text-sm font-semibold leading-snug text-slate-900">{trip.pickup_address}</p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Drop-off</p>
                  <p className="mt-0.5 text-sm font-semibold leading-snug text-slate-900">{trip.dropoff_address}</p>
                </div>
              </div>
            </div>

            {(trip.passenger_name || trip.passenger_phone) && (
              <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3 text-sm text-slate-600">
                <UserRound size={16} className="text-slate-400" />
                <span>{trip.passenger_name}{trip.passenger_phone ? ` · ${trip.passenger_phone}` : ''}</span>
              </div>
            )}
          </div>

        <div className="mt-4 rounded-3xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
          <p className="mb-3 text-center text-xs font-bold uppercase tracking-[0.16em] text-slate-400">Update booking status</p>
          <div className="grid grid-cols-2 gap-3">
            {milestones.map((milestone) => (
              <Button
                key={milestone.label}
                variant={milestone.done ? 'success' : milestone.active ? 'primary' : 'secondary'}
                className="min-h-[60px] flex-col gap-0.5 px-2"
                disabled={!milestone.active}
                onClick={milestone.onClick}
              >
                <span className="flex items-center gap-1.5">
                  {milestone.done ? <Check size={16} /> : milestone.active ? <Play size={14} /> : null}
                  {milestone.label}
                </span>
                {milestone.detail && <span className="text-[11px] font-normal opacity-75">{milestone.detail}</span>}
              </Button>
            ))}
          </div>
          <div className="mt-3 flex justify-center">
            <Button
              variant={stage === 'pob' ? 'primary' : 'secondary'}
              className="min-h-[52px] w-2/3 max-w-xs"
              disabled={stage !== 'pob'}
              onClick={onComplete}
            >
              <Check size={16} /> Booking Complete
            </Button>
          </div>
          {error && <p role="alert" className="mt-3 text-center text-sm text-rose-600">{error}</p>}
        </div>
        </div>
      </main>
    </section>
  );
}
