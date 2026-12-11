import { useEffect, useState, useRef, useCallback } from 'react';
import { MapPin, Navigation, Play, Check, X, Clock, MessageSquare, Route, AlertCircle, Power, PowerOff } from 'lucide-react';
import { data } from '@/lib/data';
import { Card, Button, Badge, Spinner, Modal } from '@/components/ui';
import { LiveMap } from '@/components/LiveMap';
import { TRIP_STATUS_STYLES, classNames, elapsedLabel } from '@/lib/helpers';
import { useAuth } from '@/lib/auth';
import type { Trip, TripEvent, Availability } from '@/lib/types';
import { DriverActiveTrip, type DriverTripStage } from '@/screens/driver/DriverActiveTrip';
import { requestCurrentPosition } from '@/lib/geolocation';

export function DriverDashboard({ onNavigate }: { onNavigate: (t: 'trips' | 'messages' | 'history') => void }) {
  const { profile, driver, session, refreshProfile } = useAuth();
  const [trips, setTrips] = useState<Trip[]>([]);
  const [loading, setLoading] = useState(true);
  const [elapsed, setElapsed] = useState('00:00');
  const [showEndConfirm, setShowEndConfirm] = useState(false);
  const [rejectTrip, setRejectTrip] = useState<Trip | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [tripStages, setTripStages] = useState<Record<string, DriverTripStage>>({});
  const [tripActionError, setTripActionError] = useState<string | null>(null);
  const [currentLocation, setCurrentLocation] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);
  const [startingTripId, setStartingTripId] = useState<string | null>(null);
  const watchRef = useRef<number | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const approved = profile?.status === 'approved' || profile?.status === 'active';

  async function loadTrips() {
    if (!driver) return;
    const { data: rows } = await data.from('trips').select('*').eq('driver_id', driver.id).order('created_at', { ascending: false }).limit(10);
    setTrips((rows as Trip[]) ?? []);
    setLoading(false);
  }
  useEffect(() => { loadTrips(); }, [driver]);

  // realtime
  useEffect(() => {
    if (!driver) return;
    const ch = data.channel('driver-trips').on('postgres_changes',
      { event: '*', schema: 'public', table: 'trips', filter: `driver_id=eq.${driver.id}` },
      () => loadTrips()
    ).subscribe();
    return () => { data.removeChannel(ch); };
  }, [driver]);

  const activeTrip = trips.find((t) => t.status === 'in_progress');
  const activeTripId = activeTrip?.id;
  const nextTrip = trips.find((t) => t.status === 'assigned' || t.status === 'accepted');
  const activeStage = activeTrip ? tripStages[activeTrip.id] ?? 'not_started' : 'not_started';

  useEffect(() => {
    let cancelled = false;
    if (!activeTripId) return;
    data.from('trip_events').select('*').eq('trip_id', activeTripId).order('created_at', { ascending: false }).then(({ data: events, error }) => {
      if (cancelled) return;
      if (error) {
        setTripActionError(error.message);
        return;
      }
      const eventTypes = (events as TripEvent[]).map((event) => event.type);
      setTripStages((current) => ({
        ...current,
        [activeTripId]: eventTypes.includes('pob') ? 'pob' : eventTypes.includes('way_to_pickup') ? 'way_to_pickup' : 'not_started',
      }));
      setTripActionError(null);
    });
    return () => { cancelled = true; };
  }, [activeTripId]);

  // elapsed timer
  useEffect(() => {
    if (activeTrip?.started_at) {
      setElapsed(elapsedLabel(activeTrip.started_at));
      intervalRef.current = setInterval(() => setElapsed(elapsedLabel(activeTrip.started_at)), 1000);
    } else {
      setElapsed('00:00');
    }
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [activeTrip?.started_at]);

  // live location tracking
  const updateLocation = useCallback(async (lat: number, lng: number, speed?: number, heading?: number, accuracy = 0, tripId?: string) => {
    if (!driver) return;
    setCurrentLocation({ lat, lng, accuracy });
    const isOnTrip = !!(tripId ?? activeTrip?.id);
    await data.from('drivers').update({
      last_lat: lat, last_lng: lng, last_seen_at: new Date().toISOString(),
      availability: (isOnTrip ? 'on_trip' : 'online') as Availability,
    }).eq('id', driver.id);
    await data.from('profiles').update({ last_lat: lat, last_lng: lng, last_seen_at: new Date().toISOString() }).eq('id', driver.user_id);
    if (driver) {
      await data.from('location_points').insert({
        driver_id: driver.id, trip_id: tripId ?? activeTrip?.id ?? null,
        lat, lng, speed: speed ?? null, heading: heading ?? null,
      });
    }
  }, [driver, activeTrip]);

  const startWatch = useCallback(() => {
    if (watchRef.current !== null) return;
    if (!navigator.geolocation) { setGpsError('Geolocation not supported'); return; }
    watchRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        setGpsError(null);
        updateLocation(pos.coords.latitude, pos.coords.longitude, pos.coords.speed ?? undefined, pos.coords.heading ?? undefined, pos.coords.accuracy);
      },
      (err) => setGpsError(err.message === 'User denied Geolocation' ? 'Location permission denied' : err.message),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    );
  }, [updateLocation]);

  const stopWatch = useCallback(async () => {
    if (watchRef.current !== null) { navigator.geolocation.clearWatch(watchRef.current); watchRef.current = null; }
    if (driver) {
      await data.from('drivers').update({ availability: 'offline' }).eq('id', driver.id);
      refreshProfile();
    }
  }, [driver, refreshProfile]);

  // Tracking starts only for an active trip. Going online does not activate GPS.
  useEffect(() => {
    if (approved && driver && activeTripId) { startWatch(); }
    return () => { if (watchRef.current !== null) { navigator.geolocation.clearWatch(watchRef.current); watchRef.current = null; } };
  }, [approved, driver, activeTripId, startWatch]);

  async function acceptTrip(t: Trip) {
    await data.from('trips').update({ status: 'accepted' }).eq('id', t.id);
    await data.from('trip_events').insert({ trip_id: t.id, type: 'accepted', actor_id: session?.user.id });
    loadTrips();
  }
  async function rejectTripDb(t: Trip, reason: string) {
    await data.from('trips').update({ status: 'rejected', reject_reason: reason }).eq('id', t.id);
    await data.from('trip_events').insert({ trip_id: t.id, type: 'rejected', actor_id: session?.user.id });
    setRejectTrip(null); setRejectReason(''); loadTrips();
  }
  async function startJourney(t: Trip) {
    if (startingTripId) return;
    setStartingTripId(t.id);
    setGpsError(null);
    setTripActionError(null);
    try {
      const position = await requestCurrentPosition();
      await data.from('trips').update({ status: 'in_progress', started_at: new Date().toISOString() }).eq('id', t.id);
      await data.from('trip_events').insert({ trip_id: t.id, type: 'started', actor_id: session?.user.id });
      await updateLocation(position.lat, position.lng, position.speed ?? undefined, position.heading ?? undefined, position.accuracy, t.id);
      startWatch();
      await loadTrips();
    } catch (error) {
      setGpsError(error instanceof Error ? error.message : 'Unable to access your location.');
    } finally {
      setStartingTripId(null);
    }
  }
  async function updateTripStage(t: Trip, stage: DriverTripStage) {
    const { error } = await data.from('trip_events').insert({ trip_id: t.id, type: stage, actor_id: session?.user.id });
    if (error) {
      setTripActionError(error.message);
      return;
    }
    setTripStages((current) => ({ ...current, [t.id]: stage }));
    setTripActionError(null);
  }
  async function endJourney(t: Trip) {
    const { error } = await data.rpc('end_trip', { p_trip_id: t.id, p_actor: session?.user.id ?? null });
    if (error) {
      setTripActionError(error.message);
      return;
    }
    setShowEndConfirm(false);
    setTripActionError(null);
    loadTrips();
  }
  async function goOnline() {
    if (!driver) return;
    await data.from('drivers').update({ availability: 'online' }).eq('id', driver.id);
    refreshProfile();
  }
  async function goOffline() { stopWatch(); }

  if (loading) return <div className="flex justify-center py-20"><Spinner className="h-8 w-8" /></div>;

  if (!approved) {
    return (
      <Card className="p-8 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-500"><Clock size={28} /></div>
        <h2 className="text-lg font-semibold text-slate-900">Awaiting Approval</h2>
        <p className="mt-2 text-sm text-slate-500">Your account is pending admin approval. You'll be able to receive trips once approved.</p>
        <Badge className="mt-4 bg-amber-100 text-amber-700 border-amber-200">Status: {profile?.status}</Badge>
      </Card>
    );
  }

  if (activeTrip) {
    return (
      <>
        <DriverActiveTrip
          trip={activeTrip}
          driverLocation={currentLocation ?? (
            driver?.last_lat != null && driver.last_lng != null
              ? { lat: driver.last_lat, lng: driver.last_lng, accuracy: 0 }
              : null
          )}
          elapsed={elapsed}
          stage={activeStage}
          error={tripActionError}
          gpsError={gpsError}
          onRetryLocation={startWatch}
          onWayToPickup={() => updateTripStage(activeTrip, 'way_to_pickup')}
          onPob={() => updateTripStage(activeTrip, 'pob')}
          onComplete={() => setShowEndConfirm(true)}
        />
        <Modal open={showEndConfirm} onClose={() => setShowEndConfirm(false)} title="Complete booking?">
          <p className="text-sm text-slate-600">This will mark the booking complete and save the journey duration.</p>
          {tripActionError && <p role="alert" className="mt-3 text-sm text-rose-600">{tripActionError}</p>}
          <div className="mt-4 flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={() => setShowEndConfirm(false)}>Cancel</Button>
            <Button variant="success" className="flex-1" onClick={() => endJourney(activeTrip)}><Check size={16} /> Booking Complete</Button>
          </div>
        </Modal>
      </>
    );
  }

  const myMarker = driver?.last_lat != null && driver.last_lng != null ? [{
    id: 'me', lat: driver.last_lat, lng: driver.last_lng, label: 'You', color: '#0ea5e9',
  }] : [];

  return (
    <div className="space-y-4">
      {/* GPS banner */}
      {gpsError && (
        <div className="flex items-center gap-2 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertCircle size={18} className="shrink-0" />
          <span>Location is required to start a trip. {gpsError}</span>
        </div>
      )}

      {/* Status toggle */}
      <Card className="p-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className={classNames('h-3 w-3 rounded-full', activeTrip ? 'bg-sky-500' : driver?.availability === 'online' ? 'bg-emerald-500' : 'bg-zinc-300')} />
          <div>
            <p className="text-sm font-semibold text-slate-900">
              {activeTrip ? 'On Trip' : driver?.availability === 'online' ? 'Online' : 'Offline'}
            </p>
            <p className="text-xs text-slate-400">{activeTrip ? 'Journey in progress' : driver?.availability === 'online' ? 'Available for trips' : 'Not available for trips'}</p>
          </div>
        </div>
        {driver?.availability === 'offline' ?
          <Button size="sm" variant="success" onClick={goOnline}><Power size={14} /> Go Online</Button> :
          <Button size="sm" variant="secondary" onClick={goOffline}><PowerOff size={14} /> Go Offline</Button>
        }
      </Card>

      {/* Next trip */}
      {!activeTrip && nextTrip && (
        <Card className="p-4">
          <div className="flex items-center justify-between mb-3">
            <p className="text-xs font-medium text-slate-400 uppercase tracking-wide">Next Trip</p>
            <Badge className={TRIP_STATUS_STYLES[nextTrip.status]}>{nextTrip.status}</Badge>
          </div>
          <div className="space-y-2">
            <div className="flex items-start gap-2.5">
              <div className="mt-0.5 flex h-7 w-7 items-center justify-center rounded-full bg-emerald-100 text-emerald-600"><MapPin size={14} /></div>
              <div><p className="text-xs text-slate-400">Pickup</p><p className="text-sm font-medium text-slate-800">{nextTrip.pickup_address}</p></div>
            </div>
            <div className="flex items-start gap-2.5">
              <div className="mt-0.5 flex h-7 w-7 items-center justify-center rounded-full bg-rose-100 text-rose-600"><Navigation size={14} /></div>
              <div><p className="text-xs text-slate-400">Drop-off</p><p className="text-sm font-medium text-slate-800">{nextTrip.dropoff_address}</p></div>
            </div>
            {nextTrip.passenger_name && <p className="text-xs text-slate-500">Passenger: {nextTrip.passenger_name} {nextTrip.passenger_phone && `· ${nextTrip.passenger_phone}`}</p>}
            {nextTrip.scheduled_at && <p className="text-xs text-slate-500 flex items-center gap-1"><Clock size={12} /> {new Date(nextTrip.scheduled_at).toLocaleString([], { hour: '2-digit', minute: '2-digit', month: 'short', day: 'numeric' })}</p>}
            {nextTrip.notes && <p className="text-xs text-slate-500 bg-slate-50 rounded-lg px-2.5 py-1.5">{nextTrip.notes}</p>}
          </div>
          <div className="mt-4 flex gap-2">
            {nextTrip.status === 'assigned' && (
              <>
                <Button variant="success" className="flex-1" onClick={() => acceptTrip(nextTrip)}><Check size={16} /> Accept</Button>
                <Button variant="danger" onClick={() => setRejectTrip(nextTrip)}><X size={16} /></Button>
              </>
            )}
            {nextTrip.status === 'accepted' && (
              <Button className="flex-1" disabled={startingTripId === nextTrip.id} onClick={() => startJourney(nextTrip)}>
                <Play size={16} /> {startingTripId === nextTrip.id ? 'Getting location…' : 'Start Journey'}
              </Button>
            )}
          </div>
        </Card>
      )}

      {/* My map */}
      {myMarker.length > 0 && !activeTrip && (
        <Card className="p-4">
          <h3 className="mb-2 text-sm font-semibold text-slate-900">Your Location</h3>
          <LiveMap markers={myMarker} className="h-48 w-full" />
        </Card>
      )}

      {/* Shortcuts */}
      <div className="grid grid-cols-3 gap-2.5">
        <Shortcut icon={<Route size={20} />} label="My Trips" onClick={() => onNavigate('trips')} />
        <Shortcut icon={<MessageSquare size={20} />} label="Messages" onClick={() => onNavigate('messages')} />
        <Shortcut icon={<Clock size={20} />} label="History" onClick={() => onNavigate('history')} />
      </div>

      <Modal open={!!rejectTrip} onClose={() => setRejectTrip(null)} title="Reject Trip">
        <p className="mb-3 text-sm text-slate-600">Please provide a reason for rejecting this trip.</p>
        <textarea className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm" rows={3} value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="e.g. Vehicle breakdown" />
        <div className="mt-4 flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={() => setRejectTrip(null)}>Cancel</Button>
          <Button variant="danger" className="flex-1" disabled={!rejectReason.trim()} onClick={() => rejectTrip && rejectTripDb(rejectTrip, rejectReason.trim())}>Reject</Button>
        </div>
      </Modal>
    </div>
  );
}

function Shortcut({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex flex-col items-center gap-1.5 rounded-2xl border border-slate-200 bg-white py-4 text-slate-600 hover:bg-slate-50 transition-colors">
      {icon}<span className="text-xs font-medium">{label}</span>
    </button>
  );
}
