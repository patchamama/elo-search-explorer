// Sources and history live in this browser only. Nothing here talks to the network.
export const SOURCES_KEY = 'elo-search-explorer.sources.v1';
export const HISTORY_KEY = 'elo-search-explorer.history.v1';
export const KINDS = ['elo', 'elastic'];
export const MAX_HISTORY = 20;

const text = (value) => String(value ?? '').trim();

// A source is what the page needs to reach one endpoint. Validation happens here so the UI never stores a broken one.
export function normalizeSource(input = {}, { id } = {}) {
  const kind = KINDS.includes(input.kind) ? input.kind : 'elo';
  const url = text(input.url);
  if (!url) throw new Error('The URL is required');
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('The URL must be absolute, for example https://elo.example:9090/ix-Repository');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('The URL must start with http or https');
  return {
    id: id || text(input.id) || globalThis.crypto.randomUUID(),
    kind,
    label: text(input.label) || (kind === 'elo' ? 'ELO Indexserver' : 'Elasticsearch'),
    url: url.replace(/\/+$/, ''),
    index: kind === 'elastic' ? text(input.index) || 'repository' : '',
    user: text(input.user),
    password: String(input.password ?? ''),
    apiKey: kind === 'elastic' ? text(input.apiKey) : '',
    active: input.active !== false,
  };
}

export function mergeSource(list, source) {
  const index = list.findIndex((entry) => entry.id === source.id);
  if (index === -1) return [...list, source];
  const copy = [...list];
  copy[index] = source;
  return copy;
}

export function removeSource(list, id) {
  return list.filter((entry) => entry.id !== id);
}

function storageOf(storage) {
  if (storage) return storage;
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function loadSources(storage) {
  const store = storageOf(storage);
  if (!store) return [];
  try {
    const parsed = JSON.parse(store.getItem(SOURCES_KEY) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    // One broken entry must not hide the others.
    return parsed.flatMap((entry) => {
      try {
        return [normalizeSource(entry, { id: text(entry?.id) || undefined })];
      } catch {
        return [];
      }
    });
  } catch {
    return [];
  }
}

export function saveSources(list, storage) {
  const store = storageOf(storage);
  if (!store) return;
  store.setItem(SOURCES_KEY, JSON.stringify(list));
}

export function loadHistory(storage) {
  const store = storageOf(storage);
  if (!store) return [];
  try {
    const parsed = JSON.parse(store.getItem(HISTORY_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((entry) => typeof entry === 'string') : [];
  } catch {
    return [];
  }
}

// Newest first, no repeats, capped: the history is a convenience, never the source of truth.
export function pushHistory(list, query, max = MAX_HISTORY) {
  const clean = text(query);
  if (!clean) return list;
  return [clean, ...list.filter((entry) => entry !== clean)].slice(0, max);
}

export function saveHistory(list, storage) {
  const store = storageOf(storage);
  if (!store) return;
  store.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, MAX_HISTORY)));
}

// Export leaves the secrets behind: the file can travel, the passwords cannot.
export function exportSources(list) {
  return JSON.stringify(list.map(({ password, apiKey, ...rest }) => rest), null, 2);
}
