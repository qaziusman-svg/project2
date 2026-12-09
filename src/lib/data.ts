import type {
  Driver,
  LocationPoint,
  Message,
  Profile,
  Trip,
  TripEvent,
  VehicleType,
} from '@/lib/types';

interface TripShareLink {
  id: string;
  trip_id: string;
  token: string;
  access_type: 'driver' | 'client';
  created_by: string;
  created_at: string;
  revoked_at: string | null;
}

interface DataTables {
  profiles: Profile;
  drivers: Driver;
  trips: Trip;
  trip_events: TripEvent;
  location_points: LocationPoint;
  messages: Message;
  trip_share_links: TripShareLink;
}

type TableName = keyof DataTables;
type QueryResult<T> = { data: T; error: Error | null };
type QueryAction = 'select' | 'insert' | 'update' | 'delete';

interface LocalAccount {
  id: string;
  email: string;
  passwordHash: string;
}

interface DriverRegistrationData {
  role?: 'driver';
  name: string;
  phone: string;
  contact_email: string;
  vehicle_type: VehicleType;
  plate_number: string;
  vehicle_make_model: string | null;
  licence_number: string | null;
  seats: number | null;
}

interface CreateDriverAccountInput {
  email: string;
  password: string;
  options: { data: DriverRegistrationData };
}

interface LocalState {
  version: 1;
  profiles: Profile[];
  drivers: Driver[];
  trips: Trip[];
  trip_events: TripEvent[];
  location_points: LocationPoint[];
  messages: Message[];
  trip_share_links: TripShareLink[];
  accounts: LocalAccount[];
  sessionUserId: string | null;
}

export interface LocalSession {
  user: { id: string; email: string };
}

interface DataChange {
  table: TableName;
  event: 'INSERT' | 'UPDATE' | 'DELETE';
  row: unknown;
}

const STORAGE_KEY = 'dispatch.local-data.v1';
const DATA_API_URL = '/api/local-data';
const TABLE_NAMES: TableName[] = ['profiles', 'drivers', 'trips', 'trip_events', 'location_points', 'messages', 'trip_share_links'];
const DEMO_ADMIN_ID = '00000000-0000-4000-8000-000000000001';
const DEMO_DRIVER_ID = '00000000-0000-4000-8000-000000000002';
const DEMO_DRIVER_ROW_ID = '00000000-0000-4000-8000-000000000003';
const DEMO_TRIP_ID = '00000000-0000-4000-8000-000000000004';
const DEMO_PASSWORD_HASH = '0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d';

export const DEMO_ADMIN_EMAIL = 'admin@demo.com';
export const DEMO_DRIVER_PHONE = '+15550101';
export const DEMO_PASSWORD = 'demo1234';

function seedState(): LocalState {
  const now = new Date().toISOString();
  const admin: Profile = {
    id: DEMO_ADMIN_ID, role: 'admin', name: 'Demo Admin', email: DEMO_ADMIN_EMAIL,
    phone: null, status: 'active', last_lat: null, last_lng: null, last_seen_at: null, created_at: now,
  };
  const driverProfile: Profile = {
    id: DEMO_DRIVER_ID, role: 'driver', name: 'Jordan Lee', email: `${DEMO_DRIVER_PHONE}@driver.local`,
    phone: DEMO_DRIVER_PHONE, status: 'approved', last_lat: null, last_lng: null, last_seen_at: null, created_at: now,
  };
  const driver: Driver = {
    id: DEMO_DRIVER_ROW_ID, user_id: DEMO_DRIVER_ID, vehicle_type: 'car', plate_number: 'DEMO-101',
    vehicle_make_model: 'Toyota Prius', licence_number: null, seats: 4, availability: 'offline',
    last_lat: null, last_lng: null, last_seen_at: null, created_at: now,
  };
  const trip: Trip = {
    id: DEMO_TRIP_ID, driver_id: DEMO_DRIVER_ROW_ID, created_by: DEMO_ADMIN_ID,
    passenger_name: 'Taylor Morgan', passenger_phone: null,
    pickup_address: 'San Francisco International Airport', pickup_lat: null, pickup_lng: null,
    dropoff_address: 'Union Square, San Francisco', dropoff_lat: null, dropoff_lng: null,
    scheduled_at: now, status: 'assigned', started_at: null, ended_at: null,
    duration_seconds: null, distance_km: null, notes: 'Demo trip', reject_reason: null, created_at: now,
  };

  return {
    version: 1,
    profiles: [admin, driverProfile],
    drivers: [driver],
    trips: [trip],
    trip_events: [{ id: crypto.randomUUID(), trip_id: trip.id, type: 'assigned', actor_id: admin.id, created_at: now }],
    location_points: [],
    messages: [],
    trip_share_links: [],
    accounts: [
      { id: admin.id, email: DEMO_ADMIN_EMAIL, passwordHash: DEMO_PASSWORD_HASH },
      { id: driverProfile.id, email: driverProfile.email!, passwordHash: DEMO_PASSWORD_HASH },
    ],
    sessionUserId: null,
  };
}

