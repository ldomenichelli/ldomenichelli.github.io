import test from 'node:test';
import assert from 'node:assert/strict';
import { sortedNeighborCache, estimateMle } from '../assets/js/id-estimator.js';
import { estimateNeighbours } from '../assets/js/id-neighbours.js';
import { seededRandom } from '../assets/js/id-data.js';

const keys = ['mom', 'mada', 'pooled', 'gride', 'mind', 'twonnMle'];
function close(actual, expected, tolerance = 1e-10) {
  assert.ok(Math.abs(actual - expected) < tolerance, `Expected ${expected}, got ${actual}`);
}

test('MoM includes the outer radius and MADA uses the lower half rank', () => {
  const cache = sortedNeighborCache([[0], [1], [2], [4], [8], [16]]);
  const { mom, mada } = estimateNeighbours(cache, 4);
  close(mom.localValues[0], 15 / 17);
  close(mada.localValues[0], 0.5);
  close(estimateNeighbours(cache, 5).mada.localValues[0], 1 / 3);
  for (const fit of [mom, mada]) {
    const values = fit.localValues.filter(Number.isFinite);
    close(fit.value, values.reduce((a, b) => a + b) / values.length);
  }
});

test('pooled MLE takes the harmonic mean of valid Levina–Bickel fits', () => {
  const points = [[0], [0], [0.2], [0.25], [0.31], [0.72], [1]];
  const cache = sortedNeighborCache(points);
  const local = estimateMle(points, 4, { cache }).localValues.filter(Number.isFinite);
  const { pooled } = estimateNeighbours(cache, 4);
  close(pooled.value, local.length / local.reduce((sum, d) => sum + 1 / d, 0));
  assert.equal(pooled.status, 'partial');
  assert.equal(pooled.excludedCount, 2);
});

test('Gride and MiND_ML maximise their respective ratio log likelihoods', () => {
  const cache = sortedNeighborCache([[0], [1], [3], [8], [11], [17], [40], [52]]);
  const { gride, mind } = estimateNeighbours(cache, 6);
  for (const [fit, a, b] of [[gride, 3, 6], [mind, 1, 7]]) {
    const x = cache.map(row => row[a - 1].distance / row[b - 1].distance);
    const likelihood = d => x.reduce((sum, ratio) =>
      sum + Math.log(d) + (a * d - 1) * Math.log(ratio) + (b - a - 1) * Math.log(1 - ratio ** d), 0);
    const d = fit.value;
    assert.ok(likelihood(d) > likelihood(d + 1e-5));
    assert.ok(likelihood(d) > likelihood(d - 1e-5));
    assert.equal(fit.validCount, cache.length);
  }
});

test('raw TwoNN uses every usable ratio and equals Gride at ranks 1 and 2', () => {
  const cache = sortedNeighborCache([[0], [1], [4], [14], [120], [130], [10000]]);
  const expected = cache.length / cache.reduce((s, row) => s + Math.log(row[1].distance / row[0].distance), 0);
  const { twonnMle, gride } = estimateNeighbours(cache, 2);
  close(twonnMle.value, expected);
  close(gride.value, expected);
  assert.deepEqual(twonnMle, estimateNeighbours(cache, 4).twonnMle);
});

test('empty, coincident or equidistant samples cannot give finite estimates', () => {
  const tied = Array.from({ length: 6 }, (_, i) => Array.from({ length: 6 }, (_, j) => Number(i === j)));
  for (const cache of [undefined, [], sortedNeighborCache([[1]]), sortedNeighborCache(tied),
    sortedNeighborCache(Array(6).fill([0, 0]))]) {
    const fits = estimateNeighbours(cache, 4);
    for (const key of keys) {
      assert.equal(fits[key].valid, false);
      assert.ok(Number.isNaN(fits[key].value));
      assert.ok(fits[key].diagnostic.includes('0/'));
    }
  }
});

test('an invalid k leaves only TwoNN available and MiND_ML needs one extra rank', () => {
  const cache = sortedNeighborCache([[0], [1], [3], [8], [11]]);
  for (const k of [1, 0, -3, 2.5, 5, Infinity, NaN, undefined]) {
    const fits = estimateNeighbours(cache, k);
    for (const name of keys) assert.equal(fits[name].valid, name === 'twonnMle');
  }
  const fits = estimateNeighbours(cache, 4);
  assert.equal(fits.mind.valid, false);
  assert.equal(fits.gride.valid, true);
});

test('all six fits recover seeded lines and planes and are invariant to scale', () => {
  for (const dimension of [1, 2]) {
    const random = seededRandom(45);
    const points = Array.from({ length: 480 }, () => Array.from({ length: dimension }, random));
    const fits = estimateNeighbours(sortedNeighborCache(points), 24);
    const scaled = estimateNeighbours(sortedNeighborCache(points.map(row => row.map(v => v * 1e160))), 24);
    for (const name of keys) {
      assert.equal(fits[name].status, 'ok');
      close(fits[name].value, dimension, 0.25);
      close(scaled[name].value, fits[name].value);
    }
  }
});
