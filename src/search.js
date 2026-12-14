// One query, every active source, one verdict each. With an Elasticsearch URL the search goes through the iSearch
// index the connectors keep; without it, through the Index Server (findDirect), exactly like the original page.
import { EndpointError, searchElo, probeElo, readElo } from './elo.js';
import { describeDocument, documentsFrom, lookupEntries, mappingFields, probeElastic, search } from './elastic.js';

const stateOf = (error) => (error instanceof EndpointError && error.state === 'refused' ? 'refused' : 'unreachable');

export async function searchOne(source, query, { fetchImpl, size = 25 } = {}) {
  const started = Date.now();
  try {
    if (source.esUrl) {
      const { hits, took } = await search(source, query, { size, fetchImpl });
      const guids = [...new Set(hits.map((hit) => hit.fields?.sord_guid?.[0] ?? hit._id).filter(Boolean))];
      const entries = await lookupEntries(source, guids, { fetchImpl });
      const documents = documentsFrom(hits, entries).map(describeDocument);
      return { source, state: 'ok', error: '', documents, took, engine: 'elasticsearch' };
    }
    const { hits, took } = await searchElo(source, { query, max: size }, fetchImpl);
    const documents = hits.map((hit) => describeDocument({ guid: hit.id, fields: { title_none: [hit.name], sord_maskName: [hit.mask] }, highlight: {} }));
    return { source, state: 'ok', error: '', documents, took, engine: 'indexserver' };
  } catch (error) {
    return { source, state: stateOf(error), error: error.message, documents: [], took: Date.now() - started, engine: source.esUrl ? 'elasticsearch' : 'indexserver' };
  }
}

export async function runSearch(sources, query, options = {}) {
  const active = sources.filter((source) => source.active !== false);
  // Every source runs at once; each one carries its own verdict.
  return Promise.all(active.map((source) => searchOne(source, query, options)));
}

export async function readObject(source, guid, { fetchImpl } = {}) {
  return readElo(source, guid, fetchImpl);
}

export async function indexFields(source, { fetchImpl } = {}) {
  return mappingFields(source, { fetchImpl });
}

export async function testSource(source, { fetchImpl } = {}) {
  try {
    const verdict = source.esUrl ? await probeElastic(source, fetchImpl) : await probeElo(source, fetchImpl);
    return { state: 'ok', detail: verdict.detail, ms: verdict.ms };
  } catch (error) {
    return { state: stateOf(error), detail: error.message, ms: 0 };
  }
}

export function describeState(state) {
  if (state === 'ok') return 'answers';
  if (state === 'refused') return 'the endpoint answered with an error';
  if (state === 'unreachable') return 'no answer: network or CORS';
  return 'not checked yet';
}