function readState(): LocalState {
  const stored = window.localStorage.getItem(STORAGE_KEY);
  return stored ? JSON.parse(stored) as LocalState : seedState();
}

let state = readState();
let sharedDataReady = false;

function saveLocalState() {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function setSyncStatus(message: string | null) {
  window.dispatchEvent(new CustomEvent('dispatch:sync-status', { detail: message }));
}

async function readApiJson<T>(response: Response): Promise<T> {
  if (response.status === 401) {
    throw new Error('Netlify access protection is blocking the data API (401). Disable deploy/site access protection or use a public production deploy so driver and client devices can reach it.');
  }
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('application/json')) {
    const body = await response.text();
    if (body.trimStart().startsWith('<')) {
      throw new Error('The data API returned an HTML page instead of JSON. On Netlify, deploy the repository so the local-data Function is included; uploading only dist does not deploy Functions.');
    }
    throw new Error('The data API returned an unexpected response.');
  }
  return await response.json() as T;
}

async function postLocalMutation(payload: Record<string, unknown>) {
  const response = await fetch(DATA_API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    const result = await readApiJson<{ error?: string }>(response);
    throw new Error(result?.error ?? `Local data server returned ${response.status}.`);
  }
}

async function persist(change?: DataChange) {
  saveLocalState();
  if (change) window.dispatchEvent(new CustomEvent<DataChange>('dispatch:data-change', { detail: change }));
  if (!change || !sharedDataReady) return;
  try {
    await postLocalMutation({ type: 'change', change });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to save to the local data server.';
    setSyncStatus(message);
    throw error;
  }
}

function tableRows<K extends TableName>(table: K): DataTables[K][] {
  return state[table] as DataTables[K][];
}

function getField(row: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((current, key) => {
    if (current === null || typeof current !== 'object') return undefined;
    return (current as Record<string, unknown>)[key];
  }, row);
}

function hydrateRow<K extends TableName>(table: K, row: DataTables[K], selection: string): DataTables[K] {
  if (table !== 'drivers' || !selection.includes('profile:profiles')) return row;
  const driver = row as Driver;
  const profile = state.profiles.find((item) => item.id === driver.user_id);
  return { ...driver, profile: profile ? {
    name: profile.name,
    phone: profile.phone,
    email: profile.email,
    status: profile.status,
  } : null } as unknown as DataTables[K];
}

function matchesOr(row: unknown, expression: string): boolean {
  const groups = [...expression.matchAll(/and\(([^)]+)\)/g)].map((match) => match[1]);
  const expressions = groups.length ? groups : [expression];
  return expressions.some((group) => {
    const conditions = [...group.matchAll(/([a-z_]+)\.eq\.([^,)]+)/g)];
    if (conditions.length === 0) return false;
    return groups.length
      ? conditions.every(([, field, value]) => getField(row, field) === value)
      : conditions.some(([, field, value]) => getField(row, field) === value);
  });
}

