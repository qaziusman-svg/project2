import { useEffect, useRef, useState } from 'react';
import { Bell, MapPin, Navigation, Radio } from 'lucide-react';
import { LiveMap } from '@/components/LiveMap';
import { Card, Spinner } from '@/components/ui';
import { data } from '@/lib/data';
import { formatTime } from '@/lib/helpers';

interface SharedTripLocation {
  pickup_address: string;
  pickup_lat: number | null;
  pickup_lng: number | null;
  dropoff_address: string;
  dropoff_lat: number | null;
  dropoff_lng: number | null;
  status: string;
  latitude: number | null;
  longitude: number | null;
  recorded_at: string | null;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PICKUP_ALERT_DISTANCE_METERS = 500;
const MAX_LOCATION_AGE_MS = 60_000;

function distanceInMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const latitudeDelta = radians(lat2 - lat1);
  const longitudeDelta = radians(lng2 - lng1);
  const rawA = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(longitudeDelta / 2) ** 2;
  const a = Math.min(1, Math.max(0, rawA));
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function ClientTracking({ token }: { token: string }) {
  const [trip, setTrip] = useState<SharedTripLocation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notificationError, setNotificationError] = useState<string | null>(null);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | 'unsupported'>(
    () => typeof Notification === 'undefined' ? 'unsupported' : Notification.permission,
  );
  const notificationSent = useRef(false);
  const validToken = UUID_PATTERN.test(token);

