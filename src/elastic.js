// The Elasticsearch side of the explorer: the iSearch index the ELO connectors keep, queried the way the original
// page queried it (query_string, stored fields, highlights), plus the index mapping and the entry lookup.
import { EndpointError, basicToken } from './elo.js';

export function esBase(url) {
  return String(url ?? '').trim().replace(/\/+$/, '');
}

export function indexOf(source) {
  return String(source?.index ?? '').trim() || 'repository';
}

// The body the page shows in its editable box: exactly what the server sent before.
export function requestBody(query, size = 25) {
  return {
    size,
    query: { query_string: { query: String(query ?? ''), default_operator: 'AND' } },
    stored_fields: ['*'],
    highlight: { require_field_match: false, fields: { '*': { fragment_size: 160, number_of_fragments: 3 } } },
  };
}

const first = (hit, name) => hit.fields?.[name]?.[0];

// One document per entry, with the fields and the highlights the index answered, keyed by GUID.
export function documentsFrom(hits = [], entries = new Map()) {
  const docs = new Map();
  for (const hit of hits) {
    const guid = first(hit, 'sord_guid') || hit._id;
    if (!guid) continue;
    const doc = docs.get(guid) ?? { guid, fields: { ...(entries.get(guid) ?? {}) }, highlight: {} };
    Object.assign(doc.fields, hit.fields ?? {});
    Object.assign(doc.highlight, hit.highlight ?? {});
    docs.set(guid, doc);
  }
  return [...docs.values()];
}

// The name the card shows, the id the Indexserver knows and the form of the entry.
export function describeDocument(doc) {
  const get = (name) => doc.fields?.[name]?.[0];
  const name = get('title_none') || get('title_en') || get('name') || '(content)';
  const ext = get('elo_ext') || /\.(\w+)$/.exec(name)?.[1] || '';
  return { guid: doc.guid, name, ext, mask: get('sord_maskName') || '', id: get('elo_id') ?? '', fields: doc.fields ?? {}, highlight: doc.highlight ?? {} };
}

function authHeaders(source, elastic = true) {
  const headers = { 'content-type': 'application/json', accept: 'application/json' };
  const user = elastic ? source.esUser || source.user : source.user;
  const password = elastic ? source.esPassword || source.password : source.password;
  if (user) headers.authorization = `Basic ${basicToken(user, password)}`;
  return headers;
}

async function request(source, path, init, fetchImpl) {
  const url = `${esBase(source.esUrl)}${path}`;
  try {
    return await fetchImpl(url, init);
  } catch (error) {
    throw new EndpointError('unreachable', `${url}: ${error.message}`);
  }
}

async function jsonOf(response, what) {
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // reported below
  }
  if (!response.ok) {
    const reason = json?.error?.root_cause?.[0]?.reason ?? json?.error?.reason ?? text.slice(0, 200);
    throw new EndpointError('refused', `${what} failed (HTTP ${response.status}): ${String(reason).slice(0, 200)}`);
  }
  return json ?? {};
}

export async function search(source, query, { size = 25, fetchImpl = (...args) => fetch(...args) } = {}) {
  const started = Date.now();
  const response = await request(source, `/${encodeURIComponent(indexOf(source))}/_search`, {
    method: 'POST',
    headers: authHeaders(source),
    body: JSON.stringify(requestBody(query, size)),
  }, fetchImpl);
  const json = await jsonOf(response, '_search');
  if (!json.hits) throw new EndpointError('refused', '_search answered without hits');
  return { hits: json.hits.hits ?? [], took: json.took ?? Date.now() - started };
}

// Content and entry are indexed apart: the entries of the hits are read with one terms filter.
export async function lookupEntries(source, guids, { fetchImpl = (...args) => fetch(...args) } = {}) {
  const entries = new Map();
  if (!guids.length) return entries;
  const response = await request(source, `/${encodeURIComponent(indexOf(source))}/_search`, {
    method: 'POST',
    headers: authHeaders(source),
    body: JSON.stringify({ size: 100, stored_fields: ['*'], query: { bool: { filter: [{ terms: { sord_guid: guids } }] } } }),
  }, fetchImpl);
  const json = await jsonOf(response, '_search (entries)');
  for (const hit of json.hits?.hits ?? []) {
    const guid = first(hit, 'sord_guid') ?? hit._id;
    if (guid) entries.set(guid, hit.fields ?? {});
  }
  return entries;
}

// The field names and types, so a query can name them.
export async function mappingFields(source, { fetchImpl = (...args) => fetch(...args) } = {}) {
  const response = await request(source, `/${encodeURIComponent(indexOf(source))}/_mapping`, { headers: authHeaders(source) }, fetchImpl);
  const json = await jsonOf(response, '_mapping');
  const names = new Set();
  for (const index of Object.values(json)) {
    for (const [name, definition] of Object.entries(index.mappings?.properties ?? {})) names.add(`${name} (${definition.type})`);
  }
  return [...names].sort();
}

// The editable request: exactly the body the user wrote, sent to the configured cluster and index.
export async function runBody(source, body, { fetchImpl = (...args) => fetch(...args) } = {}) {
  const response = await request(source, `/${encodeURIComponent(indexOf(source))}/_search`, {
    method: 'POST',
    headers: authHeaders(source),
    body: JSON.stringify(body),
  }, fetchImpl);
  return jsonOf(response, '_search');
}

export async function probeElastic(source, fetchImpl = (...args) => fetch(...args)) {
  const started = Date.now();
  const response = await request(source, '/', { headers: authHeaders(source) }, fetchImpl);
  const json = await jsonOf(response, 'the cluster root').catch(() => ({}));
  const name = json.cluster_name ?? json.name ?? 'the cluster';
  const version = json.version?.number ? ` ${json.version.number}` : '';
  return { state: 'ok', detail: `${name}${version} answered`, ms: Date.now() - started };
}