function createRow<K extends TableName>(table: K, values: Partial<DataTables[K]>): DataTables[K] {
  const now = new Date().toISOString();
  const id = crypto.randomUUID();

  switch (table) {
    case 'profiles':
      return { role: 'driver', name: '', email: null, phone: null, status: 'pending', last_lat: null, last_lng: null, last_seen_at: null, ...values, id, created_at: now } as DataTables[K];
    case 'drivers':
      return { vehicle_type: 'car', plate_number: '', vehicle_make_model: null, licence_number: null, seats: null, availability: 'offline', last_lat: null, last_lng: null, last_seen_at: null, ...values, id, created_at: now } as DataTables[K];
    case 'trips':
      return { driver_id: null, passenger_name: null, passenger_phone: null, pickup_lat: null, pickup_lng: null, dropoff_lat: null, dropoff_lng: null, scheduled_at: null, status: 'assigned', started_at: null, ended_at: null, duration_seconds: null, distance_km: null, notes: null, reject_reason: null, ...values, id, created_at: now } as DataTables[K];
    case 'trip_events':
      return { actor_id: null, ...values, id, created_at: now } as DataTables[K];
    case 'location_points':
      return { trip_id: null, speed: null, heading: null, accuracy: null, ...values, id: Math.floor(Date.now() * 1000 + Math.random() * 1000), recorded_at: now } as DataTables[K];
    case 'messages':
      return { trip_id: null, attachment_url: null, status: 'sent', ...values, id, created_at: now } as DataTables[K];
    case 'trip_share_links':
      return { token: crypto.randomUUID(), revoked_at: null, ...values, id, created_at: now } as DataTables[K];
    default:
      throw new Error(`Unknown local data table: ${String(table)}`);
  }
}

class LocalQuery<K extends TableName> implements PromiseLike<QueryResult<DataTables[K][]>> {
  private action: QueryAction = 'select';
  private values: Partial<DataTables[K]> | Partial<DataTables[K]>[] = {};
  private readonly filters: Array<(row: unknown) => boolean> = [];
  private readonly ordering: Array<{ field: string; ascending: boolean }> = [];
  private rowLimit: number | null = null;
  private selection = '*';

  constructor(private readonly table: K) {}

  select(columns = '*') {
    this.selection = columns;
    return this;
  }

  insert(values: Partial<DataTables[K]> | Partial<DataTables[K]>[]) {
    this.action = 'insert';
    this.values = values;
    return this;
  }

  update(values: Partial<DataTables[K]>) {
    this.action = 'update';
    this.values = values;
    return this;
  }

  delete() {
    this.action = 'delete';
    return this;
  }

  eq(field: string, value: unknown) {
    this.filters.push((row) => getField(row, field) === value);
    return this;
  }

  neq(field: string, value: unknown) {
    this.filters.push((row) => getField(row, field) !== value);
    return this;
  }

  is(field: string, value: unknown) {
    this.filters.push((row) => getField(row, field) === value);
    return this;
  }

  in(field: string, values: readonly unknown[]) {
    this.filters.push((row) => values.includes(getField(row, field)));
    return this;
  }

  or(expression: string) {
    this.filters.push((row) => matchesOr(row, expression));
    return this;
  }

  order(field: string, options: { ascending?: boolean } = {}) {
    this.ordering.push({ field, ascending: options.ascending ?? true });
    return this;
  }

  limit(count: number) {
    this.rowLimit = count;
    return this;
  }

  single(): Promise<QueryResult<DataTables[K] | null>> {
    return this.execute().then(({ data, error }) => {
      const rows = data as DataTables[K][];
      return rows.length === 1
        ? { data: rows[0], error }
        : { data: null, error: new Error(`Expected one ${this.table} row, found ${rows.length}.`) };
    });
  }

  maybeSingle(): Promise<QueryResult<DataTables[K] | null>> {
    return this.execute().then(({ data, error }) => {
      const rows = data as DataTables[K][];
      return rows.length <= 1
        ? { data: rows[0] ?? null, error }
        : { data: null, error: new Error(`Expected at most one ${this.table} row, found ${rows.length}.`) };
    });
  }

