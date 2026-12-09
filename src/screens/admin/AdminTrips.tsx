import { useEffect, useRef, useState } from 'react';
import { Plus, Route, MapPin, Clock, User, ArrowRight, Copy, Ban, MessageCircle } from 'lucide-react';
import { data } from '@/lib/data';
import { Card, PageHeader, Button, Badge, Modal, Input, Textarea, Select, EmptyState, Spinner } from '@/components/ui';
import { TRIP_STATUS_STYLES, VEHICLE_LABELS, formatDuration, formatTime, classNames } from '@/lib/helpers';
import { useAuth } from '@/lib/auth';
import type { DriverWithProfile, Trip, VehicleType, TripEvent } from '@/lib/types';
import { loadGoogleMapsPlaces } from '@/lib/googleMaps';

interface TripShareLink {
  id: string;
  trip_id: string;
  token: string;
  access_type: 'driver' | 'client';
  created_by: string;
  created_at: string;
  revoked_at: string | null;
}

const ADMIN_WHATSAPP_NUMBER = '+923331587982';

function shareUrl(kind: 'driver' | 'client', token: string): string {
  const path = kind === 'driver' ? '/driver/share/' : '/track/';
  return `${window.location.origin}${path}${token}`;
}

async function copyText(text: string) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Fall back to the selection-based copy path on insecure local-network origins.
    }
  }
  const input = document.createElement('textarea');
  input.value = text;
  input.setAttribute('readonly', '');
  input.style.position = 'fixed';
  input.style.left = '-9999px';
  document.body.append(input);
  input.select();
  const copied = document.execCommand('copy');
  input.remove();
  if (!copied) throw new Error('Unable to copy the tracking link from this browser.');
}

