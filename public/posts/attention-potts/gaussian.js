import { seededRandom } from '../../assets/js/id-data.js';

const L = 25;
const target = L - 1;
const repeats = 24;
const sizes = [5, 10, 15, 20, 22, 23, 24, 25, 26, 27, 30, 35, 40, 45, 50, 60, 75, 90, 100];

// Store only the lower half of each symmetric matrix.
function triangle(n) {
  return Array.from({ length: n }, (_, i) => new Float64Array(i + 1));
}

// Factor A + shift I = C Cᵀ, leaving the accumulated training data intact.
function cholesky(A, shift = 0) {
  const C = triangle(A.length);
  for (let i = 0; i < A.length; i++) {
    for (let j = 0; j <= i; j++) {
      let value = A[i][j] + (i === j ? shift : 0);
      for (let k = 0; k < j; k++) value -= C[i][k] * C[j][k];
      if (i === j && value <= 0) return null;
      C[i][j] = i === j ? Math.sqrt(value) : value / C[j][j];
    }
  }
  return C;
}

function solveLower(C, b) {
  const x = b.slice();
  for (let i = 0; i < x.length; i++) {
    for (let j = 0; j < i; j++) x[i] -= C[i][j] * x[j];
    x[i] /= C[i][i];
  }
  return x;
}

function solveTranspose(C, b) {
  const x = b.slice();
  for (let i = x.length - 1; i >= 0; i--) {
    for (let j = i + 1; j < x.length; j++) x[i] -= C[j][i] * x[j];
    x[i] /= C[i][i];
  }
  return x;
}

/** Finite Gaussian experiment. A seed fixes both the precisions and the training sets. */
export function gaussianCurve(seed, lambda) {
  if (!Number.isFinite(lambda) || lambda <= 0) throw new RangeError('Ridge strength must be positive.');
  const random = seededRandom(seed);
  const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  const points = sizes.map(M => ({ M, train: 0, test: 0 }));
  let floor = 0;
  let baseline = 0;

  for (let draw = 0; draw < repeats; draw++) {
    const H = triangle(L);
    let C;
    do {
      // H = 3I + Ω/√L. The GOE diagonal has twice the off-diagonal variance.
      for (let i = 0; i < L; i++) {
        for (let j = 0; j < i; j++) H[i][j] = normal() / Math.sqrt(L);
        H[i][i] = 3 + normal() * Math.sqrt(2 / L);
      }
      C = cholesky(H);
    } while (!C);

    floor += 1 / H[target][target];
    // The last coordinate of C⁻ᵀz is simply z_last / C_last,last.
    baseline += 1 / C[target][target] ** 2;
    const rows = [];
    const gram = triangle(target);
    const rhs = new Float64Array(target);
    for (const point of points) {
      // Extend the same sample for each M. C⁻ᵀz has covariance H⁻¹.
      while (rows.length < point.M) {
        const row = solveTranspose(C, Float64Array.from({ length: L }, normal));
        rows.push(row);
        for (let i = 0; i < target; i++) {
          rhs[i] += row[i] * row[target];
          for (let j = 0; j <= i; j++) gram[i][j] += row[i] * row[j];
        }
      }

      // Fit signed β = w/√L, so the penalty on β is λL, independent of M.
      const factor = cholesky(gram, lambda * L);
      const beta = solveTranspose(factor, solveLower(factor, rhs));
      let error = 0;
      for (const row of rows) {
        let residual = row[target];
        for (let i = 0; i < target; i++) residual -= beta[i] * row[i];
        error += residual ** 2;
      }
      point.train += error / point.M;

      // For a = (−β, 1), population MSE = aᵀ H⁻¹ a = ‖C⁻¹a‖².
      const a = new Float64Array(L);
      for (let i = 0; i < target; i++) a[i] = -beta[i];
      a[target] = 1;
      point.test += solveLower(C, a).reduce((sum, value) => sum + value ** 2, 0);
    }
  }
  for (const point of points) {
    point.train /= repeats;
    point.test /= repeats;
  }
  return { L, repeats, floor: floor / repeats, baseline: baseline / repeats, points };
}
