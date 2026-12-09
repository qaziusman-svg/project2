import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import { readFile, rename, writeFile } from 'node:fs/promises';

const localDataPath = fileURLToPath(new URL('./.local-data.json', import.meta.url));
const tables = new Set([
  'profiles',
  'drivers',
  'trips',
  'trip_events',
  'location_points',
  'messages',
  'trip_share_links',
]);

type LocalData = Record<string, unknown> & { accounts: Array<Record<string, unknown>> };

let writeQueue = Promise.resolve();
let mutationQueue = Promise.resolve();

async function readLocalData(): Promise<LocalData | null> {
  try {
    return JSON.parse(await readFile(localDataPath, 'utf8')) as LocalData;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

function saveLocalData(data: LocalData): Promise<void> {
  const sharedData = { ...data, sessionUserId: null };
  const writeOperation = writeQueue.then(async () => {
    const temporaryPath = `${localDataPath}.tmp`;
    await writeFile(temporaryPath, JSON.stringify(sharedData), 'utf8');
    await rename(temporaryPath, localDataPath);
  });
  writeQueue = writeOperation.then(() => undefined, () => undefined);
  return writeOperation;
}

function localDataApi() {
  return {
    name: 'local-data-api',
    configureServer(server: import('vite').ViteDevServer) {
      server.middlewares.use('/api/local-data', (request, response, next) => {
        if (request.method === 'GET') {
          void readLocalData().then((data) => {
            response.setHeader('Content-Type', 'application/json');
            response.end(JSON.stringify({ state: data }));
          }).catch(next);
          return;
        }

        if (request.method !== 'POST') {
          response.statusCode = 405;
          response.end('Method not allowed');
          return;
        }

        let body = '';
        request.on('data', (chunk: Buffer) => {
          body += chunk.toString();
          if (body.length > 10 * 1024 * 1024) request.destroy();
        });
        request.on('end', () => {
          const operation = mutationQueue.then(async () => {
            const payload = JSON.parse(body) as Record<string, unknown>;
            let data = await readLocalData();

            if (payload.type === 'initialize') {
              if (!data) {
                data = payload.state as LocalData;
                await saveLocalData(data);
              }
            } else if (payload.type === 'change' && data) {
              const change = payload.change as {
                table: string;
                event: 'INSERT' | 'UPDATE' | 'DELETE';
                row: Record<string, unknown>;
              };
              if (!tables.has(change.table) || !change.row || typeof change.row.id === 'undefined') {
                response.statusCode = 400;
                response.end('Invalid data change');
                return;
              }
              const rows = data[change.table] as Array<Record<string, unknown>>;
              const rowIndex = rows.findIndex((row) => row.id === change.row.id);
              if (change.event === 'DELETE') {
                if (rowIndex >= 0) rows.splice(rowIndex, 1);
              } else if (rowIndex >= 0) {
                rows[rowIndex] = change.row;
              } else {
                rows.push(change.row);
              }
              await saveLocalData(data);
            } else if (payload.type === 'account-upsert' && data) {
              const account = payload.account as Record<string, unknown>;
              const index = data.accounts.findIndex((item) => item.id === account.id);
              if (index >= 0) data.accounts[index] = account;
              else data.accounts.push(account);
              await saveLocalData(data);
            } else if (payload.type === 'account-delete' && data) {
              data.accounts = data.accounts.filter((account) => account.id !== payload.userId);
              await saveLocalData(data);
            } else if (!data) {
              response.statusCode = 503;
              response.end('Local data has not been initialized');
              return;
            }

            response.setHeader('Content-Type', 'application/json');
            response.end(JSON.stringify({ ok: true }));
          });
          mutationQueue = operation.then(() => undefined, () => undefined);
          void operation.catch(next);
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localDataApi()],
  server: { host: '0.0.0.0' },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
});
