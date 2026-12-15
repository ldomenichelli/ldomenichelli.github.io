export function effectiveK(k, count) {
  return Number.isFinite(k) && k >= 2 ? Math.min(Math.floor(k), count) : NaN;
}

// Levina–Bickel, equation 8. https://www.stat.berkeley.edu/~bickel/mldim.pdf
export function localMleFromSortedDistances(sortedDistances, k = 12) {
  if (!Array.isArray(sortedDistances) || sortedDistances.length < 2) return NaN;
  const kEff = effectiveK(k, sortedDistances.length);
  if (!(kEff >= 2)) return NaN;
  const Tk = sortedDistances[kEff - 1];
  if (!(Tk > 0) || !Number.isFinite(Tk)) return NaN;
  let sum = 0;
  for (let j = 0; j < kEff - 1; j += 1) {
    const Tj = sortedDistances[j];
    if (!(Tj > 0) || Tj > Tk || (j && Tj < sortedDistances[j - 1])) return NaN;
    const ratio = Tk / Tj;
    sum += Number.isFinite(ratio) ? Math.log(ratio) : Math.log(Tk) - Math.log(Tj);
  }
  return sum / (kEff - 1) > 32 * Number.EPSILON ? (kEff - 1) / sum : NaN;
}

function result(value, count, total, rule, unit) {
  const valid = count > 0 && value > 0 && Number.isFinite(value);
  return {
    value: valid ? value : NaN, valid,
    status: !valid ? 'degenerate' : count < total ? 'partial' : 'ok',
    validCount: count, excludedCount: total - count,
    diagnostic: `${rule} · ${count}/${total} valid ${unit}`
  };
}

function localMean(localValues, rule, harmonic = false) {
  const fits = localValues.filter(Number.isFinite);
  const sum = fits.reduce((acc, d) => acc + (harmonic ? 1 / d : d), 0);
  const value = harmonic ? fits.length / sum : sum / fits.length;
  return { ...result(value, fits.length, localValues.length, rule, 'fits'), localValues };
}

// Amsaleg et al. §4.2, https://doi.org/10.1145/2783258.2783405
// m / (r_k - m) with m the mean of all k distances. Sum scaled gaps
// directly to preserve precision when distances concentrate near r_k.
function moments(distances) {
  const outer = distances.at(-1);
  let sum = 0, gap = 0;
  for (const distance of distances) {
    sum += distance / outer;
    gap += (outer - distance) / outer;
  }
  return gap / distances.length > 32 * Number.EPSILON ? sum / gap : NaN;
}

function logRatio(inner, outer) {
  if (!(inner > 0 && outer > inner && Number.isFinite(outer))) return NaN;
  const change = (outer - inner) / inner;
  if (change <= 32 * Number.EPSILON) return NaN;
  return Number.isFinite(change) ? Math.log1p(change) : Math.log(outer) - Math.log(inner);
}

// Denti et al. https://doi.org/10.1038/s41598-022-20991-1
// With z = log(r_b/r_a), the likelihood score for dimension d is
// n/d + (b-a-1) Σ z/expm1(dz) - a Σ z. It decreases strictly.
// For a=1, b=k+1 the same score fits the continuous MiND_ML model
// for the minimum of k interior radii (Rozza et al. §3.2,
// https://doi.org/10.1007/s10994-012-5294-7).
function ratioMle(logs, a, b, rule) {
  const ratios = logs.filter(Number.isFinite);
  const n = ratios.length;
  if (!n) return result(NaN, 0, logs.length, rule, 'ratios');
  const sum = ratios.reduce((s, z) => s + z, 0);
  const base = n / (a * sum);
  const gap = b - a - 1;
  let value = base;
  if (gap > 0) {
    // Since 0 < z/expm1(dz) <= 1/d, the root lies within these bounds.
    let low = base, high = (gap + 1) * base;
    for (let step = 0; step < 48; step += 1) {
      const d = (low + high) / 2;
      let correction = 0;
      for (const z of ratios) correction += z / Math.expm1(d * z);
      if (n / d + gap * correction > a * sum) low = d;
      else high = d;
    }
    value = (low + high) / 2;
  }
  return result(value, n, logs.length, rule, 'ratios');
}

// Never skip a missing rank or replace zero distances by an arbitrary epsilon.
function prefix(row, limit) {
  const distances = [];
  if (!Array.isArray(row)) return distances;
  for (let j = 0; j < limit; j += 1) {
    const r = row[j]?.distance;
    if (!(r > 0) || !Number.isFinite(r) || (j && r < distances[j - 1])) break;
    distances.push(r);
  }
  return distances;
}

/** Use the existing sorted non-self distances. No resampling or projection.
 * A duplicate at the query invalidates its row. Tied ranks invalidate only
 * those ratios which require strict separation. TwoNN never depends on k.
 */
export function estimateNeighbours(cache, requestedK) {
  const rows = Array.isArray(cache) ? cache : [];
  const k = Number.isInteger(requestedK) && requestedK >= 2 && requestedK < rows.length ? requestedK : 0;
  const inner = Math.floor(k / 2);
  const distances = rows.map(row => prefix(row, Math.max(k + 1, 2)));
  const neighbourhoods = distances.map(ds => ds.length >= k ? ds.slice(0, k) : []);
  const doubles = neighbourhoods.map(ds => logRatio(ds[inner - 1], ds[k - 1]));
  const minima = distances.map(ds => logRatio(ds[0], ds[k]));
  const firstTwo = distances.map(ds => logRatio(ds[0], ds[1]));
  const ranks = k ? `Ranks ${inner} and ${k}` : 'Need 2 ≤ k < sample size';
  return {
    mom: localMean(neighbourhoods.map(moments), 'Mean distance / mean gap'),
    // Farahmand et al., eq. 3. Report the unrounded mean of local estimates.
    // https://doi.org/10.1145/1273496.1273530
    mada: localMean(doubles.map(z => k > 2 ? Math.LN2 / z : NaN), k > 2 ? ranks : 'Need k ≥ 3'),
    // https://www.inference.org.uk/mackay/dimension/
    pooled: localMean(neighbourhoods.map(ds => localMleFromSortedDistances(ds, k)), 'Harmonic mean of local MLEs', true),
    gride: ratioMle(doubles, inner, k, ranks),
    mind: ratioMle(minima, 1, k + 1, k ? `Ranks 1 and ${k + 1}, continuous fit` : ranks),
    // Raw Pareto MLE n / Σ log(r₂/r₁), without the n−1 correction.
    twonnMle: ratioMle(firstTwo, 1, 2, 'Untrimmed, no bias correction')
  };
}
