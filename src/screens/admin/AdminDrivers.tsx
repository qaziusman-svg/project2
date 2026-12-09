import { useEffect, useState } from 'react';
import { AlertCircle, Search, Check, X, Ban, RotateCcw, Trash2, Phone, Car, Mail, IdCard, Users, UserPlus } from 'lucide-react';
import { data } from '@/lib/data';
import { Card, PageHeader, Input, Select, Button, Badge, Modal, EmptyState, Spinner } from '@/components/ui';
import { PROFILE_STATUS_STYLES, VEHICLE_LABELS } from '@/lib/helpers';
import { useAuth } from '@/lib/auth';
import type { DriverWithProfile, ProfileStatus, VehicleType } from '@/lib/types';

export function AdminDrivers() {
  const [drivers, setDrivers] = useState<DriverWithProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [vehicleFilter, setVehicleFilter] = useState<string>('all');
  const [selected, setSelected] = useState<DriverWithProfile | null>(null);
  const [registering, setRegistering] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const { refreshProfile } = useAuth();

  async function load() {
    setLoading(true);
    const { data: rows } = await data.from('drivers').select('*, profile:profiles!drivers_user_id_fkey(name,phone,email,status)').order('created_at', { ascending: false });
    setDrivers((rows as unknown as DriverWithProfile[]) ?? []);
    setLoading(false);
  }
  useEffect(() => {
    load();
    const channel = data.channel('admin-driver-registrations')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => load())
      .subscribe();
    return () => { data.removeChannel(channel); };
  }, []);

  async function updateStatus(userId: string, status: ProfileStatus) {
    await data.from('profiles').update({ status }).eq('id', userId);
    await load();
    if (selected?.user_id === userId) setSelected((p) => p ? { ...p, profile: { ...p.profile, status } } : p);
    refreshProfile();
  }
  async function deleteDriver(d: DriverWithProfile) {
    await data.auth.admin.deleteUser(d.user_id);
    await load();
    setSelected(null);
  }

  async function createDriver(details: DriverRegistrationDetails) {
    const { data: result, error } = await data.auth.admin.createUser({
      email: `${details.phone.trim()}@driver.local`,
      password: details.password,
      options: {
        data: {
          role: 'driver',
          name: details.name.trim(),
          phone: details.phone.trim(),
          contact_email: details.email.trim(),
          vehicle_type: details.vehicleType,
          plate_number: details.plateNumber.trim(),
          vehicle_make_model: details.vehicleModel.trim() || null,
          licence_number: details.licenceNumber.trim() || null,
          seats: details.seats ? Number(details.seats) : null,
        },
      },
    });
    if (error) throw error;
    if (!result.user) throw new Error('Driver account was not created.');
    await load();
    setSuccessMessage(`${details.name.trim()} can now sign in with their phone number and password.`);
  }

  const filtered = drivers.filter((d) => {
    if (statusFilter !== 'all' && d.profile?.status !== statusFilter) return false;
    if (vehicleFilter !== 'all' && d.vehicle_type !== vehicleFilter) return false;
    if (query && !`${d.profile?.name} ${d.plate_number} ${d.profile?.phone}`.toLowerCase().includes(query.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="space-y-5 max-w-5xl mx-auto">
      <PageHeader
        title="Driver registrations"
        subtitle={`${drivers.length} registered · ${drivers.filter((d) => d.profile?.status === 'pending').length} pending approval`}
        action={<Button onClick={() => { setSuccessMessage(null); setRegistering(true); }}><UserPlus size={16} /> Register driver</Button>}
      />

      {successMessage && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {successMessage}
        </div>
      )}

      <Card className="p-3.5">
        <div className="grid gap-2.5 sm:grid-cols-3">
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input className="pl-9" placeholder="Search name, plate, phone" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">All statuses</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="active">Active</option>
            <option value="rejected">Rejected</option>
            <option value="suspended">Suspended</option>
          </Select>
          <Select value={vehicleFilter} onChange={(e) => setVehicleFilter(e.target.value)}>
            <option value="all">All vehicles</option>
            {Object.entries(VEHICLE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
        </div>
      </Card>

      {loading ? <div className="flex justify-center py-20"><Spinner className="h-8 w-8" /></div> :
        filtered.length === 0 ? (
          <Card><EmptyState icon={<Users size={28} />} title="No drivers found" subtitle="Try adjusting your filters" /></Card>
        ) : (
          <div className="grid gap-2.5 md:grid-cols-2">
            {filtered.map((d) => (
              <Card key={d.id} className="p-4 hover:shadow-md transition-shadow cursor-pointer" >
                <button onClick={() => setSelected(d)} className="w-full text-left">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold text-slate-600">{d.profile?.name?.[0] ?? '?'}</div>
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{d.profile?.name}</p>
                        <p className="text-xs text-slate-400">{VEHICLE_LABELS[d.vehicle_type]} · {d.plate_number}</p>
                      </div>
                    </div>
                    <Badge className={PROFILE_STATUS_STYLES[d.profile?.status ?? 'pending']}>{d.profile?.status}</Badge>
                  </div>
                  <div className="mt-3 flex items-center gap-4 text-xs text-slate-500">
                    <span className="flex items-center gap-1"><Phone size={12} />{d.profile?.phone ?? '—'}</span>
                    <span className="flex items-center gap-1"><Mail size={12} />{d.profile?.email ?? '—'}</span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                    <span className="flex items-center gap-1"><Car size={12} />{d.vehicle_make_model ?? VEHICLE_LABELS[d.vehicle_type]} · {d.plate_number}</span>
                    <span className="flex items-center gap-1"><IdCard size={12} />Licence: {d.licence_number ?? '—'}</span>
                    <span>Seats: {d.seats ?? '—'}</span>
                  </div>
                </button>
                {d.profile?.status === 'pending' && (
                  <div className="mt-3 flex gap-2">
                    <Button size="sm" variant="success" onClick={() => updateStatus(d.user_id, 'approved')}><Check size={14} /> Approve</Button>
                    <Button size="sm" variant="danger" onClick={() => updateStatus(d.user_id, 'rejected')}><X size={14} /> Reject</Button>
                  </div>
                )}
              </Card>
            ))}
          </div>
        )
      }

      {registering && <RegisterDriverModal onClose={() => setRegistering(false)} onSubmit={createDriver} />}

      <Modal open={!!selected} onClose={() => setSelected(null)} title="Driver Details" wide>
        {selected && (
          <div className="space-y-4">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-lg font-semibold text-slate-600">{selected.profile?.name?.[0]}</div>
              <div>
                <h3 className="text-lg font-semibold text-slate-900">{selected.profile?.name}</h3>
                <Badge className={PROFILE_STATUS_STYLES[selected.profile?.status ?? 'pending']}>{selected.profile?.status}</Badge>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <Detail label="Phone" value={selected.profile?.phone ?? '—'} />
              <Detail label="Email" value={selected.profile?.email ?? '—'} />
              <Detail label="Vehicle type" value={VEHICLE_LABELS[selected.vehicle_type]} />
              <Detail label="Plate number" value={selected.plate_number} />
              <Detail label="Make / model" value={selected.vehicle_make_model ?? '—'} />
              <Detail label="Licence no." value={selected.licence_number ?? '—'} />
              <Detail label="Seats" value={selected.seats?.toString() ?? '—'} />
              <Detail label="Availability" value={selected.availability} />
            </div>
            <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
              {selected.profile?.status !== 'approved' && selected.profile?.status !== 'active' && (
                <Button size="sm" variant="success" onClick={() => updateStatus(selected.user_id, 'approved')}><Check size={14} /> Approve</Button>
              )}
              {selected.profile?.status !== 'suspended' && (
                <Button size="sm" variant="secondary" onClick={() => updateStatus(selected.user_id, 'suspended')}><Ban size={14} /> Suspend</Button>
              )}
              {selected.profile?.status === 'suspended' && (
                <Button size="sm" variant="secondary" onClick={() => updateStatus(selected.user_id, 'approved')}><RotateCcw size={14} /> Reactivate</Button>
              )}
              {selected.profile?.status === 'approved' && (
                <Button size="sm" variant="secondary" onClick={() => updateStatus(selected.user_id, 'active')}><Check size={14} /> Mark Active</Button>
              )}
              <Button size="sm" variant="danger" className="ml-auto" onClick={() => deleteDriver(selected)}><Trash2 size={14} /> Delete</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

interface DriverRegistrationDetails {
  name: string;
  phone: string;
  email: string;
  password: string;
  confirmPassword: string;
  vehicleType: VehicleType;
  plateNumber: string;
  vehicleModel: string;
  licenceNumber: string;
  seats: string;
}

function RegisterDriverModal({ onClose, onSubmit }: { onClose: () => void; onSubmit: (details: DriverRegistrationDetails) => Promise<void> }) {
  const [details, setDetails] = useState<DriverRegistrationDetails>({
    name: '',
    phone: '',
    email: '',
    password: '',
    confirmPassword: '',
    vehicleType: 'car',
    plateNumber: '',
    vehicleModel: '',
    licenceNumber: '',
    seats: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const update = (field: keyof DriverRegistrationDetails, value: string) => setDetails((current) => ({ ...current, [field]: value }));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (details.password !== details.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      await onSubmit(details);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create the driver account.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal open onClose={onClose} title="Register a driver" wide>
      <form onSubmit={submit} className="space-y-6">
        <section className="space-y-4">
          <div>
            <h4 className="text-sm font-semibold text-slate-900">Personal details and login</h4>
            <p className="mt-1 text-xs text-slate-500">The driver will sign in using their phone number and the password you set.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Full name" autoComplete="name" value={details.name} onChange={(event) => update('name', event.target.value)} required placeholder="Driver's full name" />
            <Input
              label="Phone number"
              type="tel"
              autoComplete="tel"
              value={details.phone}
              onChange={(event) => update('phone', event.target.value)}
              required
              pattern="[+]?[0-9]{7,15}"
              title="Enter 7 to 15 digits, with an optional leading + and no spaces."
              placeholder="+15550100"
            />
          </div>
          <Input label="Contact email" type="email" autoComplete="email" value={details.email} onChange={(event) => update('email', event.target.value)} required placeholder="driver@example.com" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Password" type="password" autoComplete="new-password" value={details.password} onChange={(event) => update('password', event.target.value)} required minLength={8} placeholder="At least 8 characters" />
            <Input label="Confirm password" type="password" autoComplete="new-password" value={details.confirmPassword} onChange={(event) => update('confirmPassword', event.target.value)} required minLength={8} placeholder="Enter the password again" />
          </div>
        </section>

        <section className="space-y-4 border-t border-slate-100 pt-5">
          <div>
            <h4 className="text-sm font-semibold text-slate-900">Vehicle details</h4>
            <p className="mt-1 text-xs text-slate-500">New driver accounts are created as pending approval.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Select label="Vehicle type" value={details.vehicleType} onChange={(event) => update('vehicleType', event.target.value)}>
              {Object.entries(VEHICLE_LABELS).map(([type, label]) => <option key={type} value={type}>{label}</option>)}
            </Select>
            <Input label="Plate / registration number" value={details.plateNumber} onChange={(event) => update('plateNumber', event.target.value)} required placeholder="e.g. ABC-123" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Vehicle make & model" value={details.vehicleModel} onChange={(event) => update('vehicleModel', event.target.value)} placeholder="Optional" />
            <Input label="Driver licence number" value={details.licenceNumber} onChange={(event) => update('licenceNumber', event.target.value)} placeholder="Optional" />
          </div>
          <Input label="Passenger seats" type="number" min={1} step={1} value={details.seats} onChange={(event) => update('seats', event.target.value)} placeholder="Optional" className="sm:max-w-[calc(50%-0.5rem)]" />
        </section>

        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
            <AlertCircle size={16} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-5">
          <Button type="button" variant="secondary" onClick={onClose} disabled={loading}>Cancel</Button>
          <Button type="submit" disabled={loading}>{loading ? 'Creating account…' : 'Create driver account'}</Button>
        </div>
        <p className="text-xs leading-5 text-slate-400">This local demo stores accounts in this browser only. Use a temporary password.</p>
      </form>
    </Modal>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-slate-50 px-3 py-2">
      <p className="text-xs text-slate-400">{label}</p>
      <p className="text-sm font-medium text-slate-800 capitalize">{value}</p>
    </div>
  );
}
