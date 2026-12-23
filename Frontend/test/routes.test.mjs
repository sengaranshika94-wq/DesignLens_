import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import React from 'react';
import { StaticRouter } from 'react-router-dom/server.js';
import { renderToPipeableStream } from 'react-dom/server';
import { createServer } from 'vite';

async function render(Component, path) {
  const output = new PassThrough();
  const app = React.createElement(StaticRouter, { location: path }, React.createElement(Component));
  const html = new Promise((resolve, reject) => {
    let text = '';
    output.on('data', chunk => { text += chunk.toString(); });
    output.on('end', () => resolve(text));
    const stream = renderToPipeableStream(app, {
      onAllReady() { stream.pipe(output); },
      onError: reject,
    });
  });
  return html;
}

test('public routes render outside the protected dashboard', async () => {
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  try {
    const { default: Routes } = await server.ssrLoadModule('/src/routes/AppRoutes.jsx');
    const missing = await render(Routes, '/does-not-exist');
    assert.match(missing, /Page not found/);
    assert.match(missing, /Return to DesignLens/);
    const shared = await render(Routes, '/shared/example');
    assert.match(shared, /Loading shared report/);
    assert.doesNotMatch(shared, /Page not found|Logout|Re-analyze/);
    const { RealResultsPage } = await server.ssrLoadModule('/src/pages/ResultsPage.jsx');
    const analysis = { design: { title: 'Sample audit' }, overallScore: 75, issues: [] };
    const report = await render(() => React.createElement(RealResultsPage, { analysis, shared: true }), '/shared/example');
    assert.match(report, /Sample audit/);
    assert.doesNotMatch(report, /Create public link|Re-analyze|Back to history/);
    const owner = await render(() => React.createElement(RealResultsPage, { analysis }), '/results/example');
    assert.match(owner, /Create public link/);
    assert.match(owner, /Re-analyze/);
    const paired = {
      ...analysis,
      design: { title: 'Phone', sourceHost: 'example.com', device: 'mobile', screenshotUrl: '/mobile.jpg' },
      companion: { device: 'desktop', id: 'peer' },
    };
    for (const isShared of [true, false]) {
      const view = await render(() => React.createElement(RealResultsPage, {
        analysis: paired, shared: isShared,
      }), '/results/phone');
      assert.match(view, /Mobile .*390 px wide/);
      assert.equal(view.includes('Device reports'), !isShared);
    }
    const issue = {
      title: 'Tight spacing', category: 'layout', severity: 'medium', description: 'Text overlaps',
      recommendation: 'Increase the gap', position: { x: 30, y: 45 },
    };
    for (const captured of [true, false]) {
      const design = { title: 'Audit', screenshotUrl: '/test.jpg', sourceHost: captured ? 'example.com' : undefined };
      const element = captured ? { tag: 'button', label: 'Explore', w: 8, h: 3 } : undefined;
      const result = (await render(() => React.createElement(RealResultsPage, {
        analysis: { ...analysis, design, issues: [{ ...issue, element }, { ...issue, title: 'Margins', pageWide: true }] }, shared: true,
      }), '/shared/report')).replaceAll('<!-- -->', '');
      assert.match(result, /Finding 1: Tight spacing/);
      assert.match(result, /Increase the gap/);
      assert.match(result, /Show marker 1/);
      assert.match(result, /Page-wide finding/);
      assert.doesNotMatch(result, /Show marker 2/);
      assert.match(result, captured ? /button .*Explore/ : /Uploaded screenshot/);
    }
  } finally {
    await server.close();
  }
});

test('overlapping findings remain independently selectable at the edge', async () => {
  const { markerLayout } = await import('../src/lib/markerLayout.js');
  const points = markerLayout(Array(5).fill({position: {x:0, y:0}}), 320, 180);
  for (const point of points) {
    assert.equal(point.x, 0);
    assert.equal(point.y, 0);
    assert.ok(point.left >= 15 && point.top >= 15);
    for (const other of points) {
      if (point !== other) assert.ok(Math.hypot(point.left - other.left, point.top - other.top) >= 33);
    }
  }
});

test('measured text stays clear of badges at fit width and zoom', async () => {
  const { markerLayout } = await import('../src/lib/markerLayout.js');
  const marker = { position: { x: 50, y: 96.51 }, element: { w: 60, h: 2 } };
  for (const width of [320, 720, 1440]) {
    const height = width * 1101 / 1440;
    const [point] = markerLayout([marker], width, height);
    assert.equal(point.x, width / 2);
    assert.equal(point.y, height * 96.51 / 100);
    assert.ok(Math.abs(point.top - point.y) >= height * 0.01 + 18);
  }
});
