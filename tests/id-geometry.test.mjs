import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateAll } from '../assets/js/id-estimator.js';
import { seededRandom } from '../assets/js/id-data.js';

const methods = ['abid', 'rabid', 'tle', 'localPca', 'rank95', 'effective', 'stable', 'mfsa'];

function close(actual, expected, tolerance = 1e-10) {
  assert.ok(Math.abs(actual - expected) < tolerance, `Expected ${expected}, got ${actual}`);
}

test('ABID retains self-cosines while RABID excludes them', () => {
  // At (0,0) the angle is 45°. The four squared cosines are 1, ½, ½, 1.
  // At (1,0) the angle is 90° and the two off-diagonal terms vanish.
  const { abid, rabid } = estimateAll([[0, 0], [1, 0], [1, 1]], 2);
  close(abid.localValues[0], 4 / 3);
  close(rabid.localValues[0], 2);
  close(abid.localValues[1], 2);
  assert.ok(Number.isNaN(rabid.localValues[1]));
  assert.equal(rabid.status, 'partial');
  assert.equal(rabid.excludedCount, 1);
  close(abid.value, 14 / 9);
  close(rabid.value, 2);
});

test('TLE uses both orders and the reflected centres and rejects a zero contact radius', () => {
  // At the left endpoint the normalised neighbour positions are ½ and 1.
  // Both moving centres at ±½ contact 1 at radius 1. The centres at ±1
  // contact ½ at radii ¼ and ¾. At the midpoint a reflection hits a sample.
  const { tle } = estimateAll([[0], [1], [2]], 2);
  const expected = 4 / Math.log(16 / 3);
  close(tle.localValues[0], expected);
  close(tle.localValues[2], expected);
  assert.ok(Number.isNaN(tle.localValues[1]));
  assert.equal(tle.validCount, 2);
  close(tle.value, expected);
});

test('roundoff after a rigid motion cannot create a finite fit for orthogonal unit neighbours', () => {
  const points = [[0, 0, 0, 0], [1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
  for (const angle of [0, 0.2, 0.7]) {
    const c = Math.cos(angle), s = Math.sin(angle);
    const moved = points.map(([x, y, z, w]) => [c * x - s * y + 4, s * x + c * y - 3, z, w]);
    const fits = estimateAll(moved, 4);
    close(fits.abid.localValues[0], 4);
    for (const key of ['rabid', 'tle', 'mada', 'mom', 'mle']) {
      assert.ok(Number.isNaN(fits[key].localValues[0]), `${key} at ${angle} radians`);
    }
  }
});

test('the median FSA fit ignores duplicate queries and handles both parities', () => {
  const points = [0, 0, 1, 3, 7, 10, 20, 25].map(x => [x]);
  const { mfsa, mada } = estimateAll(points, 4);
  // Among six valid estimates, the middle two have rank-4 / rank-2
  // distance ratios 17/10 and 22/15. Removing the last point gives 19/13.
  const doubling = ratio => Math.LN2 / Math.log(ratio);
  close(mfsa.value, (doubling(17 / 10) + doubling(22 / 15)) / 2);
  assert.notEqual(mfsa.value, mada.value);
  assert.equal(mfsa.excludedCount, 2);
  assert.equal(mfsa.status, 'partial');
  close(estimateAll(points.slice(0, -1), 4).mfsa.value, doubling(19 / 13));
});

test('spectral ranks use covariance shares, with zero variance axes contributing no entropy', () => {
  // The first two axes explain 80% and 20%. The final coordinate is constant.
  const { rank95, effective, stable } = estimateAll([[2, 0, 5], [-2, 0, 5], [0, 1, 5], [0, -1, 5]], 3);
  assert.equal(rank95.value, 2);
  close(stable.value, 5 / 4);
  close(effective.value, 5 / 4 ** 0.8);
});

test('short arcs have one dominant PCA axis even though the entire circle needs two', () => {
  const circle = Array.from({ length: 96 }, (_, i) => {
    const theta = 2 * Math.PI * i / 96;
    return [0, 0, Math.cos(theta), Math.sin(theta)];
  });
  const result = estimateAll(circle, 8);
  assert.ok(result.localPca.localValues.every(rank => rank === 1));
  assert.equal(result.localPca.validCount, circle.length);
  close(result.localPca.value, 1);
  for (const method of ['rank95', 'stable', 'effective']) close(result[method].value, 2);
  const wide = estimateAll(circle, 48, { cache: result.cache });
  close(wide.localPca.value, 2);
  assert.equal(wide.rank95.value, result.rank95.value);
});

test('local geometry and spectral ranks are invariant under similarities in ambient space', () => {
  const random = seededRandom(57);
  const points = Array.from({ length: 64 }, () => [random(), random(), random() / 4]);
  const transformed = points.map(([x, y, z]) => [0, 0, 3 * x - 4 * y + 9, 4 * x + 3 * y - 5, 5 * z]);
  const original = estimateAll(points, 10);
  const embedded = estimateAll(transformed, 10);
  for (const key of methods) {
    assert.equal(embedded[key].valid, true, key);
    close(embedded[key].value, original[key].value);
    original[key].localValues?.forEach((value, i) => close(embedded[key].localValues[i], value));
  }
});

test('invalid inputs and zero variance give no usable estimate', () => {
  for (const points of [[], [[0, 1], [2]], [[1, NaN]], Array(8).fill([3, 4])]) {
    const result = estimateAll(points, 4);
    for (const key of methods) {
      assert.equal(result[key].valid, false, key);
      assert.ok(Number.isNaN(result[key].value), key);
    }
  }
});
