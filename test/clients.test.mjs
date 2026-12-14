import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLIENTS_KEY, PRESETS, loadClients, loadSqlServer, mergeClient, normalizeClient, presetOf, probeClient, removeClient,
  saveClients, saveSqlServer,
} from '../src/clients.js';

const fakeStorage = () => {
  const map = new Map();
  return { getItem: (key) => (map.has(key) ? map.get(key) : null), setItem: (key, value) => map.set(key, String(value)) };
};

test('the presets name the products a browser can actually open', () => {
  assert.deepEqual(PRESETS.map((preset) => preset.kind), ['pgadmin', 'cloudbeaver', 'adminer', 'other']);
  assert.match(presetOf('pgadmin').label, /PostgreSQL/);
  assert.match(presetOf('cloudbeaver').label, /SQL Server/);
  assert.equal(presetOf('nonsense').kind, 'other', 'an unknown kind falls back to the generic one');
});

test('a web client needs a name and an absolute http URL', () => {
  const client = normalizeClient({ kind: 'cloudbeaver', url: 'http://localhost:8978/' });
  assert.equal(client.name, 'CloudBeaver (SQL Server, PostgreSQL)', 'the preset names it when no name is given');
  assert.equal(client.url, 'http://localhost:8978');
  assert.throws(() => normalizeClient({ kind: 'pgadmin' }), /URL of the web client is required/);
  assert.throws(() => normalizeClient({ kind: 'pgadmin', url: 'not a url' }), /must be absolute/);
  assert.throws(() => normalizeClient({ kind: 'pgadmin', url: 'localhost:5050' }), /must start with http or https/);
  assert.throws(() => normalizeClient({ kind: 'pgadmin', url: 'ftp://host' }), /must start with http or https/);
});

test('clients are added, replaced by id, removed and kept in the browser', () => {
  const storage = fakeStorage();
  const pgadmin = normalizeClient({ kind: 'pgadmin', name: 'pgAdmin local', url: 'http://localhost:5050' });
  const beaver = normalizeClient({ kind: 'cloudbeaver', name: 'Beaver', url: 'http://localhost:8978' });
  let clients = mergeClient([], pgadmin);
  clients = mergeClient(clients, beaver);
  assert.deepEqual(clients.map((client) => client.name), ['pgAdmin local', 'Beaver']);
  clients = mergeClient(clients, { ...pgadmin, url: 'http://db.example:5050' });
  assert.equal(clients.length, 2);
  assert.equal(clients[0].url, 'http://db.example:5050');
  saveClients(clients, storage);
  assert.deepEqual(loadClients(storage).map((client) => client.name), ['pgAdmin local', 'Beaver']);
  assert.deepEqual(removeClient(clients, pgadmin.id).map((client) => client.name), ['Beaver']);

  // One broken entry must not hide the good ones.
  storage.setItem(CLIENTS_KEY, JSON.stringify([{ kind: 'pgadmin', url: 'nope' }, beaver]));
  assert.deepEqual(loadClients(storage).map((client) => client.name), ['Beaver']);
});

test('the SQL Server address the client is pointed at is kept too', () => {
  const storage = fakeStorage();
  assert.equal(loadSqlServer(storage), '');
  saveSqlServer('tcp://sql.example:1433', storage);
  assert.equal(loadSqlServer(storage), 'tcp://sql.example:1433');
});

test('probing a web client says reachable or no answer, without needing CORS', async () => {
  // A no-cors request settles when the host answers and rejects when nothing is there.
  assert.equal((await probeClient('http://localhost:8978', async () => ({ type: 'opaque' }))).state, 'reachable');
  const down = await probeClient('http://localhost:9', async () => { throw new TypeError('Failed to fetch'); });
  assert.equal(down.state, 'unreachable');
  assert.match(down.detail, /Failed to fetch/);
  assert.ok(down.ms >= 0);
});
