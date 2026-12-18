import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { estimateAll } from '../assets/js/id-estimator.js';
import { generateIdData } from '../assets/js/id-data.js';
import { ID_ALGORITHMS, ID_COMPARISONS } from '../assets/js/id-algorithms.js';

function file(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
}

const methods = ['mle', 'ess', 'twonn', 'correlation', 'pca'];
const inlineNotes = ['pettis', 'pooled', 'hill', 'mom', 'pwm', 'rv', 'tle'];

test('the five worked examples have distinct standalone routes', () => {
  assert.deepEqual(ID_ALGORITHMS.map((algorithm) => algorithm.key).sort(), [...methods].sort());
  assert.equal(new Set(ID_ALGORITHMS.map((algorithm) => algorithm.href)).size, methods.length);
  for (const algorithm of ID_ALGORITHMS) {
    assert.equal(algorithm.href, `/projects/intrinsic-dimensionality/${algorithm.key}/`);
    assert.ok(algorithm.title.length > 0);
  }
});

test('all 22 measurements link to a worked example or a section of the estimator guide', () => {
  const html = file('projects/intrinsic-dimensionality/index.html');
  assert.equal(ID_COMPARISONS.length, 22);
  const keys = new Set(ID_COMPARISONS.map(entry => entry.key));
  assert.equal(keys.size, 22);
  for (const method of methods) assert.ok(keys.has(method), method);
  assert.deepEqual(new Set(ID_COMPARISONS.map(entry => entry.family)),
    new Set(['neighbours', 'angles', 'scaling', 'spectra']));
  for (const { key, label, scope, href, fragment } of ID_COMPARISONS) {
    assert.ok(label && scope, key);
    if (methods.includes(key)) {
      assert.equal(href, `/projects/intrinsic-dimensionality/${key}/`);
    } else if (inlineNotes.includes(key)) {
      assert.equal(href, `/projects/intrinsic-dimensionality/#math-${key}`);
      assert.ok(html.includes(`id="math-${key}"`));
    } else {
      assert.equal(href, `/projects/intrinsic-dimensionality/#${fragment}`);
      assert.ok(html.includes(`id="${fragment}"`), `missing overview anchor for ${key}`);
    }
  }
});

test('guide entries have distinct anchors, a source, an explanation and a limitation', () => {
  const overview = file('projects/intrinsic-dimensionality/index.html');
  const ids = new Set();
  for (const [, family, table] of overview.matchAll(/<details id="([^"]+)">([\s\S]*?)<\/details>/g)) {
    const rows = [...table.matchAll(/<tr id="([^"]+)">([\s\S]*?)<\/tr>/g)];
    assert.equal(rows.length, Number(table.match(/class="id-guide-total">(\d+)/)[1]), family);
    for (const [, id, row] of rows) {
      assert.ok(!ids.has(id), id);
      ids.add(id);
      assert.match(row, /<th scope="row">.*?<a [^>]*href="https:\/\/[^"]+"[^>]*>.+?<\/a><\/th><td>.+?<\/td><td>.+?<\/td>/);
    }
  }
  assert.equal(ids.size, 90);
  for (const { fragment } of ID_COMPARISONS) assert.ok(ids.has(fragment), fragment);
});

