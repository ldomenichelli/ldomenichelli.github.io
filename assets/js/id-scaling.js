/** Global, finite-scale estimates in the original coordinate space. */
import { seededRandom } from './id-data.js';
import { linearFit } from './id-fit.js';

function invalid(diagnostic) {
  return { value: NaN, valid: false, status: 'degenerate', diagnostic };
}

function estimate(points, description, power = 0) {
  const fit = linearFit(points);
  if (!fit) return invalid(`${description} · Need at least 3 scales`);
  if (!(fit.slope > 0) || !Number.isFinite(fit.r2) || (power && fit.slope >= 1)) {
    return invalid(`${description} · No usable slope`);
  }
  const value = power ? power / (1 - fit.slope) : fit.slope;
  return { value, valid: true, status: 'ok', diagnostic: `${description} · R² ${fit.r2.toFixed(3)}` };
}

// D₀ and D₁ use the same isotropic grids. Anchor at coordinate minima and
// include the far boundary in the last bin. See https://arxiv.org/abs/1408.0369
function gridFits(rows, uniqueCount) {
  const counts = [], entropy = [];
  for (let bins = 2; bins <= uniqueCount; bins = Math.ceil(1.25 * bins)) {
    const cells = new Map();
    for (const row of rows) {
      const key = row.map(v => Math.min(bins - 1, Math.floor(v * bins))).join(',');
      cells.set(key, (cells.get(key) || 0) + 1);
    }
    // Stop before occupancy saturates. Require three distinct sites per
    // occupied box on average, a finite-sample heuristic shared by both fits.
    if (3 * cells.size > uniqueCount) break;
    let h = 0;
    for (const count of cells.values()) {
      const p = count / rows.length;
      h -= p * Math.log(p);
    }
    const x = Math.log(bins);
    counts.push({ x, y: Math.log(cells.size) });
    entropy.push({ x, y: h });
  }
  const scales = `${counts.length} grid width${counts.length === 1 ? '' : 's'}`;
  return { box: estimate(counts, scales), information: estimate(entropy, scales) };
}

// Dense Prim. The monotone square root preserves edge order, so only take
// roots for selected edges. The weight here is Euclidean length to power ½.
function treeWeight(squared, order, size) {
  const vertices = order.slice(0, size);
  const best = new Float64Array(size).fill(Infinity);
  let total = 0;
  // The prefix of vertices already belongs to the tree. Each remaining
  // vertex records its shortest edge to that prefix, including zero ties.
  for (let i = 1; i < size; i += 1) {
    const distances = squared[vertices[i - 1]];
    let next = i;
    for (let j = i; j < size; j += 1) {
      best[j] = Math.min(best[j], distances[vertices[j]]);
      if (best[j] < best[next]) next = j;
    }
    total += Math.sqrt(Math.sqrt(best[next]));
    [vertices[i], vertices[next]] = [vertices[next], vertices[i]];
    best[next] = best[i];
  }
  return total;
}

// PH₀ / Euclidean MST. Σ |e|^α scales as n^(1−α/d) for 0 < α < d.
// https://arxiv.org/abs/1808.02196, https://arxiv.org/abs/1907.11182
function mstFit(rows) {
  const n = rows.length;
  const squared = rows.map(() => new Float64Array(n));
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < i; j += 1) {
      let sum = 0;
      for (let k = 0; k < rows[i].length; k += 1) sum += (rows[i][k] - rows[j][k]) ** 2;
      squared[i][j] = squared[j][i] = sum;
    }
  }
  const random = seededRandom(42);
  const sizes = Array.from({ length: 5 }, (_, i) => Math.round(n / 2 ** (2 - i / 2)));
  const weights = sizes.map(() => 0);
  const order = rows.map((_, i) => i);
  const repeats = 6;
  // Each shuffle supplies nested samples without replacement at all scales.
  for (let r = 0; r < repeats; r += 1) {
    for (let i = n - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    for (let i = 0; i < sizes.length - 1; i += 1) {
      weights[i] += treeWeight(squared, order, sizes[i]) / repeats;
    }
  }
  weights[sizes.length - 1] = treeWeight(squared, order, n);
  const points = sizes.map((size, i) => ({ x: Math.log(size), y: Math.log(weights[i]) }));
  return estimate(points, `5 sizes, n = ${sizes[0]}–${n}`, 0.5);
}

export function estimateScaling(rows) {
  if (!Array.isArray(rows) || !rows[0]?.length ||
      rows.some(row => !Array.isArray(row) || row.length !== rows[0].length || !row.every(Number.isFinite))) {
    const result = invalid('Need finite coordinate vectors');
    return { box: result, information: result, mst: result };
  }
  const uniqueCount = new Set(rows.map(row => row.join(','))).size;
  if (uniqueCount < 16) {
    const result = invalid('Need 16 distinct points');
    return { box: result, information: result, mst: result };
  }
  const min = rows[0].map((_, i) => Math.min(...rows.map(row => row[i])));
  const span = Math.max(...min.map((lo, i) => Math.max(...rows.map(row => row[i])) - lo));
  if (!Number.isFinite(span)) return estimateScaling(rows.map(row => row.map(v => v / 2)));
  // One common factor preserves the metric and stabilises small/large inputs.
  const scaled = rows.map(row => row.map((v, i) => (v - min[i]) / span));
  return { ...gridFits(scaled, uniqueCount), mst: mstFit(scaled) };
}
