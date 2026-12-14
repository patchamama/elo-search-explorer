// Runs one query against every active source. One endpoint failing never hides the answer of another.
import { searchElo, probeElo, EndpointError } from './elo.js';
import { searchElastic, probeElastic } from './elastic.js';

const stateOf = (error) => (error instanceof EndpointError && error.state === 'refused' ? 'refused' : 'unreachable');

export async function searchOne(source, query, { fetchImpl, max = 25, fields = [] } = {}) {
  try {
    const answer = source.kind === 'elastic'
      ? await searchElastic(source, { query, size: max, fields }, fetchImpl)
      : await searchElo(source, { query, max }, fetchImpl);
    return { source, state: 'ok', error: '', hits: answer.hits, total: answer.total, took: answer.took };
  } catch (error) {
    return { source, state: stateOf(error), error: error.message, hits: [], total: 0, took: 0 };
  }
}

export async function runSearch(sources, query, options = {}) {
  const active = sources.filter((source) => source.active !== false);
  // Every source runs at once; each one carries its own verdict.
  return Promise.all(active.map((source) => searchOne(source, query, options)));
}

export async function testSource(source, { fetchImpl } = {}) {
  try {
    const verdict = source.kind === 'elastic' ? await probeElastic(source, fetchImpl) : await probeElo(source, fetchImpl);
    return { state: 'ok', detail: verdict.detail, ms: verdict.ms };
  } catch (error) {
    return { state: stateOf(error), detail: error.message, ms: 0 };
  }
}

// What the page says about a source state, in one place.
export function describeState(state) {
  if (state === 'ok') return 'answers';
  if (state === 'refused') return 'the endpoint answered with an error';
  if (state === 'unreachable') return 'no answer: network or CORS';
  return 'not checked yet';
}
