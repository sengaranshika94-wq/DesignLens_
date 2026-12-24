import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('signup retries a lost response with the same identity and bounds every attempt', async (t) => {
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  try {
    const { default: api } = await server.ssrLoadModule('/src/services/api.js');
    const { registerUser } = await server.ssrLoadModule('/src/services/authService.js');
    const bodies = [];
    let fail = false;
    t.mock.method(api, 'post', async (url, body, config) => {
      assert.equal(url, '/auth/register');
      assert.equal(config.timeout, 20000);
      bodies.push(body);
      if (bodies.length === 1) throw { code: 'ERR_NETWORK' };
      if (fail) throw { response: { status: 409 } };
      return { data: { user: { id: 'saved' } } };
    });
    const requestId = crypto.randomUUID();
    assert.equal(
      (await registerUser({ username: 'test', password: 'Example123' }, requestId)).user.id,
      'saved',
    );
    assert.deepEqual(bodies[0], bodies[1]);
    assert.equal(bodies[0].requestId, requestId);
    fail = true;
    await assert.rejects(registerUser({ username: 'test', password: 'Different123' }, crypto.randomUUID()));
    assert.equal(bodies.length, 3);
  } finally {
    await server.close();
  }
});