  then<TResult1 = QueryResult<DataTables[K][]>, TResult2 = never>(
    onfulfilled?: ((value: QueryResult<DataTables[K][]>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    return this.execute().then(onfulfilled ?? undefined, onrejected ?? undefined);
  }

  private async execute(): Promise<QueryResult<DataTables[K][]>> {
    const rows = tableRows(this.table);

    if (this.action === 'insert') {
      const inputs = Array.isArray(this.values) ? this.values : [this.values];
      const inserted = inputs.map((value) => createRow(this.table, value));
      rows.push(...inserted);
      for (const row of inserted) await persist({ table: this.table, event: 'INSERT', row });
      return { data: inserted, error: null };
    }

    const matches = rows.filter((row) => this.filters.every((filter) => filter(row)));
    if (this.action === 'update') {
      const changed = matches.map((row) => Object.assign(row, this.values));
      for (const row of changed) await persist({ table: this.table, event: 'UPDATE', row });
      return { data: changed, error: null };
    }
    if (this.action === 'delete') {
      for (const row of matches) {
        const index = rows.indexOf(row);
        if (index >= 0) rows.splice(index, 1);
        await persist({ table: this.table, event: 'DELETE', row });
      }
      return { data: matches, error: null };
    }

    let result = rows
      .map((row) => hydrateRow(this.table, row, this.selection))
      .filter((row) => this.filters.every((filter) => filter(row)));
    for (const order of [...this.ordering].reverse()) {
      result = result.sort((a, b) => {
        const left = getField(a, order.field);
        const right = getField(b, order.field);
        const comparison = String(left ?? '').localeCompare(String(right ?? ''), undefined, { numeric: true });
        return order.ascending ? comparison : -comparison;
      });
    }
    if (this.rowLimit !== null) result = result.slice(0, this.rowLimit);
    return { data: result, error: null };
  }
}

type AuthCallback = (event: 'SIGNED_IN' | 'SIGNED_OUT', session: LocalSession | null) => void;
const authCallbacks = new Set<AuthCallback>();

function sessionFor(userId: string | null): LocalSession | null {
  if (!userId) return null;
  const account = state.accounts.find((item) => item.id === userId);
  return account ? { user: { id: account.id, email: account.email } } : null;
}

function emitAuth(event: 'SIGNED_IN' | 'SIGNED_OUT') {
  const session = sessionFor(state.sessionUserId);
  authCallbacks.forEach((callback) => callback(event, session));
}

function dispatchStateChanges(previous: LocalState | null) {
  for (const table of TABLE_NAMES) {
    const before = (previous?.[table] ?? []) as unknown[];
    const after = tableRows(table) as unknown[];
    const beforeById = new Map(before.map((row) => [getField(row, 'id'), row]));
    const afterById = new Map(after.map((row) => [getField(row, 'id'), row]));
    for (const row of after) {
      const oldRow = beforeById.get(getField(row, 'id'));
      if (JSON.stringify(oldRow) !== JSON.stringify(row)) {
        window.dispatchEvent(new CustomEvent<DataChange>('dispatch:data-change', {
          detail: { table, event: oldRow ? 'UPDATE' : 'INSERT', row },
        }));
      }
    }
    for (const row of before) {
      if (!afterById.has(getField(row, 'id'))) {
        window.dispatchEvent(new CustomEvent<DataChange>('dispatch:data-change', {
          detail: { table, event: 'DELETE', row },
        }));
      }
    }
  }
}

function applySharedState(sharedState: LocalState) {
  if (JSON.stringify({ ...state, sessionUserId: null }) === JSON.stringify({ ...sharedState, sessionUserId: null })) return;
  const previous = state;
  const localSessionUserId = state.sessionUserId;
  state = { ...sharedState, sessionUserId: localSessionUserId };
  if (!sessionFor(state.sessionUserId)) state.sessionUserId = null;
  saveLocalState();
  dispatchStateChanges(previous);
  if (localSessionUserId && !state.sessionUserId) emitAuth('SIGNED_OUT');
}

function syncFromStorage(event: StorageEvent) {
  if (event.key !== STORAGE_KEY || !event.newValue) return;
  const previous = event.oldValue ? JSON.parse(event.oldValue) as LocalState : null;
  state = JSON.parse(event.newValue) as LocalState;
  dispatchStateChanges(previous);
}

window.addEventListener('storage', syncFromStorage);

export async function initializeLocalData() {
  const getSharedState = async (): Promise<LocalState | null> => {
    const response = await fetch(DATA_API_URL);
    if (!response.ok) {
      const result = await readApiJson<{ error?: string }>(response);
      throw new Error(result?.error ?? `Local data server returned ${response.status}.`);
    }
    const result = await readApiJson<{ state: LocalState | null }>(response);
    return result.state;
  };

  try {
    let sharedState = await getSharedState();
    if (!sharedState) {
      const initialState = { ...state, sessionUserId: null };
      await postLocalMutation({ type: 'initialize', state: initialState });
      sharedState = await getSharedState();
    }
    if (!sharedState) throw new Error('The local data server did not initialize shared data.');
    applySharedState(sharedState);
    sharedDataReady = true;
    setSyncStatus(null);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to connect to the local data server.';
    setSyncStatus(message);
    throw error;
  }

  let polling = false;
  window.setInterval(() => {
    if (polling || document.visibilityState === 'hidden') return;
    polling = true;
    void getSharedState().then((sharedState) => {
      if (sharedState) applySharedState(sharedState);
      setSyncStatus(null);
    }).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : 'Unable to sync with the local data server.';
      setSyncStatus(message);
    }).finally(() => {
      polling = false;
    });
  }, 5000);
}

