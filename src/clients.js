// Web database clients the page can open. A browser cannot speak TDS or the PostgreSQL protocol, but these clients
// bring their own web interface: the page only has to remember them and open them.
export const CLIENTS_KEY = 'eloSearchDbClients';
export const INDEXSERVER_KEY = 'eloSearchSqlServer';

// The presets name the product and the port it usually listens on, so the URL is easy to complete.
export const PRESETS = [
  { kind: 'pgadmin', label: 'pgAdmin (PostgreSQL)', url: 'http://localhost:5050', note: 'pgAdmin 4 in web mode: serves PostgreSQL through its own web interface.' },
  { kind: 'cloudbeaver', label: 'CloudBeaver (SQL Server, PostgreSQL)', url: 'http://localhost:8978', note: 'CloudBeaver: a web SQL client that already understands SQL Server and PostgreSQL.' },
  { kind: 'adminer', label: 'Adminer (SQL Server, PostgreSQL)', url: 'http://localhost:8080', note: 'Adminer: one PHP file with drivers for both databases.' },
  { kind: 'other', label: 'Other web SQL client', url: 'http://localhost:8080', note: 'Any page that opens a SQL connection from its own server.' },
];

const text = (value) => String(value ?? '').trim();

export function presetOf(kind) {
  return PRESETS.find((preset) => preset.kind === kind) ?? PRESETS[PRESETS.length - 1];
}

export function normalizeClient(input = {}, { id } = {}) {
  const url = text(input.url);
  if (!url) throw new Error('The URL of the web client is required, for example http://localhost:8978');
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('The URL must be absolute, for example http://localhost:8978');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('The URL must start with http or https');
  const preset = presetOf(input.kind);
  return {
    id: id || text(input.id) || globalThis.crypto.randomUUID(),
    kind: preset.kind,
    name: text(input.name) || preset.label,
    url: url.replace(/\/+$/, ''),
  };
}

export const mergeClient = (list, client) => {
  const index = list.findIndex((entry) => entry.id === client.id);
  if (index === -1) return [...list, client];
  const copy = [...list];
  copy[index] = client;
  return copy;
};

export const removeClient = (list, id) => list.filter((entry) => entry.id !== id);

function storageOf(storage) {
  if (storage) return storage;
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function loadClients(storage) {
  const store = storageOf(storage);
  if (!store) return [];
  try {
    const parsed = JSON.parse(store.getItem(CLIENTS_KEY) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    // One broken entry must not hide the others.
    return parsed.flatMap((entry) => {
      try {
        return [normalizeClient(entry, { id: text(entry?.id) || undefined })];
      } catch {
        return [];
      }
    });
  } catch {
    return [];
  }
}

export function saveClients(list, storage) {
  const store = storageOf(storage);
  if (store) store.setItem(CLIENTS_KEY, JSON.stringify(list));
}

// The server the page should tell the user about (host and port), kept next to the clients.
export function loadSqlServer(storage) {
  const store = storageOf(storage);
  try {
    return text(store?.getItem(INDEXSERVER_KEY) ?? '');
  } catch {
    return '';
  }
}

export function saveSqlServer(value, storage) {
  const store = storageOf(storage);
  if (store) store.setItem(INDEXSERVER_KEY, text(value));
}

// A web client answers from its own origin, so it cannot be read with CORS. A no-cors request settles when the host
// answers and rejects when nothing is there: enough to say whether the page can open it.
export async function probeClient(url, fetchImpl = (...args) => fetch(...args)) {
  const started = Date.now();
  try {
    await fetchImpl(url, { method: 'GET', mode: 'no-cors', cache: 'no-store' });
    return { state: 'reachable', ms: Date.now() - started };
  } catch (error) {
    return { state: 'unreachable', detail: error.message, ms: Date.now() - started };
  }
}
