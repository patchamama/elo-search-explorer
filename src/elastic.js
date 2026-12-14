// The Elasticsearch client: the same HTTPS call the ELO connectors use, or any cluster that allows this origin.
import { EndpointError, basicToken } from './elo.js';

export function esBase(url) {
  return String(url ?? '').trim().replace(/\/+$/, '');
}

export function indexOf(source) {
  return String(source?.index ?? '').trim() || 'repository';
}

// Without explicit fields a wildcard query searches everything, which is what an unknown index needs.
export function searchBody(query, { fields = [], size = 25 } = {}) {
  const target = fields.length ? fields : ['*'];
  const body = { size, track_total_hits: true, query: { multi_match: { query: String(query ?? ''), fields: target, type: 'best_fields' } } };
  // Highlighting a wildcard is not accepted everywhere: only ask for it when the fields are known.
  if (fields.length) body.highlight = { fields: Object.fromEntries(fields.map((field) => [field, {}])) };
  return body;
}

const TITLE_FIELDS = ['title_none', 'sord_name', 'name', 'title', 'filename', 'subject'];

export function toHit(hit = {}) {
  const source = hit.fields ?? hit._source ?? {};
  const title = TITLE_FIELDS.map((field) => source[field]).find((value) => value !== undefined && value !== null);
  return {
    id: hit._id ?? '',
    index: hit._index ?? '',
    score: typeof hit._score === 'number' ? hit._score : null,
    title: Array.isArray(title) ? String(title[0]) : String(title ?? hit._id ?? ''),
    fields: source,
  };
}

function authHeaders(source) {
  const headers = { 'content-type': 'application/json', accept: 'application/json' };
  if (source.apiKey) headers.authorization = `ApiKey ${source.apiKey}`;
  else if (source.user) headers.authorization = `Basic ${basicToken(source.user, source.password)}`;
  return headers;
}

async function request(source, path, init, fetchImpl) {
  const url = `${esBase(source.url)}${path}`;
  try {
    return await fetchImpl(url, init);
  } catch (error) {
    throw new EndpointError('unreachable', `${url}: ${error.message}`);
  }
}

export async function searchElastic(source, { query = '', size = 25, fields = [] } = {}, fetchImpl = (...args) => fetch(...args)) {
  const started = Date.now();
  const response = await request(source, `/${encodeURIComponent(indexOf(source))}/_search`, {
    method: 'POST',
    headers: authHeaders(source),
    body: JSON.stringify(searchBody(query, { fields, size })),
  }, fetchImpl);
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // reported below
  }
  if (!response.ok || !json?.hits) {
    const reason = json?.error?.reason ?? json?.error?.root_cause?.[0]?.reason ?? text.slice(0, 200);
    throw new EndpointError('refused', `_search failed (HTTP ${response.status}): ${String(reason).slice(0, 200)}`);
  }
  const raw = json.hits.total;
  return {
    hits: (json.hits.hits ?? []).map(toHit),
    total: typeof raw === 'number' ? raw : raw?.value ?? (json.hits.hits ?? []).length,
    took: json.took ?? Date.now() - started,
  };
}

// The cluster answers at its root with its name and version: no index needed, no query written.
export async function probeElastic(source, fetchImpl = (...args) => fetch(...args)) {
  const started = Date.now();
  const response = await request(source, '/', { headers: authHeaders(source) }, fetchImpl);
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // reported below
  }
  if (!response.ok) {
    throw new EndpointError('refused', `the cluster answered HTTP ${response.status}: ${String(json?.error?.reason ?? text).slice(0, 200)}`);
  }
  const name = json?.cluster_name ?? json?.name ?? 'the cluster';
  const version = json?.version?.number ? ` ${json.version.number}` : '';
  return { state: 'ok', detail: `${name}${version} answered`, ms: Date.now() - started };
}