function createChannel(name: string) {
  const handlers: Array<{
    table?: string;
    event?: string;
    filter?: string;
    callback: (payload: { new: unknown }) => void;
  }> = [];
  let listening = false;
  const onChange = (event: Event) => {
    const change = (event as CustomEvent<DataChange>).detail;
    for (const handler of handlers) {
      if (handler.table && handler.table !== change.table) continue;
      if (handler.event && handler.event !== '*' && handler.event !== change.event) continue;
      if (handler.filter) {
        const [field, expected] = handler.filter.split('=eq.');
        if (getField(change.row, field) !== expected) continue;
      }
      handler.callback({ new: change.row });
    }
  };
  return {
    name,
    on(_type: string, filter: { table?: string; event?: string; filter?: string; schema?: string }, callback: (payload: { new: unknown }) => void) {
      handlers.push({ ...filter, callback });
      return this;
    },
    subscribe() {
      if (!listening) {
        window.addEventListener('dispatch:data-change', onChange);
        listening = true;
      }
      return this;
    },
    unsubscribe() {
      if (listening) {
        window.removeEventListener('dispatch:data-change', onChange);
        listening = false;
      }
    },
  };
}

async function hashPassword(password: string): Promise<string> {
  const bytes = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(password));
  return [...new Uint8Array(bytes)].map((value) => value.toString(16).padStart(2, '0')).join('');
}

async function createDriverAccount({ email, password, options }: CreateDriverAccountInput) {
  if (state.accounts.some((item) => item.email.toLowerCase() === email.toLowerCase())) {
    return { data: { user: null }, error: new Error('An account with this phone number already exists.') };
  }
  const userId = crypto.randomUUID();
  const userEmail = email.trim().toLowerCase();
  const profile: Profile = {
    id: userId, role: 'driver', name: options.data.name, email: options.data.contact_email.trim().toLowerCase(), phone: options.data.phone,
    status: 'pending', last_lat: null, last_lng: null, last_seen_at: null, created_at: new Date().toISOString(),
  };
  const driver: Driver = {
    id: crypto.randomUUID(), user_id: userId, vehicle_type: options.data.vehicle_type,
    plate_number: options.data.plate_number, vehicle_make_model: options.data.vehicle_make_model,
    licence_number: options.data.licence_number, seats: options.data.seats,
    availability: 'offline', last_lat: null, last_lng: null, last_seen_at: null, created_at: profile.created_at,
  };
  const account = { id: userId, email: userEmail, passwordHash: await hashPassword(password) };
  state.profiles.push(profile);
  state.drivers.push(driver);
  state.accounts.push(account);
  await persist({ table: 'profiles', event: 'INSERT', row: profile });
  await persist({ table: 'drivers', event: 'INSERT', row: driver });
  if (sharedDataReady) {
    try {
      await postLocalMutation({ type: 'account-upsert', account });
    } catch (error) {
      setSyncStatus(error instanceof Error ? error.message : 'Unable to save the account to the local data server.');
      throw error;
    }
  }
  return { data: { user: { id: userId, email: userEmail } }, error: null };
}

