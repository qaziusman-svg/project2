import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, ChevronDown, ChevronUp, Clock3, MapPin, Navigation, Radio } from 'lucide-react';
import { LiveMap } from '@/components/LiveMap';
import { Button, Card, Spinner } from '@/components/ui';
import { elapsedLabel, formatTime } from '@/lib/helpers';
import { data } from '@/lib/data';
import { requestCurrentPosition } from '@/lib/geolocation';

type TripStage = 'not_started' | 'way_to_pickup' | 'pob';
type DriverShareTrip = {
  trip_id: string;
  pickup_address: string;
  pickup_lat: number | null;
  pickup_lng: number | null;
  dropoff_address: string;
  dropoff_lat: number | null;
  dropoff_lng: number | null;
  scheduled_at: string | null;
  status: string;
  passenger_name: string | null;
  started_at: string | null;
  ended_at: string | null;
  duration_seconds: number | null;
  stage: TripStage;
  way_to_pickup_at: string | null;
  pob_at: string | null;
};

interface DriverLocation {
  lat: number;
  lng: number;
  accuracy: number;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function durationLabel(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;
  const clock = `${String(minutes).padStart(2, '0')}:${String(remainingSeconds).padStart(2, '0')}`;
  return hours > 0 ? `${hours}:${clock}` : clock;
}

export function DriverLocationShare({ token }: { token: string }) {
  const [trip, setTrip] = useState<DriverShareTrip | null>(null);
  const [loading, setLoading] = useState(true);
  const [sharing, setSharing] = useState(false);
  const [starting, setStarting] = useState(false);
  const [locationRequestInProgress, setLocationRequestInProgress] = useState(false);
  const [stageUpdating, setStageUpdating] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [locationWarning, setLocationWarning] = useState<string | null>(null);
  const [lastSharedAt, setLastSharedAt] = useState<string | null>(null);
  const [currentLocation, setCurrentLocation] = useState<DriverLocation | null>(null);
  const [elapsed, setElapsed] = useState('00:00');
  const [tripPanelMinimized, setTripPanelMinimized] = useState(false);
  const watchId = useRef<number | null>(null);
  const validToken = UUID_PATTERN.test(token);

  useEffect(() => {
    let active = true;
    async function loadTrip() {
      const { data: result, error: loadError } = await data.rpc('get_driver_share_trip', { p_token: token });
      if (!active) return;
      if (loadError) {
        setError(loadError.message);
      } else {
        const rows = result as DriverShareTrip[] | null;
        setTrip(rows?.[0] ?? null);
      }
      setLoading(false);
    }

    if (!validToken) {
      setLoading(false);
    } else {
      void loadTrip();
    }
    return () => {
      active = false;
      if (watchId.current !== null) navigator.geolocation?.clearWatch(watchId.current);
    };
  }, [token, validToken]);

  const startSharing = useCallback(() => {
    if (watchId.current !== null) return;
    if (!navigator.geolocation) {
      setError('This browser does not support location sharing.');
      return;
    }
    setError(null);
    setLocationWarning(null);
    setLastSharedAt(null);
    setSharing(true);
    watchId.current = navigator.geolocation.watchPosition(
      async ({ coords }) => {
        const location = { lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy };
        setCurrentLocation(location);
        const { error: saveError } = await data.rpc('share_driver_location', {
          p_token: token,
          p_latitude: coords.latitude,
          p_longitude: coords.longitude,
          p_accuracy: coords.accuracy,
          p_speed: coords.speed,
          p_heading: coords.heading,
        });
        if (saveError) {
          setError(saveError.message);
          return;
        }
        setError(null);
        setLocationWarning(null);
        setLastSharedAt(new Date().toISOString());
        setSharing(true);
      },
      (locationError) => {
        if (locationError.code === GeolocationPositionError.PERMISSION_DENIED) {
          setError('Location permission was denied. Allow location access in your browser and retry.');
          if (watchId.current !== null) {
            navigator.geolocation?.clearWatch(watchId.current);
            watchId.current = null;
          }
          setSharing(false);
          return;
        }

        setLocationWarning(
          locationError.code === GeolocationPositionError.TIMEOUT
            ? 'GPS is taking longer to get a fix. Sharing stays active and will retry; the last position remains available.'
            : 'GPS is temporarily unavailable. Sharing stays active and will update when a new fix is available.',
        );
        if (locationError.code === GeolocationPositionError.POSITION_UNAVAILABLE) {
          setError(null);
        }
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 60000 },
    );
  }, [token]);

  useEffect(() => {
    if (trip?.status === 'in_progress' && validToken) startSharing();
  }, [trip?.status, validToken, startSharing]);

  useEffect(() => {
    if (trip?.status !== 'in_progress' || !trip.started_at) {
      setElapsed(trip?.duration_seconds != null ? durationLabel(trip.duration_seconds) : '00:00');
      return;
    }
    const updateElapsed = () => setElapsed(elapsedLabel(trip.started_at));
    updateElapsed();
    const interval = window.setInterval(updateElapsed, 1000);
    return () => window.clearInterval(interval);
  }, [trip?.status, trip?.started_at, trip?.duration_seconds]);

  async function startTrip() {
    if (!trip || starting) return;
    setStarting(true);
    setLocationRequestInProgress(true);
    setError(null);
    try {
      const position = await requestCurrentPosition();
      setCurrentLocation({
        lat: position.lat,
        lng: position.lng,
        accuracy: position.accuracy,
      });
      const { data: result, error: startError } = await data.rpc('start_driver_trip', { p_token: token });
      if (startError) throw startError;
      const started = result as { started_at: string } | null;
      setTrip({ ...trip, status: 'in_progress', started_at: started?.started_at ?? new Date().toISOString() });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start this trip.');
    } finally {
      setStarting(false);
      setLocationRequestInProgress(false);
    }
  }

  async function updateStage(nextStage: Exclude<TripStage, 'not_started'>) {
    if (!trip || stageUpdating) return;
    setStageUpdating(true);
    setError(null);
    try {
      const { data: result, error: stageError } = await data.rpc('update_driver_trip_stage', {
        p_token: token,
        p_stage: nextStage,
      });
      if (stageError) throw stageError;
      const updated = result as Pick<DriverShareTrip, 'stage' | 'way_to_pickup_at' | 'pob_at'>;
      setTrip({ ...trip, ...updated });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update trip status.');
    } finally {
      setStageUpdating(false);
    }
  }

  async function completeTrip() {
    if (!trip || completing) return;
    setCompleting(true);
    setError(null);
    try {
      const { data: result, error: completeError } = await data.rpc('complete_driver_trip', { p_token: token });
      if (completeError) throw completeError;
      const completed = result as Pick<DriverShareTrip, 'ended_at' | 'duration_seconds'>;
      setTrip({ ...trip, ...completed, status: 'completed' });
      if (watchId.current !== null) {
        navigator.geolocation?.clearWatch(watchId.current);
        watchId.current = null;
      }
      setSharing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete this trip.');
    } finally {
      setCompleting(false);
    }
  }

  const markers = [
    ...(trip?.pickup_lat != null && trip.pickup_lng != null ? [{
      id: 'pickup', lat: trip.pickup_lat, lng: trip.pickup_lng, label: 'Pickup', sublabel: trip.pickup_address, color: '#10b981', icon: 'pickup' as const,
    }] : []),
    ...(trip?.dropoff_lat != null && trip.dropoff_lng != null ? [{
      id: 'dropoff', lat: trip.dropoff_lat, lng: trip.dropoff_lng, label: 'Drop-off', sublabel: trip.dropoff_address, color: '#f43f5e', icon: 'dropoff' as const,
    }] : []),
    ...(currentLocation ? [{
      id: 'driver', ...currentLocation, label: 'You', sublabel: `GPS accuracy ±${Math.round(currentLocation.accuracy)} m`, color: '#0ea5e9', icon: 'minibus' as const,
    }] : []),
  ];

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center bg-slate-100"><Spinner className="h-8 w-8" /></div>;
  }

