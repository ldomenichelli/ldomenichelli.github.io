import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const papers = JSON.parse(read('tools/publications.json'));
const origin = 'https://ldomenichelli.github.io';
const indexLink = /\/publications(?:\/(?:index\.html)?)?(?=["'?#<)\s>])/;
const decode = text => text.replaceAll('&#x27;', "'").replaceAll('&amp;', '&').replaceAll('&quot;', '"');

test('each publication has one consistent record in both builds', () => {
  for (const prefix of ['', 'public/']) {
    const about = read(prefix + 'about/index.html');
    const graph = JSON.parse(about.split('id="research-metadata">')[1].split('</script>')[0])['@graph'];
    assert.equal(existsSync(new URL('../' + prefix + 'publications/index.html', import.meta.url)), false);
    const guide = read(prefix + 'llms.txt');
    const sitemap = read(prefix + 'sitemap.xml');
    assert.doesNotMatch(about, indexLink);
    assert.doesNotMatch(guide, indexLink);
    assert.doesNotMatch(sitemap, indexLink);
    const search = JSON.parse(read(prefix + 'index.json'));
    const references = [];
    assert.equal(new Set(papers.map(p => p.key)).size, papers.length);
    assert.equal(new Set(papers.map(p => p.slug)).size, papers.length);

    for (const p of papers) {
      const route = '/publications/' + p.slug + '/';
      const url = origin + route;
      const file = route.slice(1) + 'index.html';
      const html = read(prefix + file);
      const bib = read(prefix + 'publications/' + p.slug + '.bib');
      references.push(bib);
      assert.equal(html, read(file));
      assert.ok(html.includes('<link rel="canonical" href="' + url + '">'));
      assert.ok(about.includes('href="' + route + '"'));
      assert.doesNotMatch(html, indexLink);
      assert.ok(html.includes('href="/about/#news-title"'));
      assert.ok(guide.includes('](' + url + ')'));
      assert.equal(sitemap.split('<loc>' + url + '</loc>').length, 2);
      assert.deepEqual(search.filter(r => r.permalink === url).map(r => r.title), [p.bib.title]);

      const record = JSON.parse(html.split('<script type="application/ld+json">')[1].split('</script>')[0]);
      const { '@context': context, ...article } = record;
      assert.equal(context, 'https://schema.org');
      assert.equal(article['@type'], 'ScholarlyArticle');
      assert.deepEqual(graph.filter(g => g.url === url), [article]);
      assert.equal(article.name, p.bib.title);
      assert.equal(article.encoding?.contentUrl, p.pdf);
      const tags = [...html.matchAll(/<meta name="citation_(\w+)" content="([^"]+)">/g)];
      const values = key => tags.filter(t => t[1] === key).map(t => decode(t[2]));
      assert.deepEqual(values('title'), [p.bib.title]);
      assert.deepEqual(values('author'), article.author.map(a => a.name));
      assert.equal(values('publication_date')[0].slice(0, 4), p.bib.year);
      assert.deepEqual(values('doi'), p.bib.doi ? [p.bib.doi] : []);
      assert.ok(html.includes('href="' + p.code + '"'));
      assert.ok(html.includes('href="/publications/' + p.slug + '.bib" download'));
      assert.equal(decode(html.split('<pre><code>')[1].split('</code>')[0]), bib.trim());
    }
    assert.equal(read(prefix + 'publications/references.bib'), references.join('\n'));
  }
});

test('all papers open directly from their dated News entries', () => {
  for (const prefix of ['', 'public/']) {
    const about = read(prefix + 'about/index.html');
    assert.ok(about.includes('href="#news-title">News</a>'));
    const news = about.split('<h3 id="news-title">News</h3>')[1].split('</section>')[0];
    const entries = [...news.matchAll(/<p data-paper="([^"]+)">(.+?)<\/p>/g)];
    assert.deepEqual(entries.map(m => m[1]), papers.map(p => p.slug));
    for (const [i, p] of papers.entries()) {
      const links = entries[i][2];
      assert.ok(links.includes('href="/publications/' + p.slug + '/"'));
      assert.ok(links.includes('href="/publications/' + p.slug + '.bib" download'));
      assert.ok(links.includes('href="' + (p.pdf || p.bib.url) + '"'));
      if (p.explorer) assert.ok(links.includes('href="' + p.explorer + '"'));
    }
  }
});

test('the offline example and the paper page use the published CSV', () => {
  const dir = 'publications/linguistic-features-local-geometry/';
  const html = read(dir + 'index.html');
  for (const file of ['layer-comparison.ipynb', 'layer-scores.csv', 'CITATION.cff']) {
    assert.equal(read(dir + file), read('public/' + dir + file));
    assert.ok(html.includes('href="' + file + '" download'));
  }
  const csv = read(dir + 'layer-scores.csv').trim();
  const notebook = JSON.parse(read(dir + 'layer-comparison.ipynb'));
  assert.ok(notebook.cells.some(c => c.source.join('').includes(csv)));
  const scores = csv.split('\n').slice(1).map(row => row.split(',')[3]);
  const values = [...html.matchAll(/<td>(?:<strong>)?([\d.]+)/g)].map(m => m[1]);
  assert.deepEqual(values, scores);
});