test('the example link reproduces the four distances and both ways of averaging', () => {
  const overview = file('projects/intrinsic-dimensionality/index.html');
  const example = overview.match(/data-example href="([^"]+)">point 37/)[1];
  const url = new URL(example.replaceAll('&amp;', '&'), 'https://example.test/');
  const state = Object.fromEntries([...url.searchParams].map(([key, value]) =>
    [key, key === 'dataset' ? value : Number(value)]));
  const { points } = generateIdData(state);
  const index = state.point - 1;
  const four = estimateAll(points, state.k);
  assert.deepEqual(four.cache[index].slice(0, 4).map(n => n.distance.toFixed(4)),
    ['0.2004', '0.2013', '0.2039', '0.2068']);
  assert.equal(four.mle.localValues[index].toFixed(1), '41.4');
  assert.equal(four.mom.localValues[index].toFixed(1), '54.9');
  assert.equal((1 / four.pooled.value).toFixed(4), '0.4964');
  assert.deepEqual([four.twonn, four.twonnMle].map(r => r.value.toFixed(2)), ['1.89', '1.90']);
  const sixteen = estimateAll(points, 16, {cache: four.cache});
  assert.deepEqual([four.mle, four.pooled, sixteen.mle, sixteen.pooled].map(r => r.value.toFixed(2)),
    ['3.02', '2.01', '2.33', '2.09']);
  const applications = overview.split('<section id="language-models"')[1].split('</section>')[0];
  const secondExample = applications.match(/data-example href="([^"]+)"/)[1];
  assert.equal(secondExample, example.replace('k=4', 'k=16'));
  assert.deepEqual(sixteen.mle.localValues.slice(index, index + 2).map(d => d.toFixed(2)), ['3.25', '2.37']);
  for (const paper of ['linguistic-profiling', 'linguistic-features-local-geometry']) {
    assert.ok(applications.includes(`href="/publications/${paper}/"`));
  }
});

test('both builds link the embeddings and seminar notes to sections of the notebook', () => {
  for (const root of ['', 'public/']) {
    const overview = file(root + 'projects/intrinsic-dimensionality/index.html');
    for (const post of ['embeddings-space', 'from-global-to-local-officine-italianlp']) {
      const article = file(root + 'posts/' + post + '/index.html');
      const targets = [...article.matchAll(/href="\/projects\/intrinsic-dimensionality\/#([\w-]+)"/g)].map(m => m[1]);
      assert.ok(targets.includes('estimators') && targets.includes('comparison'));
      for (const anchor of targets) {
        const source = anchor === 'comparison' ? file(root + 'assets/js/id-lab.js') : overview;
        assert.ok(source.includes('id="' + anchor + '"'), anchor);
      }
    }
  }
});

test('method names lead to worked derivations and retain separate paper links', () => {
  const html = file('projects/intrinsic-dimensionality/index.html');
  assert.match(html, /assets\/js\/id-lab\.js/);
  assert.doesNotMatch(html, /algorithmGrid|#methods|>Calculations</);
  assert.match(html, /data-id-lab/);
  assert.match(html, /id="estimators"/);
  for (const key of [...methods, ...inlineNotes]) {
    const row = html.split(`<tr id="id-${key}">`)[1].split('</tr>')[0];
    const href = ID_ALGORITHMS.find(page => page.key === key)?.href || '#math-' + key;
    assert.ok(row.includes(`class="id-derive" href="${href}"`), key);
    assert.match(row, /class="id-paper" href="https:\/\//);
    if (inlineNotes.includes(key)) {
      const note = html.split(`id="math-${key}">`)[1].split('</tr>')[0];
      assert.equal(note.match(/<li>/g).length, 3);
      assert.match(note, /<math [^>]*aria-label=/);
      assert.ok(note.includes(`href="#id-${key}"`));
    }
  }
});

test('the published notebook contains the same derivations and navigation', () => {
  const paths = ['assets/js/id-guide.js', 'assets/js/id-algorithms.js', 'assets/css/intrinsic-lab.css',
    'projects/intrinsic-dimensionality/index.html', ...methods.map(key => `projects/intrinsic-dimensionality/${key}/index.html`)];
  for (const path of paths) assert.equal(file(path), file('public/' + path), path);
});

for (const method of methods) {
  test(`${method} route mounts the shared laboratory and declares its own canonical URL`, () => {
    const html = file(`projects/intrinsic-dimensionality/${method}/index.html`);
    assert.match(html, /assets\/js\/id-lab\.js/);
    assert.match(html, /data-id-lab/);
    assert.match(html, new RegExp(`data-method="${method}"`));
    assert.match(html, /id="algorithmSwitch"/);
    const beforeExperiment = html.split('id="experiment"')[0];
    assert.match(beforeExperiment, /id="method-guide"/);
    assert.match(beforeExperiment, /<ol class="id-steps">/);
    assert.match(beforeExperiment, /<math [^>]*aria-label=/);
    assert.match(html, new RegExp(`rel="canonical"[^>]+/projects/intrinsic-dimensionality/${method}/`));
  });
}
