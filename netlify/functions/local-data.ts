import { getStore } from '@netlify/blobs';

const STORE_NAME = 'dispatch-local-state';
const STATE_KEY = 'state';
const TABLE_NAMES = [
  'profiles',
  'drivers',
  'trips',
  'trip_events',
  'location_points',
  'messages',
  'trip_share_links',
] as const;

type TableName = (typeof TABLE_NAMES)[number];
type Row = Record<string, unknown>;
type LocalState = Record<TableName, Row[]> & {
  version: number;
  accounts: Array<{ id: string; email: string; passwordHash: string }>;
  sessionUserId: null;
};

function jsonResponse(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function isLocalState(value: unknown): value is LocalState {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return TABLE_NAMES.every((table) => Array.isArray(candidate[table]))
    && Array.isArray(candidate.accounts);
}

function applyChange(state: LocalState, change: unknown): boolean {
  if (!change || typeof change !== 'object') return false;
  const candidate = change as Record<string, unknown>;
  if (
    typeof candidate.table !== 'string'
    || !TABLE_NAMES.includes(candidate.table as TableName)
    || !['INSERT', 'UPDATE', 'DELETE'].includes(String(candidate.event))
    || !candidate.row
    || typeof candidate.row !== 'object'
    || typeof (candidate.row as Row).id === 'undefined'
  ) return false;

  const rows = state[candidate.table as TableName];
  const row = candidate.row as Row;
  const index = rows.findIndex((item) => item.id === row.id);
  if (candidate.event === 'DELETE') {
    if (index >= 0) rows.splice(index, 1);
  } else if (index >= 0) {
    rows[index] = row;
  } else {
    rows.push(row);
  }
  return true;
}

async function updateState(
  update: (state: LocalState) => boolean,
): Promise<{ state: LocalState | null; updated: boolean }> {
  const store = getStore(STORE_NAME);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const snapshot = await store.getWithMetadata(STATE_KEY, { type: 'json', consistency: 'strong' });
    if (!snapshot || !isLocalState(snapshot.data)) return { state: null, updated: false };
    const state = structuredClone(snapshot.data);
    if (!update(state)) return { state, updated: false };
    if (!snapshot.etag) throw new Error('Shared data is missing its version tag.');

    const result = await store.setJSON(STATE_KEY, state, { onlyIfMatch: snapshot.etag });
    if (result.modified) return { state, updated: true };
  }
  throw new Error('Shared data changed too often; please retry the operation.');
}

export default async function handler(request: Request): Promise<Response> {
  const store = getStore(STORE_NAME);
  if (request.method === 'GET') {
    const snapshot = await store.getWithMetadata(STATE_KEY, { type: 'json', consistency: 'strong' });
    return jsonResponse({ state: snapshot && isLocalState(snapshot.data) ? snapshot.data : null });
  }

  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405);
  }

  let payload: Record<string, unknown>;
  try {
    payload = await request.json() as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: 'Request body must be valid JSON.' }, 400);
  }

  if (payload.type === 'initialize') {
    if (!isLocalState(payload.state)) return jsonResponse({ error: 'Invalid initial data.' }, 400);
    const initialState = { ...payload.state, sessionUserId: null };
    const result = await store.setJSON(STATE_KEY, initialState, { onlyIfNew: true });
    return jsonResponse({ ok: true, initialized: result.modified });
  }

  const result = await updateState((state) => {
    if (payload.type === 'change') return applyChange(state, payload.change);
    if (payload.type === 'account-upsert') {
      const account = payload.account;
      if (!account || typeof account !== 'object' || typeof (account as Row).id !== 'string') return false;
      const value = account as LocalState['accounts'][number];
      const index = state.accounts.findIndex((item) => item.id === value.id);
      if (index >= 0) state.accounts[index] = value;
      else state.accounts.push(value);
      return true;
    }
    if (payload.type === 'account-delete' && typeof payload.userId === 'string') {
      state.accounts = state.accounts.filter((account) => account.id !== payload.userId);
      return true;
    }
    return false;
  });

  if (!result.state) return jsonResponse({ error: 'Shared data is not initialized.' }, 503);
  if (!result.updated) return jsonResponse({ error: 'Invalid data change.' }, 400);
  return jsonResponse({ ok: true });
}
