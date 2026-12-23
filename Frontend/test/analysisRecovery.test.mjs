import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('a lost analysis response uses saved state before retrying', async t => {
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  try {
    const { default: api } = await server.ssrLoadModule('/src/services/api.js');
    const { analyzeDesign } = await server.ssrLoadModule('/src/services/analysisService.js');
    let status = 'analyzing';
    let attempts = 0;
    const post = t.mock.method(api, 'post', async (_url, _body, options) => {
      assert.equal(options.timeout, 42000);
      if (++attempts === 4) return { data: { analysis: { _id: 'new' } } };
      throw new Error('Lost response');
    });
    t.mock.method(api, 'get', async url => url.startsWith('/designs/')
      ? { data: { design: { status } } }
      : { data: { analyses: [{ _id: 'saved' }] } });
    assert.deepEqual(await analyzeDesign('abc'), { queued: true });
    status = 'completed';
    assert.equal((await analyzeDesign('abc')).analysis._id, 'saved');
    assert.equal(post.mock.callCount(), 2);
    status = 'pending';
    assert.equal((await analyzeDesign('abc')).analysis._id, 'new');
    assert.equal(post.mock.callCount(), 4);
  } finally {
    await server.close();
  }
});
