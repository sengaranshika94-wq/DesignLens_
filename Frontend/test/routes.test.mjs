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
      design: { title: 'Phone', sourceHost: 'example.com', device: 'mobile', screenshotUrl: '/mobile.jpg', audit: { lab:{scores:{performance:87},findings:[]}, axe:{passed:8,review:1,violations:[]}, responsive:{layoutWidth:390,viewport:true,overflow:0} } },
      companion: { device: 'desktop', id: 'peer' },
    };
    for (const isShared of [true, false]) {
      const view = await render(() => React.createElement(RealResultsPage, {
        analysis: paired, shared: isShared,
      }), '/results/phone');
      assert.match(view, /Mobile .*390 px wide/);
      assert.equal(view.includes('Device reports'), !isShared);
      assert.equal(view.includes('Generate preview'), !isShared);
      assert.match(view, /Browser audit/);
      assert.match(view, /axe accessibility/);
      assert.match(view, /No horizontal overflow detected/);
    }
    const issue = {
      source: 'review', confidence: 2, measurement: 'Horizontal gap 4 px', rule: 'gap', cssFix: 'column-gap: 8px;',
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
      assert.match(result, /Confidence 2\/3/);
      assert.match(result, /Horizontal gap 4 px/);
      assert.match(result, /column-gap: 8px/);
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

test('comparison preserves one-to-one matches and warns about incompatible snapshots',async()=>{
  const {compareIssues,comparisonNote,comparisonPath}=await import('../src/lib/compareReports.js');
  const a={category:'UX',title:'Tight spacing',element:{tag:'button',label:'Sign in'},position:{x:10,y:20}};
  const b={...a,position:{x:20,y:40}};
  const changed={...a,title:'New issue'};
  const result=compareIssues([a,b],[changed,b]);
  assert.deepEqual(result.added,[changed]);
  assert.equal(result.remaining.length,1);
  assert.deepEqual(result.removed,[a]);
  assert.match(comparisonNote({_id:'a'},{_id:'a'}),/same saved screenshot/);
  assert.match(comparisonNote({sourceHost:'site',device:'mobile'},{sourceHost:'site'}),/device/);
  assert.equal(comparisonPath([{analysisId:'later',date:'2026-02-01'},{analysisId:'earlier',date:'2026-01-01'}]),'/compare/earlier/later');
});

test('mixed comparisons preserve every relevant capture warning', async () => {
  const {comparisonNote, differentContexts} = await import('../src/lib/compareReports.js');
  const a = {sourceHost:'a.test',device:'mobile',truncated:true};
  const b = {sourceHost:'b.test',device:'desktop'};
  assert.equal(differentContexts(a,b),true);
  assert.equal(differentContexts(a,{...a}),false);
  const message = comparisonNote(a,b);
  for (const warning of [/websites/,/device layouts/,/cropped/]) assert.match(message, warning);
});

test('comparison distinguishes stable measured counts from varying AI suggestions', async () => {
  const {findingRows} = await import('../src/lib/compareReports.js');
  const measured = [{source:'verified'}, {source:'review'}];
  const ai = {source:'ai'};
  assert.deepEqual(findingRows([...measured,ai,ai], [...measured,ai,ai,ai,ai]), [
    ['Measured findings', 2, 2, true],
    ['AI suggestions', 2, 4, true],
  ]);
  assert.deepEqual(findingRows([{}], measured), []);
});

test('a measured rule persists when its representative text changes', async () => {
  const {compareIssues} = await import('../src/lib/compareReports.js');
  const first={rule:'font',source:'review',element:{tag:'a',label:'1 minute ago'}};
  const next={...first,element:{tag:'a',label:'2 minutes ago'}};
  assert.deepEqual(compareIssues([first],[next]).remaining,[{before:first,after:next}]);
});

test('design system exports CSS, Tailwind and JSON with typed button values', async () => {
  const {exportSystem}=await import('../src/lib/designTokens.js');
  const system={tokens:{colors:[{value:'#123456'}],fontSize:[{value:'14px'}],buttons:[{value:{borderRadius:'4px'}}]}};
  const [,css]=exportSystem(system,'CSS variables');
  assert.match(css,/--font-size-1: 14px/);
  assert.match(css,/--button-1-border-radius: 4px/);
  const [,config]=exportSystem(system,'Tailwind config');
  assert.equal(JSON.parse(config.slice('module.exports = '.length,-2)).theme.extend.colors['lens-1'],'#123456');
  assert.equal(JSON.parse(exportSystem(system,'Design tokens')[1]).buttons['lens-1'].borderRadius,'4px');
});

test('projection recomputes capped categories and rounds only the final score',async()=>{
  const {project}=await import('../src/lib/fixCode.js');
  const basis={base:{layout:100,ux:100},penalties:Array(5).fill({layout:30})};
  assert.equal(project(basis,new Set([0])).total,50);
  assert.equal(project(basis,new Set([0,1])).total,55);
  assert.equal(project(basis,new Set([0,1,2,3,4])).total,100);
  assert.equal(basis.base.layout,100);
});
test('selected actions share issue identities and generate all formats without embedding page text',async()=>{
  const {choices,formats,snippet}=await import('../src/lib/fixCode.js');
  const font={rule:'font',css:'font-size: 14px; line-height: 1.4;',label:'<script>'};
  const {plans,extra}=choices({design:{fixStudio:{actions:[font,{rule:'explore'}]}},issues:[{},font]});
  assert.deepEqual(plans.map(item=>item.index),[1,-1]);
  assert.deepEqual(extra.map(item=>item.index),[0]);
  for(const [i,format] of formats.entries()){
    const code=snippet(plans,format);
    assert.equal(code.includes('<script>'),false);
    assert.ok(code.includes(['font-size: 14px','fontSize: "14px"','[font-size:14px]','satisfies CSSProperties'][i]));
  }
});

test('exported styles parse as HTML CSS, React, TypeScript and compiled Tailwind utilities', async()=>{
  const {snippet}=await import('../src/lib/fixCode.js');
  const {transformWithEsbuild}=await import('vite');
  const {default:postcss}=await import('postcss');
  const {default:tailwind}=await import('tailwindcss');
  const fixes=[
    {name:'story-link',key:'action:0',styles:{color:'#555555','font-size':'14px','line-height':'1.4'}},
    {name:'nav-row',key:'issue:1',parent:true,styles:{'align-items':'center','column-gap':'8px'}}
  ];
  for(const [format,extension] of [['React','js'],['Next.js','ts']]){
    const result=await transformWithEsbuild(snippet(fixes,format),'styles.'+extension);
    assert.match(result.code,/fontSize/);
    assert.match(result.code,/columnGap/);
  }
  const html=snippet(fixes,'HTML + CSS');
  const styles=[...html.matchAll(/<style>(.*?)<\/style>/gs)].map(match=>match[1]);
  assert.equal(styles.length,2);
  const css=postcss.parse(styles.join('\n'));
  const raw=snippet(fixes,'Tailwind CSS');
  const built=await postcss([tailwind({content:[{raw,extension:'html'}]})]).process('@tailwind utilities;',{from:undefined});
  css.walkDecls(({prop,value})=>assert.ok(built.css.includes(prop+': '+value)));
});
