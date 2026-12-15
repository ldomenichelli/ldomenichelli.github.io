import test from 'node:test';
import assert from 'node:assert/strict';
import { generateIdData } from '../assets/js/id-data.js';
import { estimateScaling } from '../assets/js/id-scaling.js';

test('occupied boxes recover a square lattice in coordinates outside the display plane', () => {
  const grid = Array.from({ length: 256 }, (_, i) => [0, 0, i % 16, Math.floor(i / 16)]);
  const { box, information } = estimateScaling(grid);
  assert.ok(Math.abs(box.value - 2) < 1e-12);
  assert.ok(Math.abs(information.value - 2) < 0.05);
  assert.match(box.diagnostic, /6 grid widths · R² 1\.000/);
});

test('repeating one location changes its probability without adding occupied boxes', () => {
  const line = Array.from({ length: 60 }, (_, i) => [i]);
  const uniform = estimateScaling(line);
  const concentrated = estimateScaling([...line, ...Array(60).fill([0])]);
  assert.deepEqual(concentrated.box, uniform.box);
  assert.ok(concentrated.information.value < uniform.information.value - 0.2);
  assert.ok(concentrated.mst.valid);
});

test('tree growth estimates dimension on random lines and flat or curved surfaces', () => {
  for (const dataset of ['line', 'circle', 'plane', 'sphere']) {
    const { points, dimension } = generateIdData({ dataset, n: 480, seed: 42 });
    const { mst } = estimateScaling(points);
    assert.ok(Math.abs(mst.value - dimension) < 0.2, `${dataset} returned ${mst.value}`);
    assert.match(mst.diagnostic, /5 sizes, n = 120–480 · R²/);
  }
});

test('estimation is deterministic, leaves rows unchanged and preserves a common change of units', () => {
  const { points } = generateIdData({ dataset: 'swissroll' });
  points.forEach(Object.freeze);
  const before = estimateScaling(Object.freeze(points));
  assert.deepEqual(estimateScaling(points), before);
  const after = estimateScaling(points.map(row => row.map(v => 10 * v + 3)));
  for (const key of ['box', 'information', 'mst']) {
    assert.ok(Math.abs(before[key].value - after[key].value) < 1e-10);
  }
});

test('saturated grids report insufficient scales without invalidating the tree fit', () => {
  const { points } = generateIdData({ dataset: 'ball', dimension: 8, n: 240 });
  const result = estimateScaling(points);
  for (const method of [result.box, result.information]) {
    assert.equal(method.valid, false);
    assert.ok(Number.isNaN(method.value));
    assert.match(method.diagnostic, /Need at least 3 scales/);
  }
  assert.equal(result.mst.valid, true);
});

test('malformed, constant and undersized clouds return no numerical estimates', () => {
  for (const points of [[], [[0, 1], [1]], Array(80).fill([2, 2]), [[1], [2]], [[NaN]]]) {
    for (const result of Object.values(estimateScaling(points))) {
      assert.equal(result.valid, false);
      assert.ok(Number.isNaN(result.value));
      assert.ok(result.diagnostic);
    }
  }
});