export function AdminTrips() {
  const [trips, setTrips] = useState<Trip[]>([]);
  const [drivers, setDrivers] = useState<DriverWithProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selected, setSelected] = useState<{
    trip: Trip;
    events: TripEvent[];
    shareLinks: { driver: TripShareLink | null; client: TripShareLink | null };
  } | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [shareError, setShareError] = useState<string | null>(null);
  const [shareLoading, setShareLoading] = useState(false);
  const [copied, setCopied] = useState<'driver' | 'client' | null>(null);
  const { session } = useAuth();

  async function load() {
    setLoading(true);
    const [{ data: t }, { data: d }] = await Promise.all([
      data.from('trips').select('*').order('created_at', { ascending: false }),
      data.from('drivers').select('*, profile:profiles!drivers_user_id_fkey(name,phone,email,status)').in('profile.status', ['approved', 'active']),
    ]);
    setTrips((t as Trip[]) ?? []);
    setDrivers((d as unknown as DriverWithProfile[]) ?? []);
    setLoading(false);
  }
  useEffect(() => { load();
    const ch = data.channel('admin-trips').on('postgres_changes', { event: '*', schema: 'public', table: 'trips' }, () => load()).subscribe();
    const eventChannel = data.channel('admin-trip-events')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'trip_events' }, (payload) => {
        const event = payload.new as TripEvent;
        setSelected((current) => current && current.trip.id === event.trip_id
          ? { ...current, events: [...current.events, event] }
          : current);
      }).subscribe();
    return () => { data.removeChannel(ch); data.removeChannel(eventChannel); };
  }, []);

  const filtered = trips.filter((t) => statusFilter === 'all' || t.status === statusFilter);
  const driverName = (id: string | null) => drivers.find((d) => d.id === id)?.profile?.name ?? 'Unassigned';
  const selectedDriver = selected && drivers.find((driver) => driver.id === selected.trip.driver_id);

  async function viewDetail(t: Trip) {
    setDetailError(null);
    setShareError(null);
    setCopied(null);
    const [
      { data: events, error: eventsError },
      { data: existingDriverLink, error: driverLinkError },
      { data: existingClientLink, error: clientLinkError },
    ] = await Promise.all([
      data.from('trip_events').select('*').eq('trip_id', t.id).order('created_at'),
      data.from('trip_share_links').select('*').eq('trip_id', t.id).eq('access_type', 'driver').is('revoked_at', null).maybeSingle(),
      data.from('trip_share_links').select('*').eq('trip_id', t.id).eq('access_type', 'client').is('revoked_at', null).maybeSingle(),
    ]);
    let activeDriverLink = existingDriverLink as TripShareLink | null;
    let activeClientLink = existingClientLink as TripShareLink | null;
    let trackingError = driverLinkError?.message ?? clientLinkError?.message ?? null;
    if (!trackingError && !['completed', 'cancelled', 'rejected'].includes(t.status)) {
      const newLinks: Array<{ trip_id: string; created_by: string; access_type: 'driver' | 'client' }> = [];
      if (!activeDriverLink) newLinks.push({ trip_id: t.id, created_by: session?.user.id ?? t.created_by, access_type: 'driver' });
      if (!activeClientLink) newLinks.push({ trip_id: t.id, created_by: session?.user.id ?? t.created_by, access_type: 'client' });
      if (newLinks.length) {
        const { data: generated, error: generateError } = await data.from('trip_share_links').insert(newLinks).select('*');
        if (generateError) trackingError = generateError.message;
        else {
          for (const link of (generated as TripShareLink[] | null) ?? []) {
            if (link.access_type === 'driver') activeDriverLink = link;
            else activeClientLink = link;
          }
        }
      }
    }
    setSelected({
      trip: t,
      events: (events as TripEvent[]) ?? [],
      shareLinks: { driver: activeDriverLink, client: activeClientLink },
    });
    if (eventsError) setDetailError(eventsError.message);
    if ((!activeDriverLink || !activeClientLink) && !trackingError && !['completed', 'cancelled', 'rejected'].includes(t.status)) {
      trackingError = 'Unable to generate tracking links.';
    }
    setShareError(trackingError);
  }

  async function revokeShareLink() {
    if (!selected) return;
    setShareLoading(true);
    setShareError(null);
    try {
      const { error } = await data.from('trip_share_links')
        .update({ revoked_at: new Date().toISOString() })
        .eq('trip_id', selected.trip.id)
        .is('revoked_at', null);
      if (error) throw error;
      setSelected((current) => current ? { ...current, shareLinks: { driver: null, client: null } } : current);
      setCopied(null);
    } catch (err) {
      setShareError(err instanceof Error ? err.message : 'Unable to revoke the tracking link');
    } finally {
      setShareLoading(false);
    }
  }

  async function copyShareLink(kind: 'driver' | 'client') {
    const link = selected?.shareLinks[kind];
    if (!link) return;
    setShareError(null);
    try {
      await copyText(shareUrl(kind, link.token));
      setCopied(kind);
    } catch (err) {
      setShareError(err instanceof Error ? err.message : 'Unable to copy the tracking link');
    }
  }

  function openWhatsApp(phone: string | null | undefined, message: string) {
    if (!phone) return;
    const number = phone.replace(/\D/g, '');
    window.open(`https://wa.me/${number}?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
  }

  return (
    <div className="space-y-5 max-w-5xl mx-auto">
      <PageHeader title="Trips" subtitle={`${trips.length} total trips`} action={<Button onClick={() => setShowCreate(true)}><Plus size={16} /> New Trip</Button>} />

      <div className="flex gap-2 overflow-x-auto pb-1">
        {['all', 'assigned', 'accepted', 'in_progress', 'completed', 'cancelled', 'rejected'].map((s) => (
          <button key={s} onClick={() => setStatusFilter(s)}
            className={classNames('whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium capitalize transition-all',
              statusFilter === s ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50')}>
            {s.replace('_', ' ')}
          </button>
        ))}
      </div>

      {loading ? <div className="flex justify-center py-20"><Spinner className="h-8 w-8" /></div> :
        filtered.length === 0 ? (
          <Card><EmptyState icon={<Route size={28} />} title="No trips here" subtitle="Create a trip and assign it to a driver" /></Card>
        ) : (
          <div className="space-y-2.5">
            {filtered.map((t) => (
              <Card key={t.id} className="p-4 hover:shadow-md transition-shadow cursor-pointer" >
                <button onClick={() => viewDetail(t)} className="w-full text-left">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                        <MapPin size={14} className="text-emerald-500 shrink-0" />
                        <span className="truncate">{t.pickup_address}</span>
                        <ArrowRight size={14} className="text-slate-300 shrink-0" />
                        <span className="truncate">{t.dropoff_address}</span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                        <span className="flex items-center gap-1"><User size={12} /> {driverName(t.driver_id)}</span>
                        <span className="flex items-center gap-1"><Clock size={12} /> {formatTime(t.scheduled_at)}</span>
                        {t.passenger_name && <span>Passenger: {t.passenger_name}</span>}
                        {t.duration_seconds && <span>Duration: {formatDuration(t.duration_seconds)}</span>}
                      </div>
                    </div>
                    <Badge className={TRIP_STATUS_STYLES[t.status]}>{t.status.replace('_', ' ')}</Badge>
                  </div>
                </button>
              </Card>
            ))}
          </div>
        )
      }

      {showCreate && <CreateTripModal drivers={drivers} onClose={() => setShowCreate(false)} onCreated={(trip) => { setShowCreate(false); load(); void viewDetail(trip); }} adminId={session?.user.id ?? ''} />}

      <Modal open={!!selected} onClose={() => setSelected(null)} title="Trip Details" wide>
        {selected && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <Detail label="Pickup" value={selected.trip.pickup_address} />
              <Detail label="Drop-off" value={selected.trip.dropoff_address} />
              <Detail label="Driver" value={driverName(selected.trip.driver_id)} />
              <Detail label="Passenger" value={selected.trip.passenger_name ?? '—'} />
              <Detail label="Scheduled" value={formatTime(selected.trip.scheduled_at)} />
              <Detail label="Status" value={selected.trip.status.replace('_', ' ')} />
              <Detail label="Started" value={formatTime(selected.trip.started_at)} />
              <Detail label="Ended" value={formatTime(selected.trip.ended_at)} />
              <Detail label="Duration" value={formatDuration(selected.trip.duration_seconds)} />
              <Detail label="Distance" value={selected.trip.distance_km ? `${selected.trip.distance_km} km` : '—'} />
            </div>
            {selected.trip.notes && <div className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600"><span className="text-xs text-slate-400">Notes: </span>{selected.trip.notes}</div>}
            <section className="space-y-3 border-t border-slate-100 pt-4">
              <div>
                <h4 className="text-sm font-semibold text-slate-900">Trip links</h4>
                <p className="mt-1 text-xs text-slate-500">Driver and client links use this app’s address and shared data store. In local development, open this page using the Network URL (not localhost) before copying links. Driver GPS sharing requires a trusted HTTPS connection in the browser.</p>
              </div>
              {selected.shareLinks.driver || selected.shareLinks.client ? (
                <>
                  {selected.trip.status === 'completed' || selected.trip.status === 'cancelled' || selected.trip.status === 'rejected' ? (
                    <p className="text-sm text-slate-500">This trip has ended, so the shared link no longer displays location.</p>
                  ) : (
                    <div className="space-y-3">
                      {selected.shareLinks.driver && <Input label="Driver trip link" readOnly value={shareUrl('driver', selected.shareLinks.driver.token)} />}
                      {selected.shareLinks.client && <Input label="Client view-only link" readOnly value={shareUrl('client', selected.shareLinks.client.token)} />}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {selected.trip.status !== 'completed' && selected.trip.status !== 'cancelled' && selected.trip.status !== 'rejected' && (
                      <>
                        <Button size="sm" onClick={() => copyShareLink('driver')} disabled={shareLoading || !selected.shareLinks.driver}><Copy size={14} />{copied === 'driver' ? 'Driver link copied' : 'Copy driver link'}</Button>
                        <Button size="sm" variant="secondary" onClick={() => copyShareLink('client')} disabled={shareLoading || !selected.shareLinks.client}><Copy size={14} />{copied === 'client' ? 'Client link copied' : 'Copy client link'}</Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={!selectedDriver?.profile?.phone || !selected.shareLinks.driver}
                          onClick={() => {
                            const link = selected.shareLinks.driver;
                            if (link) openWhatsApp(selectedDriver?.profile?.phone, `Please open this link to start your trip and allow location access to share your GPS: ${shareUrl('driver', link.token)}`);
                          }}
                        >
                          <MessageCircle size={14} />WhatsApp driver link
                        </Button>
                      </>
                    )}
                    {(selected.shareLinks.driver || selected.shareLinks.client) && (
                      <Button size="sm" variant="secondary" onClick={revokeShareLink} disabled={shareLoading}><Ban size={14} />Revoke links</Button>
                    )}
                  </div>
                  {selected.shareLinks.client && selected.events.some((event) => event.type === 'location_sharing_started') && (
                    <div className="space-y-2 rounded-xl border border-emerald-100 bg-emerald-50 p-3">
                      <p className="text-sm font-medium text-emerald-800">Driver location sharing has started</p>
                      <p className="text-xs leading-5 text-emerald-700">WhatsApp opens a prefilled message; press Send in WhatsApp to deliver it.</p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="success"
                          disabled={!selected.trip.passenger_phone}
                          onClick={() => openWhatsApp(selected.trip.passenger_phone, `Your driver has started sharing their trip location: ${shareUrl('client', selected.shareLinks.client!.token)}`)}
                        >
                          <MessageCircle size={14} />WhatsApp client
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => openWhatsApp(ADMIN_WHATSAPP_NUMBER, `Driver location sharing has started for ${selected.trip.pickup_address} to ${selected.trip.dropoff_address}: ${shareUrl('client', selected.shareLinks.client!.token)}`)}
                        >
                          <MessageCircle size={14} />WhatsApp admin
                        </Button>
                      </div>
                      {!selected.trip.passenger_phone && <p className="text-xs text-amber-700">Add a client phone number to prepare their WhatsApp notification.</p>}
                    </div>
                  )}
                </>
              ) : (
                <p className="text-sm text-rose-600">No active tracking link is available. Close and reopen trip details to retry.</p>
              )}
              {shareError && <p className="text-sm text-rose-600">{shareError}</p>}
            </section>
            {detailError && <p className="text-sm text-rose-600">{detailError}</p>}
            <div>
              <h4 className="mb-2 text-sm font-semibold text-slate-900">Timeline</h4>
              <div className="space-y-2">
                {selected.events.length === 0 ? <p className="text-sm text-slate-400">No events recorded</p> :
                  selected.events.map((e) => (
                    <div key={e.id} className="flex items-center gap-3 text-sm">
                      <div className="h-2 w-2 rounded-full bg-slate-300" />
                      <span className="font-medium text-slate-700 capitalize">{e.type}</span>
                      <span className="text-xs text-slate-400">{formatTime(e.created_at)}</span>
                    </div>
                  ))
                }
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function CreateTripModal({ drivers, onClose, onCreated, adminId }: { drivers: DriverWithProfile[]; onClose: () => void; onCreated: (trip: Trip) => void; adminId: string }) {
  const [pickup, setPickup] = useState('');
  const [dropoff, setDropoff] = useState('');
  const [pickupLocation, setPickupLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [dropoffLocation, setDropoffLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [scheduledAt, setScheduledAt] = useState('');
  const [driverId, setDriverId] = useState('');
  const [passengerName, setPassengerName] = useState('');
  const [passengerPhone, setPassengerPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [vehicleReq, setVehicleReq] = useState<VehicleType | 'any'>('any');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create(e: React.FormEvent) {
    e.preventDefault(); setError(null); setLoading(true);
    try {
      if (!pickupLocation) throw new Error('Choose a pickup location from the Google suggestions to save its exact coordinates.');
      if (!dropoffLocation) throw new Error('Choose a drop-off location from the Google suggestions to save its exact coordinates.');
      if (!driverId) throw new Error('Please select a driver');
      const { data: trip, error: err } = await data.from('trips').insert({
        driver_id: driverId, created_by: adminId,
        pickup_address: pickup, pickup_lat: pickupLocation.lat, pickup_lng: pickupLocation.lng,
        dropoff_address: dropoff, dropoff_lat: dropoffLocation.lat, dropoff_lng: dropoffLocation.lng,
        scheduled_at: scheduledAt ? new Date(scheduledAt).toISOString() : null,
        passenger_name: passengerName || null, passenger_phone: passengerPhone || null,
        notes: notes || null, status: 'assigned',
      }).select().single();
      if (err) throw err;
      if (!trip) throw new Error('Trip creation did not return a trip.');
      const { error: eventError } = await data.from('trip_events').insert({ trip_id: trip.id, type: 'assigned', actor_id: adminId });
      if (eventError) throw eventError;
      const { error: shareError } = await data.from('trip_share_links').insert([
        { trip_id: trip.id, created_by: adminId, access_type: 'driver' },
        { trip_id: trip.id, created_by: adminId, access_type: 'client' },
      ]);
      if (shareError) throw shareError;
      onCreated(trip as Trip);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create trip');
    } finally { setLoading(false); }
  }

  const availableDrivers = drivers.filter((d) => vehicleReq === 'any' || d.vehicle_type === vehicleReq);

  return (
    <Modal open onClose={onClose} title="Create & Assign Trip" wide>
      <form onSubmit={create} className="space-y-3.5">
        <PlaceAutocompleteInput
          label="Pickup location"
          value={pickup}
          onAddressChange={(address) => { setPickup(address); setPickupLocation(null); }}
          onPlaceSelected={(address, location) => { setPickup(address); setPickupLocation(location); }}
          placeholder="Search for a pickup location"
        />
        <PlaceAutocompleteInput
          label="Drop-off location"
          value={dropoff}
          onAddressChange={(address) => { setDropoff(address); setDropoffLocation(null); }}
          onPlaceSelected={(address, location) => { setDropoff(address); setDropoffLocation(location); }}
          placeholder="Search for a drop-off location"
        />
        <p className="text-xs text-slate-500">Select a result from Google suggestions to save the precise map coordinates.</p>
        <div className="grid grid-cols-2 gap-3">
          <Input label="Passenger name" value={passengerName} onChange={(e) => setPassengerName(e.target.value)} placeholder="Optional" />
          <Input label="Passenger phone" value={passengerPhone} onChange={(e) => setPassengerPhone(e.target.value)} placeholder="Optional" />
        </div>
        <Input label="Scheduled date & time" type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} />
        <Select label="Vehicle type required" value={vehicleReq} onChange={(e) => setVehicleReq(e.target.value as VehicleType | 'any')}>
          <option value="any">Any vehicle</option>
          {Object.entries(VEHICLE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </Select>
        <Select label="Assign to driver" value={driverId} onChange={(e) => setDriverId(e.target.value)} required>
          <option value="">Select a driver…</option>
          {availableDrivers.map((d) => <option key={d.id} value={d.id}>{d.profile?.name} · {d.plate_number} {d.availability === 'on_trip' ? '(on trip)' : ''}</option>)}
        </Select>
        {availableDrivers.length === 0 && <p className="text-xs text-amber-600">No approved drivers match this vehicle type.</p>}
        <Textarea label="Notes (optional)" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={loading}>{loading ? 'Creating…' : 'Assign Trip'}</Button>
        </div>
      </form>
    </Modal>
  );
}

function PlaceAutocompleteInput({
  label,
  value,
  onAddressChange,
  onPlaceSelected,
  placeholder,
}: {
  label: string;
  value: string;
  onAddressChange: (address: string) => void;
  onPlaceSelected: (address: string, location: { lat: number; lng: number }) => void;
  placeholder: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const valueRef = useRef(value);
  const onAddressChangeRef = useRef(onAddressChange);
  const onPlaceSelectedRef = useRef(onPlaceSelected);
  const [error, setError] = useState<string | null>(null);
  valueRef.current = value;
  onAddressChangeRef.current = onAddressChange;
  onPlaceSelectedRef.current = onPlaceSelected;

  useEffect(() => {
    let active = true;
    let autocomplete: google.maps.places.PlaceAutocompleteElement | null = null;

    const handleInput = () => {
      if (!autocomplete) return;
      setError(null);
      onAddressChangeRef.current(autocomplete.value);
    };
    const handleSelection = async (event: google.maps.places.PlacePredictionSelectEvent) => {
      const widget = autocomplete;
      if (!widget) return;
      try {
        const place = event.placePrediction.toPlace();
        const { place: details } = await place.fetchFields({ fields: ['formattedAddress', 'location', 'displayName'] });
        if (!active) return;
        const location = details.location;
        const address = details.formattedAddress ?? details.displayName;
        if (!location || !address) {
          setError('Choose a location with a map pin from Google suggestions.');
          return;
        }
        widget.value = address;
        setError(null);
        onPlaceSelectedRef.current(address, { lat: location.lat(), lng: location.lng() });
      } catch (selectionError) {
        if (active) setError(selectionError instanceof Error ? selectionError.message : 'Unable to load the selected location.');
      }
    };

    void loadGoogleMapsPlaces().then(({ PlaceAutocompleteElement }) => {
      if (!active || !containerRef.current) return;
      autocomplete = new PlaceAutocompleteElement({ description: label, placeholder });
      autocomplete.className = 'google-place-autocomplete';
      autocomplete.value = valueRef.current;
      autocomplete.addEventListener('input', handleInput);
      autocomplete.addEventListener('gmp-select', handleSelection);
      containerRef.current.replaceChildren(autocomplete);
    }).catch((loadError: unknown) => {
      if (active) setError(loadError instanceof Error ? loadError.message : 'Google Places could not be loaded.');
    });

    return () => {
      active = false;
      if (autocomplete) {
        autocomplete.removeEventListener('input', handleInput);
        autocomplete.removeEventListener('gmp-select', handleSelection);
        autocomplete.remove();
      }
    };
  }, [label, placeholder]);

  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-slate-700">{label}</span>
      <div ref={containerRef} className={error ? 'google-place-autocomplete-error' : undefined} />
      {error && <span role="alert" className="mt-1 block text-xs text-rose-600">{error}</span>}
    </label>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-slate-50 px-3 py-2">
      <p className="text-xs text-slate-400">{label}</p>
      <p className="text-sm font-medium text-slate-800 capitalize truncate">{value}</p>
    </div>
  );
}
