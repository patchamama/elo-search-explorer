// Sources and history live in this browser only: the same fields the explorer had, without a backend to hold them.
export const SOURCES_KEY = 'eloSearchSources';
export const HISTORY_KEY = 'eloSearchHistory';
export const MAX_HISTORY = 20;

const text = (value) => String(value ?? '').trim();

// One source is one ELO installation. The Elasticsearch URL is optional: with it the search goes through the
// iSearch index the connectors maintain; without it, through the Index Server (findDirect).
export function normalizeSource(input = {}, { id } = {}) {
  const url = text(input.url);
  if (!url) throw new Error('The Indexserver URL is required, for example http://host:9090/repository/ix');
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('The Indexserver URL must be absolute, for example http://host:9090/repository/ix');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('The URLs must start with http or https');
  const esUrl = text(input.esUrl);
  if (esUrl) {
    let es;
    try {
      es = new URL(esUrl);
    } catch {
      throw new Error('The Elasticsearch URL must be absolute, for example https://host:9200');
    }
    if (!['http:', 'https:'].includes(es.protocol)) throw new Error('The URLs must start with http or https');
  }
  return {
    id: id || text(input.id) || globalThis.crypto.randomUUID(),
    name: text(input.name) || 'ELO source',
    url: url.replace(/\/+$/, ''),
    user: text(input.user),
    password: String(input.password ?? ''),
    esUrl: esUrl.replace(/\/+$/, ''),
    esUser: text(input.esUser),
    esPassword: String(input.esPassword ?? ''),
    active: input.active !== false,
  };
}

export const mergeSource = (list, source) => {
  const index = list.findIndex((entry) => entry.id === source.id);
  if (index === -1) return [...list, source];
  const copy = [...list];
  copy[index] = source;
  return copy;
};

export const removeSource = (list, id) => list.filter((entry) => entry.id !== id);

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
  if (store) store.setItem(SOURCES_KEY, JSON.stringify(list));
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

export function pushHistory(list, query, max = MAX_HISTORY) {
  const clean = text(query);
  if (!clean) return list;
  return [clean, ...list.filter((entry) => entry !== clean)].slice(0, max);
}

export function saveHistory(list, storage) {
  const store = storageOf(storage);
  if (store) store.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, MAX_HISTORY)));
}

// Export leaves the secrets behind: the file can travel, the passwords cannot.
export function exportSources(list) {
  return JSON.stringify(list.map(({ password, esPassword, ...rest }) => rest), null, 2);
}