  useEffect(() => {
    if (!validToken) {
      setLoading(false);
      return;
    }

    let active = true;
    async function loadLocation() {
      const { data: result, error: loadError } = await data.rpc('get_shared_trip_location', { p_token: token });
      if (!active) return;
      if (loadError) {
        setError(loadError.message);
      } else {
        const rows = result as SharedTripLocation[] | null;
        setTrip(rows?.[0] ?? null);
        setError(null);
      }
      setLoading(false);
    }

    void loadLocation();
    const interval = window.setInterval(() => void loadLocation(), 10000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [token, validToken]);

  const markers = [
    ...(trip?.pickup_lat != null && trip.pickup_lng != null ? [{
      id: 'pickup', lat: trip.pickup_lat, lng: trip.pickup_lng, label: 'Pickup', sublabel: trip.pickup_address, color: '#10b981', icon: 'pickup' as const,
    }] : []),
    ...(trip?.dropoff_lat != null && trip.dropoff_lng != null ? [{
      id: 'dropoff', lat: trip.dropoff_lat, lng: trip.dropoff_lng, label: 'Drop-off', sublabel: trip.dropoff_address, color: '#f43f5e', icon: 'dropoff' as const,
    }] : []),
    ...(trip?.latitude != null && trip.longitude != null ? [{
      id: 'driver', lat: trip.latitude, lng: trip.longitude, label: 'Driver', color: '#0ea5e9', icon: 'minibus' as const,
    }] : []),
  ];
  const hasLocation = trip?.latitude != null && trip.longitude != null;
  const locationAge = trip?.recorded_at ? Date.now() - Date.parse(trip.recorded_at) : Number.POSITIVE_INFINITY;
  const locationIsFresh = locationAge >= -30_000 && locationAge <= MAX_LOCATION_AGE_MS;
  const isNearPickup = Boolean(
    trip?.status === 'in_progress'
    && locationIsFresh
    && trip.latitude != null
    && trip.longitude != null
    && trip.pickup_lat != null
    && trip.pickup_lng != null
    && distanceInMeters(trip.latitude, trip.longitude, trip.pickup_lat, trip.pickup_lng) <= PICKUP_ALERT_DISTANCE_METERS,
  );

  useEffect(() => {
    if (!isNearPickup || notificationPermission !== 'granted' || notificationSent.current) return;
    try {
      const notification = new Notification('Your driver is nearby', {
        body: `Your driver is within ${PICKUP_ALERT_DISTANCE_METERS} m of the pickup point.`,
      });
      notification.onclick = () => window.focus();
      notificationSent.current = true;
    } catch (notificationError) {
      setNotificationError(notificationError instanceof Error ? notificationError.message : 'Unable to display a browser notification.');
    }
  }, [isNearPickup, notificationPermission]);

  async function enableNotifications() {
    if (typeof Notification === 'undefined') return;
    try {
      setNotificationPermission(await Notification.requestPermission());
      setNotificationError(null);
    } catch (permissionError) {
      setNotificationError(permissionError instanceof Error ? permissionError.message : 'Unable to enable browser notifications.');
    }
  }

  return (
    <div className="fixed inset-0 overflow-hidden bg-slate-100">
      {markers.length > 0 && (
        <LiveMap markers={markers} focusId={hasLocation ? 'driver' : null} className="absolute inset-0 h-full w-full rounded-none" />
      )}
      <header className="absolute left-4 right-4 top-[max(1rem,env(safe-area-inset-top))] z-[500] flex items-center justify-between rounded-2xl bg-white/95 p-3 shadow-lg backdrop-blur">
        <div className="flex items-center gap-3">
          <img src="/kingdomride.jpg" alt="Kingdomride" className="h-10 w-16 rounded-xl bg-white object-contain" />
          <div>
            <p className="font-semibold text-slate-900">Kingdomride</p>
            <p className="text-xs text-slate-500">Live trip location</p>
          </div>
        </div>
        {notificationPermission === 'default' && (
          <button
            type="button"
            onClick={() => void enableNotifications()}
            className="flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200"
          >
            <Bell size={15} /> Enable alerts
          </button>
        )}
        {notificationPermission === 'granted' && (
          <span className="flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
            <Bell size={14} /> Alerts on
          </span>
        )}
      </header>

      {loading ? (
          <div className="absolute inset-0 z-[500] flex items-center justify-center"><Spinner className="h-8 w-8" /></div>
        ) : !validToken ? (
          <Card className="absolute left-4 right-4 top-1/2 z-[500] mx-auto max-w-md -translate-y-1/2 p-6 text-center">
            <p className="font-medium text-slate-900">Invalid tracking link</p>
            <p className="mt-1 text-sm text-slate-500">Check the link and try again.</p>
          </Card>
        ) : error ? (
          <Card className="absolute left-4 right-4 top-1/2 z-[500] mx-auto max-w-md -translate-y-1/2 p-6 text-center">
            <p className="font-medium text-rose-700">Unable to load trip location</p>
            <p className="mt-1 text-sm text-slate-500">{error}</p>
          </Card>
        ) : !trip ? (
          <Card className="absolute left-4 right-4 top-1/2 z-[500] mx-auto max-w-md -translate-y-1/2 p-6 text-center">
            <p className="font-medium text-slate-900">Tracking link unavailable</p>
            <p className="mt-1 text-sm text-slate-500">This trip has ended or the link has been revoked.</p>
          </Card>
        ) : (
          <>
            {!hasLocation && (
              <div className="absolute left-1/2 top-1/2 z-[400] -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-white/95 px-5 py-4 text-center shadow-lg">
                <Radio size={22} className="mx-auto mb-2 text-slate-400" />
                <p className="text-sm font-medium text-slate-700">Waiting for the driver’s location</p>
                <p className="mt-1 text-xs text-slate-500">Live updates appear when the journey starts.</p>
              </div>
            )}
            {isNearPickup && (
              <div role="alert" className="absolute left-4 right-4 top-20 z-[500] mx-auto flex max-w-lg items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/95 p-4 text-emerald-900 shadow-lg">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-100"><Bell size={19} /></div>
                <div>
                  <p className="text-sm font-bold">Your driver is nearby</p>
                  <p className="text-xs text-emerald-800">The driver is within {PICKUP_ALERT_DISTANCE_METERS} m of your pickup point.</p>
                </div>
              </div>
            )}
            <section className="absolute inset-x-0 bottom-0 z-[500] px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
              <Card className="mx-auto max-h-[58vh] max-w-2xl space-y-4 overflow-y-auto rounded-t-[2rem] rounded-b-3xl border border-white/80 bg-white/95 p-5 shadow-[0_-12px_40px_rgba(15,23,42,0.18)] backdrop-blur sm:rounded-[2rem] sm:p-6">
              <div className="flex items-center justify-between">
                <h1 className="text-base font-semibold text-slate-900">Trip status</h1>
                <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-medium capitalize text-sky-700">{trip.status.replace('_', ' ')}</span>
              </div>
              <div className="space-y-3">
                <div className="flex items-start gap-3">
                  <MapPin size={16} className="mt-0.5 shrink-0 text-emerald-500" />
                  <div><p className="text-xs text-slate-400">Pickup</p><p className="text-sm font-medium text-slate-800">{trip.pickup_address}</p></div>
                </div>
                <div className="flex items-start gap-3">
                  <Navigation size={16} className="mt-0.5 shrink-0 text-rose-500" />
                  <div><p className="text-xs text-slate-400">Drop-off</p><p className="text-sm font-medium text-slate-800">{trip.dropoff_address}</p></div>
                </div>
              </div>
              {notificationPermission === 'unsupported' && (
                <p className="text-xs text-slate-500">Pickup alerts will appear here while this page is open.</p>
              )}
              {notificationPermission === 'denied' && (
                <p className="text-xs text-slate-500">Browser alerts are blocked. You’ll still see pickup alerts here while this page is open.</p>
              )}
              {notificationError && <p role="alert" className="text-xs text-rose-600">{notificationError}</p>}
              <p className="border-t border-slate-100 pt-3 text-xs text-slate-400">
                {hasLocation ? `Last location update: ${formatTime(trip.recorded_at)}` : 'The trip stops are shown on the map. Driver location appears when the journey starts.'}
              </p>
              </Card>
            </section>
          </>
        )}
    </div>
  );
}