  if (!validToken || (!trip && !error) || (error && !trip)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
        <Card className="max-w-md p-6 text-center">
          <p className="font-medium text-slate-900">{error && validToken ? 'Unable to load trip' : 'Tracking link unavailable'}</p>
          <p className="mt-1 text-sm text-slate-500">{error && validToken ? error : 'Ask the administrator for an active trip link.'}</p>
        </Card>
      </div>
    );
  }

  if (!trip) return null;

  const isInProgress = trip.status === 'in_progress';
  const isCompleted = trip.status === 'completed';
  const milestones = [
    { id: 'way_to_pickup' as const, label: 'Way to pickup', done: trip.stage !== 'not_started', active: trip.stage === 'not_started', time: trip.way_to_pickup_at },
    { id: 'pob' as const, label: 'POB', done: trip.stage === 'pob', active: trip.stage === 'way_to_pickup', time: trip.pob_at },
    { id: 'completed' as const, label: 'Completed', done: isCompleted, active: trip.stage === 'pob' && !isCompleted, time: trip.ended_at },
  ];

  return (
    <div className="fixed inset-0 overflow-hidden bg-slate-100 text-slate-900">
      <LiveMap markers={markers} followFocus={false} className="absolute inset-0 h-full w-full rounded-none" />

      <header className="absolute left-4 right-4 top-[max(1rem,env(safe-area-inset-top))] z-[500] flex items-center justify-between">
        <div className="flex items-center gap-2.5 rounded-2xl bg-white/95 px-3 py-2 shadow-lg backdrop-blur">
          <img src="/kingdomride.jpg" alt="Kingdomride" className="h-9 w-14 rounded-xl bg-white object-contain" />
          <div>
            <p className="text-sm font-bold text-slate-900">Kingdomride</p>
            <p className="text-[11px] text-slate-500">Driver trip</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-2 text-xs font-semibold text-slate-700 shadow-lg backdrop-blur">
          <span className={`h-2 w-2 rounded-full ${sharing && !locationWarning ? 'bg-emerald-500' : isInProgress ? 'bg-amber-400' : 'bg-slate-300'}`} />
          {isCompleted ? 'Trip complete' : locationWarning ? 'GPS reconnecting' : sharing ? 'Location sharing' : isInProgress ? 'Waiting for GPS' : 'Ready to start'}
        </div>
      </header>

      {!markers.length && (
        <div className="absolute left-1/2 top-1/2 z-[400] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/90 px-4 py-2 text-xs font-medium text-slate-600 shadow">
          Map will center when trip locations are available
        </div>
      )}

      <section className="absolute inset-x-0 bottom-0 z-[500] px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
        <div className={`mx-auto max-w-2xl overflow-y-auto border border-white/80 bg-white shadow-[0_-12px_40px_rgba(15,23,42,0.18)] transition-all ${
          tripPanelMinimized
            ? 'max-h-[132px] rounded-2xl p-3 sm:p-4'
            : 'max-h-[76vh] rounded-t-[2rem] rounded-b-3xl p-5 sm:rounded-[2rem] sm:p-6'
        }`}>
          <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-slate-200 sm:hidden" />
          <div className="mb-4 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">{isCompleted ? 'Trip completed' : isInProgress ? 'Trip in progress' : 'Your next trip'}</p>
              <h1 className="mt-1 text-lg font-bold tracking-tight text-slate-900">{trip.passenger_name ? `Trip for ${trip.passenger_name}` : 'Trip details'}</h1>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {(isInProgress || isCompleted) && (
                <div className="rounded-2xl bg-slate-50 px-3 py-2 text-right">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Trip time</p>
                  <p className="font-mono text-lg font-bold tabular-nums text-slate-900">{elapsed}</p>
                </div>
              )}
              <button
                type="button"
                onClick={() => setTripPanelMinimized((current) => !current)}
                aria-label={tripPanelMinimized ? 'Expand trip details' : 'Minimize trip details'}
                aria-expanded={!tripPanelMinimized}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition-colors hover:bg-slate-200 hover:text-slate-700"
              >
                {tripPanelMinimized ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
              </button>
            </div>
          </div>

          {tripPanelMinimized && (
            <div className="flex items-center gap-2 overflow-hidden text-xs text-slate-600">
              <MapPin size={14} className="shrink-0 text-emerald-600" />
              <span className="truncate">{trip.pickup_address}</span>
              <span className="text-slate-300">→</span>
              <Navigation size={14} className="shrink-0 text-rose-500" />
              <span className="truncate">{trip.dropoff_address}</span>
            </div>
          )}

          <div className={tripPanelMinimized ? 'hidden' : 'grid grid-cols-[1fr_auto] gap-x-3 gap-y-3'}>
            <div className="flex min-w-0 gap-3">
              <div className="flex w-6 shrink-0 flex-col items-center">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-100 text-emerald-700"><MapPin size={14} /></span>
                <span className="my-1 w-px flex-1 border-l-2 border-dashed border-slate-200" />
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-rose-100 text-rose-600"><Navigation size={13} /></span>
              </div>
              <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Pickup location</p>
                  <p className="mt-0.5 text-sm font-semibold leading-snug text-slate-900">{trip.pickup_address}</p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Drop-off location</p>
                  <p className="mt-0.5 text-sm font-semibold leading-snug text-slate-900">{trip.dropoff_address}</p>
                </div>
              </div>
            </div>
            <div className="flex flex-col items-end justify-between gap-3 text-right">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Pickup time</p>
                <p className="mt-0.5 flex items-center justify-end gap-1.5 text-sm font-semibold text-slate-800">
                  <Clock3 size={14} className="text-slate-400" />{formatTime(trip.scheduled_at)}
                </p>
              </div>
              {trip.started_at && (
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Started</p>
                  <p className="mt-0.5 text-xs font-medium text-slate-700">{formatTime(trip.started_at)}</p>
                </div>
              )}
              {trip.pob_at && (
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Picked up</p>
                  <p className="mt-0.5 text-xs font-medium text-slate-700">{formatTime(trip.pob_at)}</p>
                </div>
              )}
            </div>
          </div>

          {!tripPanelMinimized && (isInProgress || isCompleted) && (
            <div className="mt-5 grid grid-cols-3 gap-2">
              {milestones.map((milestone) => (
                <Button
                  key={milestone.id}
                  variant={milestone.done ? 'success' : milestone.active ? 'primary' : 'secondary'}
                  className="min-h-[58px] flex-col gap-1 px-2 text-xs"
                  disabled={isCompleted || !milestone.active || stageUpdating || completing}
                  onClick={() => {
                    if (milestone.id === 'way_to_pickup' || milestone.id === 'pob') void updateStage(milestone.id);
                    else void completeTrip();
                  }}
                >
                  <span className="flex items-center gap-1">
                    {milestone.done ? <Check size={14} /> : null}
                    {milestone.label}
                  </span>
                  {milestone.time && <span className="text-[10px] font-normal opacity-75">{new Date(milestone.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>}
                </Button>
              ))}
            </div>
          )}

          {!tripPanelMinimized && isCompleted && (
            <div className="mt-4 grid grid-cols-2 gap-3 rounded-2xl bg-emerald-50 p-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">Completed at</p>
                <p className="mt-0.5 text-sm font-semibold text-emerald-900">{formatTime(trip.ended_at)}</p>
              </div>
              <div className="text-right">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">Total trip time</p>
                <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-emerald-900">{elapsed}</p>
              </div>
            </div>
          )}

          {!tripPanelMinimized && !isInProgress && !isCompleted && (
            <Button className="mt-5 min-h-12 w-full" onClick={startTrip} disabled={starting || locationRequestInProgress}>
              {locationRequestInProgress ? 'Getting location…' : starting ? 'Starting trip…' : error ? 'Retry location and start trip' : 'Start trip'}
            </Button>
          )}

          {!tripPanelMinimized && error && (
            <div role="alert" className="mt-4 flex items-center gap-2 rounded-xl bg-rose-50 px-3 py-2.5 text-sm text-rose-700">
              <AlertCircle size={16} className="shrink-0" />
              <span className="min-w-0 flex-1">{error}</span>
              {isInProgress && !sharing && <Button size="sm" variant="secondary" onClick={startSharing}>Retry GPS</Button>}
            </div>
          )}

          {!tripPanelMinimized && isInProgress && (
            <div role="status" className="mt-4 space-y-1 text-center text-xs font-medium text-slate-500">
              <p className="flex items-center justify-center gap-1.5">
                <Radio size={14} className={sharing && !locationWarning ? 'text-emerald-600' : 'text-amber-500'} />
                {lastSharedAt ? `Location updated ${new Date(lastSharedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : sharing ? 'Waiting for a high-accuracy GPS fix…' : 'Location sharing is paused'}
              </p>
              {currentLocation && <p>Estimated GPS accuracy: ±{Math.round(currentLocation.accuracy)} m</p>}
              {locationWarning && <p className="font-normal text-amber-700">{locationWarning}</p>}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
