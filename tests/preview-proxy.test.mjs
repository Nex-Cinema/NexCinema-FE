import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import config from '../vite.config.js';

test('private preview pins both loopback origins and never forwards caller-supplied credentials', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'nex-proxy-'));
  const file = join(dir, 'fixture');
  const fixture = 'a'.repeat(64);
  const web = 'http://localhost:39271';
  const env = {
    NEX_API_PROXY_PORT: '39272', NEX_PREVIEW_API_ORIGIN: 'http://127.0.0.1:39272',
    NEX_PREVIEW_WEB_ORIGIN: web, NEX_PREVIEW_VOICE_KEY_FILE: file,
  };
  const previous = new Map(Object.keys(env).map(name => [name, process.env[name]]));
  t.after(async () => {
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await rm(dir, { recursive: true, force: true });
  });
  Object.assign(process.env, env);
  const simulate = ({ path = 'preview-chat', method = 'POST', peer = '::1', ...headers } = {}) => {
    const proxy = new EventEmitter();
    const api = config({ command: 'serve', mode: 'test' }).server.proxy['/api'];
    assert.equal(api.target, env.NEX_PREVIEW_API_ORIGIN);
    api.configure(proxy);
    const outgoing = new Headers({ 'X-Nex-Preview': 'supplied-by-browser' });
    proxy.emit('proxyReq', {
      removeHeader: name => outgoing.delete(name), setHeader: (name, value) => outgoing.set(name, value),
    }, {
      method, url: '/api/v1/assistant/' + path, socket: { remoteAddress: peer },
      headers: { host: 'localhost:39271', origin: web, 'sec-fetch-site': 'same-origin', ...headers },
    });
    return outgoing.get('X-Nex-Preview');
  };
  assert.equal(simulate(), null);
  await writeFile(file, 'invalid');
  assert.equal(simulate(), null);
  await writeFile(file, fixture);
  assert.equal(simulate(), fixture);
  assert.equal(simulate({ method: 'GET', path: 'capabilities', origin: undefined }), fixture);
  assert.equal(simulate({ path: 'preview-call', peer: '127.0.0.1' }), fixture);
  for (const request of [
    { path: 'chat' }, { path: 'preview-call?other=1' }, { method: 'GET' },
    { 'sec-fetch-site': 'cross-site' }, { host: 'localhost:1111' },
    { peer: '192.0.2.1' }, { origin: 'http://localhost:1111' },
  ]) assert.equal(simulate(request), null);
  delete process.env.NEX_PREVIEW_WEB_ORIGIN;
  assert.equal(simulate(), null);
  process.env.NEX_PREVIEW_WEB_ORIGIN = web;
  process.env.NEX_PREVIEW_API_ORIGIN = 'http://127.0.0.1:1234';
  assert.equal(simulate(), null);
});