export const data = {
  from<K extends TableName>(table: K) {
    return new LocalQuery(table);
  },
  auth: {
    async getSession() {
      return { data: { session: sessionFor(state.sessionUserId) } };
    },
    onAuthStateChange(callback: AuthCallback) {
      authCallbacks.add(callback);
      return { data: { subscription: { unsubscribe: () => { authCallbacks.delete(callback); } } } };
    },
    async signInWithPassword({ email, password }: { email: string; password: string }) {
      const account = state.accounts.find((item) => item.email.toLowerCase() === email.toLowerCase());
      if (!account || account.passwordHash !== await hashPassword(password)) {
        return { error: new Error('Invalid email/phone or password.') };
      }
      state.sessionUserId = account.id;
      await persist();
      emitAuth('SIGNED_IN');
      return { error: null };
    },
    async signOut() {
      state.sessionUserId = null;
      await persist();
      emitAuth('SIGNED_OUT');
      return { error: null };
    },
    admin: {
      createUser(input: CreateDriverAccountInput) {
        return createDriverAccount(input);
      },
      async deleteUser(userId: string) {
        const removedDrivers = state.drivers.filter((driver) => driver.user_id === userId);
        const driverIds = removedDrivers.map((driver) => driver.id);
        const changedTrips = state.trips.filter((trip) => trip.driver_id && driverIds.includes(trip.driver_id));
        state.accounts = state.accounts.filter((account) => account.id !== userId);
        state.profiles = state.profiles.filter((profile) => profile.id !== userId);
        state.drivers = state.drivers.filter((driver) => driver.user_id !== userId);
        changedTrips.forEach((trip) => { trip.driver_id = null; });
        if (state.sessionUserId === userId) state.sessionUserId = null;
        await Promise.all([
          persist({ table: 'profiles', event: 'DELETE', row: { id: userId } }),
          ...removedDrivers.map((driver) => persist({ table: 'drivers', event: 'DELETE', row: driver })),
          ...changedTrips.map((trip) => persist({ table: 'trips', event: 'UPDATE', row: trip })),
        ]);
        if (sharedDataReady) {
          await postLocalMutation({ type: 'account-delete', userId });
        }
        return { data: { user: null }, error: null };
      },
    },
  },
  channel: createChannel,
  removeChannel(channel: ReturnType<typeof createChannel>) {
    channel.unsubscribe();
  },
  async rpc(name: string, args: Record<string, unknown>) {
    if (name === 'end_trip') {
      const tripId = String(args.p_trip_id);
      const trip = state.trips.find((item) => item.id === tripId);
      if (!trip) return { data: null, error: new Error('Trip not found.') };
      const endedAt = new Date().toISOString();
      trip.status = 'completed';
      trip.ended_at = endedAt;
      trip.duration_seconds = trip.started_at ? Math.max(0, Math.floor((Date.now() - new Date(trip.started_at).getTime()) / 1000)) : 0;
      state.trip_events.push(createRow('trip_events', { trip_id: trip.id, type: 'ended', actor_id: args.p_actor as string | null }));
      await persist({ table: 'trips', event: 'UPDATE', row: trip });
      return { data: null, error: null };
    }
    if (name === 'get_shared_trip_location') {
      const link = state.trip_share_links.find((item) => item.token === args.p_token && item.access_type === 'client' && item.revoked_at === null);
      const trip = link && state.trips.find((item) => item.id === link.trip_id && ['assigned', 'accepted', 'in_progress'].includes(item.status));
      if (!trip) return { data: [], error: null };
      const latest = state.location_points
        .filter((point) => point.trip_id === trip.id)
        .sort((a, b) => b.recorded_at.localeCompare(a.recorded_at))[0];
      return {
        data: [{
          pickup_address: trip.pickup_address,
          pickup_lat: trip.pickup_lat,
          pickup_lng: trip.pickup_lng,
          dropoff_address: trip.dropoff_address,
          dropoff_lat: trip.dropoff_lat,
          dropoff_lng: trip.dropoff_lng,
          status: trip.status,
          latitude: latest?.lat ?? null,
          longitude: latest?.lng ?? null,
          recorded_at: latest?.recorded_at ?? null,
        }],
        error: null,
      };
    }
    if (name === 'get_driver_share_trip') {
      const link = state.trip_share_links.find((item) => item.token === args.p_token && item.access_type === 'driver' && item.revoked_at === null);
      const trip = link && state.trips.find((item) => item.id === link.trip_id && ['assigned', 'accepted', 'in_progress', 'completed'].includes(item.status));
      if (!trip) return { data: [], error: null };
      const events = state.trip_events.filter((event) => event.trip_id === trip.id).sort((a, b) => a.created_at.localeCompare(b.created_at));
      const wayToPickup = events.find((event) => event.type === 'way_to_pickup');
      const pob = events.find((event) => event.type === 'pob');
      return {
        data: [{
          trip_id: trip.id,
          pickup_address: trip.pickup_address,
          pickup_lat: trip.pickup_lat,
          pickup_lng: trip.pickup_lng,
          dropoff_address: trip.dropoff_address,
          dropoff_lat: trip.dropoff_lat,
          dropoff_lng: trip.dropoff_lng,
          scheduled_at: trip.scheduled_at,
          status: trip.status,
          passenger_name: trip.passenger_name,
          started_at: trip.started_at,
          ended_at: trip.ended_at,
          duration_seconds: trip.duration_seconds,
          stage: pob ? 'pob' : wayToPickup ? 'way_to_pickup' : 'not_started',
          way_to_pickup_at: wayToPickup?.created_at ?? null,
          pob_at: pob?.created_at ?? null,
        }],
        error: null,
      };
    }
    if (name === 'start_driver_trip') {
      const token = args.p_token;
      const link = state.trip_share_links.find((item) => item.token === token && item.access_type === 'driver' && item.revoked_at === null);
      const trip = link && state.trips.find((item) => item.id === link.trip_id && ['assigned', 'accepted', 'in_progress'].includes(item.status));
      const driver = trip?.driver_id && state.drivers.find((item) => item.id === trip.driver_id);
      if (!trip || !driver) return { data: null, error: new Error('This driver trip link is unavailable.') };

      if (trip.status !== 'in_progress') {
        trip.status = 'in_progress';
        trip.started_at = new Date().toISOString();
        const event = createRow('trip_events', { trip_id: trip.id, type: 'started', actor_id: driver.user_id });
        state.trip_events.push(event);
        await persist({ table: 'trips', event: 'UPDATE', row: trip });
        await persist({ table: 'trip_events', event: 'INSERT', row: event });
      }
      return { data: { status: trip.status, started_at: trip.started_at }, error: null };
    }
    if (name === 'update_driver_trip_stage') {
      const token = args.p_token;
      const stage = args.p_stage;
      if (stage !== 'way_to_pickup' && stage !== 'pob') {
        return { data: null, error: new Error('Invalid trip status update.') };
      }

      const link = state.trip_share_links.find((item) => item.token === token && item.access_type === 'driver' && item.revoked_at === null);
      const trip = link && state.trips.find((item) => item.id === link.trip_id && item.status === 'in_progress');
      if (!trip) return { data: null, error: new Error('This driver trip link is unavailable.') };

      const events = state.trip_events.filter((event) => event.trip_id === trip.id);
      const wayToPickup = events.find((event) => event.type === 'way_to_pickup');
      const pob = events.find((event) => event.type === 'pob');
      if ((stage === 'way_to_pickup' && (wayToPickup || pob)) || (stage === 'pob' && (!wayToPickup || pob))) {
        return { data: null, error: new Error('Complete the trip statuses in order.') };
      }

      const event = createRow('trip_events', {
        trip_id: trip.id,
        type: stage,
        actor_id: state.drivers.find((driver) => driver.id === trip.driver_id)?.user_id ?? null,
      });
      state.trip_events.push(event);
      await persist({ table: 'trip_events', event: 'INSERT', row: event });
      return {
        data: {
          stage,
          way_to_pickup_at: stage === 'way_to_pickup' ? event.created_at : wayToPickup?.created_at ?? null,
          pob_at: stage === 'pob' ? event.created_at : null,
        },
        error: null,
      };
    }
    if (name === 'complete_driver_trip') {
      const link = state.trip_share_links.find((item) => item.token === args.p_token && item.access_type === 'driver' && item.revoked_at === null);
      const trip = link && state.trips.find((item) => item.id === link.trip_id && item.status === 'in_progress');
      if (!trip) return { data: null, error: new Error('This driver trip link is unavailable.') };
      if (!state.trip_events.some((event) => event.trip_id === trip.id && event.type === 'pob')) {
        return { data: null, error: new Error('Mark POB before completing the trip.') };
      }

      const endedAt = new Date().toISOString();
      trip.status = 'completed';
      trip.ended_at = endedAt;
      trip.duration_seconds = trip.started_at
        ? Math.max(0, Math.floor((new Date(endedAt).getTime() - new Date(trip.started_at).getTime()) / 1000))
        : 0;
      const event = createRow('trip_events', {
        trip_id: trip.id,
        type: 'ended',
        actor_id: state.drivers.find((driver) => driver.id === trip.driver_id)?.user_id ?? null,
      });
      state.trip_events.push(event);
      await persist({ table: 'trips', event: 'UPDATE', row: trip });
      await persist({ table: 'trip_events', event: 'INSERT', row: event });
      return { data: { ended_at: trip.ended_at, duration_seconds: trip.duration_seconds }, error: null };
    }
    if (name === 'share_driver_location') {
      const token = args.p_token;
      const latitude = args.p_latitude;
      const longitude = args.p_longitude;
      if (typeof token !== 'string' || typeof latitude !== 'number' || typeof longitude !== 'number'
        || !Number.isFinite(latitude) || !Number.isFinite(longitude)
        || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
        return { data: null, error: new Error('A valid tracking token and GPS position are required.') };
      }

      const link = state.trip_share_links.find((item) => item.token === token && item.access_type === 'driver' && item.revoked_at === null);
      const trip = link && state.trips.find((item) => item.id === link.trip_id && ['assigned', 'accepted', 'in_progress'].includes(item.status));
      const driver = trip?.driver_id && state.drivers.find((item) => item.id === trip.driver_id);
      if (!trip || !driver) return { data: null, error: new Error('This driver tracking link is unavailable.') };

      const recordedAt = new Date().toISOString();
      const location = createRow('location_points', {
        driver_id: driver.id,
        trip_id: trip.id,
        lat: latitude,
        lng: longitude,
        speed: typeof args.p_speed === 'number' ? args.p_speed : null,
        heading: typeof args.p_heading === 'number' ? args.p_heading : null,
        accuracy: typeof args.p_accuracy === 'number' ? args.p_accuracy : null,
      });
      location.recorded_at = recordedAt;
      state.location_points.push(location);

      Object.assign(driver, {
        last_lat: latitude,
        last_lng: longitude,
        last_seen_at: recordedAt,
        availability: trip.status === 'in_progress' ? 'on_trip' : 'online',
      });
      await persist({ table: 'drivers', event: 'UPDATE', row: driver });

      const profile = state.profiles.find((item) => item.id === driver.user_id);
      if (profile) {
        Object.assign(profile, { last_lat: latitude, last_lng: longitude, last_seen_at: recordedAt });
        await persist({ table: 'profiles', event: 'UPDATE', row: profile });
      }
      await persist({ table: 'location_points', event: 'INSERT', row: location });

      if (!state.trip_events.some((event) => event.trip_id === trip.id && event.type === 'location_sharing_started')) {
        const event = createRow('trip_events', { trip_id: trip.id, type: 'location_sharing_started', actor_id: driver.user_id });
        state.trip_events.push(event);
        await persist({ table: 'trip_events', event: 'INSERT', row: event });
      }
      return { data: null, error: null };
    }
    return { data: null, error: new Error(`Unknown local data operation: ${name}`) };
  },
};

saveLocalState();
