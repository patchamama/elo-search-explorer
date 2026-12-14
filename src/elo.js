// The ELO Indexserver client: one REST endpoint, Basic authentication, JSON in and out.
export const SORD_ALL = { bset: '-1' };

// In ELO the REST service lives under the web application: http://host:9090/ix-Repository/rest/IXServicePortIF/<method>.
// So the base is the web application, and whatever part of the REST path somebody pasted is dropped.
export function eloBase(url) {
  return String(url ?? '').trim().replace(/\/+$/, '').replace(/\/rest(\/IXServicePortIF)?$/i, '').replace(/\/IXServicePortIF$/i, '');
}

export function searchBody(query, max = 25) {
  const words = String(query ?? '').trim();
  return {
    findInfo: words
      ? { findDirect: { query: words, searchInSordName: true, searchInFulltext: true, searchInMemo: true, searchInIndex: true } }
      : { findByType: { typeDocuments: true } },
    max,
    sordZ: SORD_ALL,
  };
}

export function toHit(sord = {}) {
  return { id: sord.guid ?? '', name: sord.name ?? '', mask: sord.maskName ?? '' };
}

// The web client of the same host opens the object this way.
export function webLink(url, guid) {
  const id = String(guid ?? '').startsWith('(') ? String(guid) : `(${guid})`;
  return `${eloBase(url)}/plugin/de.elo.ix.plugin.proxy/web/pages/startup.jsp?guid=${id}`;
}

export function basicToken(user, password) {
  let binary = '';
  for (const byte of new TextEncoder().encode(`${user}:${password ?? ''}`)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

// 'unreachable' is the network or CORS; 'refused' means the endpoint answered and said no.
export class EndpointError extends Error {
  constructor(state, message) {
    super(message);
    this.name = 'EndpointError';
    this.state = state;
  }
}

export async function callIx(source, operation, body, fetchImpl = (...args) => fetch(...args)) {
  const url = `${eloBase(source.url)}/rest/IXServicePortIF/${operation}`;
  const headers = { 'content-type': 'application/json', accept: 'application/json' };
  if (source.user) headers.authorization = `Basic ${basicToken(source.user, source.password)}`;
  let response;
  try {
    response = await fetchImpl(url, { method: 'POST', headers, body: JSON.stringify(body) });
  } catch (error) {
    throw new EndpointError('unreachable', `${operation}: ${error.message}`);
  }
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // reported below
  }
  if (!response.ok || !json || json.exception) {
    // Session tickets must never be shown: they are redacted the way the server does it.
    const detail = String(json?.exception?.message ?? json?.exception ?? text).replace(/(ticket\s*[:=]\s*)[^\]\s&"',;<]+/gi, '$1***').slice(0, 200);
    throw new EndpointError('refused', `${operation} failed (HTTP ${response.status}): ${detail}`);
  }
  return json.result;
}

export async function searchElo(source, { query = '', max = 25 } = {}, fetchImpl) {
  const started = Date.now();
  const result = await callIx(source, 'findFirstSords', searchBody(query, max), fetchImpl);
  // IX keeps the search open until it is closed; ignoring the failure keeps a result that already arrived.
  if (result?.searchId) await callIx(source, 'findClose', { searchId: result.searchId }, fetchImpl).catch(() => {});
  const hits = (result?.sords ?? []).map(toHit).filter((hit) => hit.id);
  return { hits, total: hits.length, took: Date.now() - started };
}

const pathOf = (sord) => (sord?.refPaths?.[0]?.pathAsString ?? '').split('\u00b6').filter(Boolean).join(' / ');

export async function readElo(source, guid, fetchImpl) {
  const id = String(guid ?? '').trim();
  if (!id) throw new Error('Choose a hit first');
  const editInfoZ = { bset: '-1', sordZ: SORD_ALL };
  let info;
  try {
    info = await callIx(source, 'checkoutDoc', { objId: id, lockZ: { bset: '0' }, editInfoZ }, fetchImpl);
  } catch {
    // Folders and entries without a document answer only to checkoutSord.
    info = await callIx(source, 'checkoutSord', { objId: id, lockZ: { bset: '0' }, editInfoZ }, fetchImpl);
  }
  const sord = info?.sord ?? {};
  const fields = Object.fromEntries((sord.objKeys ?? []).filter((key) => key.data?.length).map((key) => [key.name, key.data.join(' | ')]));
  const doc = info?.document?.docs?.[0] ?? {};
  const ext = String(doc.ext ?? '').toLowerCase();
  // The Indexserver hands out the stream of the document: the page can read the bytes itself for an audio or video.
  const streamUrl = doc.url ?? '';
  return { id: sord.guid ?? id, name: sord.name ?? '', mask: sord.maskName ?? '', ext, streamUrl, path: pathOf(sord), webUrl: webLink(source.url, sord.guid ?? id), fields };
}

// The Indexserver hands out an upload URL for each document; the page posts the bytes there and nowhere else.
export async function uploadTo(source, issuedUrl, blob, fetchImpl = (...args) => fetch(...args)) {
  const base = new URL(`${eloBase(source.url)}/`);
  const target = new URL(String(issuedUrl), base);
  if (target.origin !== base.origin) throw new Error('Refusing to send credentials to another host');
  const headers = { 'content-type': 'application/octet-stream' };
  if (source.user) headers.authorization = `Basic ${basicToken(source.user, source.password)}`;
  const response = await fetchImpl(target.href, { method: 'POST', headers, body: blob });
  if (!response.ok) throw new Error(`Upload failed (HTTP ${response.status})`);
  return response.text();
}

// The client the samples module uses: the same Indexserver operations, one object.
export const ixClient = (source, fetchImpl) => ({
  call: (operation, body) => callIx(source, operation, body, fetchImpl),
  upload: (issuedUrl, blob) => uploadTo(source, issuedUrl, blob, fetchImpl),
});

// A read-only probe: one child of the root is enough to prove URL, credentials and CORS.
export async function probeElo(source, fetchImpl) {
  const started = Date.now();
  const result = await callIx(source, 'findFirstSords', { findInfo: { findChildren: { parentId: '1' } }, max: 1, sordZ: { bset: '0' } }, fetchImpl);
  if (result?.searchId) await callIx(source, 'findClose', { searchId: result.searchId }, fetchImpl).catch(() => {});
  return { state: 'ok', detail: 'the Indexserver answered', ms: Date.now() - started };
}
