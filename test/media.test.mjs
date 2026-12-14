import test from 'node:test';
import assert from 'node:assert/strict';
import { EndpointError } from '../src/elo.js';
import { kindOf, mediaQuery, mediaSource, mimeOf, playable } from '../src/media.js';

const source = { id: 's', name: 'Lab', url: 'http://elo:9090/ix-Repo', user: 'Administrator', password: 'elo' };

const bytes = (text) => async () => new Blob([text], { type: '' });

test('the extensions say audio or video, and anything else says nothing', () => {
  assert.equal(kindOf('mp3'), 'audio');
  assert.equal(kindOf('.WAV'), 'audio');
  assert.equal(kindOf('mp4'), 'video');
  assert.equal(kindOf('MPEG'), 'video');
  assert.equal(kindOf('pdf'), '');
  assert.equal(kindOf(''), '');
  assert.equal(mimeOf('mp3'), 'audio/mpeg');
  assert.equal(mimeOf('webm'), 'video/webm');
  assert.equal(mimeOf('nope'), 'application/octet-stream');
});

test('the list buttons send the query syntax the explorer already uses', () => {
  assert.match(mediaQuery('audio'), /^elo_ext:\(mp3 OR wav OR ogg/);
  assert.match(mediaQuery('video'), /^elo_ext:\(mp4 OR webm OR mov/);
});

test('a hit is playable only with a media extension and a stream URL', () => {
  assert.equal(playable({ ext: 'mp3', streamUrl: 'http://elo:9090/ix-Repo/rest/getstream?x=1' }), true);
  assert.equal(playable({ ext: 'mp4', streamUrl: '/rest/getstream?x=1' }), true);
  assert.equal(playable({ ext: 'mp3' }), false, 'no stream URL, nothing to play');
  assert.equal(playable({ ext: 'pdf', streamUrl: 'http://elo:9090/x' }), false);
  assert.equal(playable({}), false);
});

test('the bytes come from the Indexserver host, with the credentials of the source', async () => {
  const calls = [];
  const media = await mediaSource(source, { ext: 'mp3', streamUrl: 'http://elo:9090/ix-Repo/rest/getstream?ticket=T' }, {
    fetchImpl: async (url, init) => { calls.push({ url, init }); return { ok: true, status: 200, blob: bytes('ID3') }; },
  });
  assert.equal(calls[0].url, 'http://elo:9090/ix-Repo/rest/getstream?ticket=T');
  assert.equal(calls[0].init.headers.authorization, `Basic ${Buffer.from('Administrator:elo').toString('base64')}`);
  assert.equal(media.kind, 'audio');
  assert.equal(media.type, 'audio/mpeg');
  assert.ok(media.url.startsWith('blob:'), 'the player gets a Blob URL, never the credentials');
});

test('a stream on another host is refused, and a failure says which kind it was', async () => {
  await assert.rejects(
    () => mediaSource(source, { ext: 'mp3', streamUrl: 'http://other:9090/ix-Repo/rest/getstream' }, { fetchImpl: async () => { throw new Error('must not be called'); } }),
    /Refusing to send credentials to another host/,
  );
  await assert.rejects(
    () => mediaSource(source, { ext: 'mp4', streamUrl: 'http://elo:9090/ix-Repo/rest/x' }, { fetchImpl: async () => ({ ok: false, status: 403 }) }),
    (error) => error instanceof EndpointError && error.state === 'refused' && /403/.test(error.message),
  );
  await assert.rejects(
    () => mediaSource(source, { ext: 'mp4', streamUrl: 'http://elo:9090/ix-Repo/rest/x' }, { fetchImpl: async () => { throw new TypeError('Failed to fetch'); } }),
    (error) => error.state === 'unreachable',
  );
  await assert.rejects(() => mediaSource(source, { ext: 'mp3' }, { fetchImpl: async () => { throw new Error('never'); } }), /no stream URL/);
});
