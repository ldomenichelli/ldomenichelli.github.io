import { seededRandom } from '../../assets/js/id-data.js';

// Two rows of the rank-one teacher in Cui et al., Eq. (14).
// The two-key softmax reduces to a logistic function of the score gap.
const sigmoid = gap => 1 / (1 + Math.exp(-gap));
export function mixAttention(u, v, omega) {
  const first = (1 - omega) * sigmoid(u * (u - v)) + omega * 0.6;
  const second = (1 - omega) * sigmoid(v * (v - u)) + omega * 0.6;
  return [[first, 1 - first], [1 - second, second]];
}

// Shared omega grid of the two numerical boundaries, rounded to six places.
// Source: SPOC-group/positional-and-semantic-attention, 02-toy_model_plots.ipynb
// "Standard A", spinodal and att-linear arrays. No fitted or extrapolated values.
export const thresholds = [
  // omega, alpha_c, alpha_l
  [0,    0.548051, 0.722452],
  [0.1,  0.707160, 0.850568],
  [0.15, 0.818002, 0.941535],
  [0.2,  0.927786, 1.071407],
  [0.25, 1.060000, 1.225441],
  [0.3,  1.241018, 1.450580],
  [0.35, 1.454111, 1.749530]
];

export function phaseAt(alpha, omega) {
  const point = thresholds.find(([weight]) => weight === omega);
  if (!point) throw new RangeError('Choose a tabulated value of omega.');
  const [, critical, linear] = point;
  return { critical, linear, semantic: alpha > critical, beatsBaseline: alpha > linear };
}

// Three separated points of the authors' stable branches at omega=.3.
// theory/repl_softmax_Mixed_sig0.5_lamb0.01_omega0.3{_para,}.csv
// Positional row 11, semantic rows 6 and 2. Round negligible overlaps to 0.
export const solutions = [
  { alpha: 0.90454545, q: 0.040857472, m: 0.248535081, theta: 0 },
  { alpha: 1.35714286, q: 0.087077406, m: 0, theta: 0.128333812 },
  { alpha: 1.78571429, q: 0.105930596, m: 0, theta: 0.149988157 }
];

// Evaluate Eq. (10) on fresh Gaussian projections from Eq. (11).
// All three students and the constant baseline see the same teacher draws.
export function simulateTest(seed, trials) {
  const random = seededRandom(seed);
  const draws = solutions.map(s => ({
    ...s, residual: Math.sqrt(s.q - 4 * s.theta ** 2), sum: 0, squares: 0
  }));
  let baseline = 0;
  function normals(scale) {
    const r = scale * Math.sqrt(-2 * Math.log(1 - random()));
    const angle = 2 * Math.PI * random();
    return [r * Math.cos(angle), r * Math.sin(angle)];
  }
  for (let i = 0; i < trials; i++) {
    const [u, v] = normals(0.5);
    const [z1, z2] = normals(1);
    const teacher = mixAttention(u, v, 0.3);
    // Both rows sum to one. Each squared diagonal error occurs twice in
    // the Frobenius norm. The factor sigma^2 / L = .25 / 2 thus becomes .25.
    const error = (a, b) => 0.25 * ((teacher[0][0] - a) ** 2 + (teacher[1][1] - b) ** 2);
    // E[T_11] = E[T_22] by exchangeability. See Step 27 for the integral.
    baseline += error(0.56990, 0.56990);
    for (const s of draws) {
      const h1 = s.m + 4 * s.theta * u + s.residual * z1;
      const h2 = -s.m + 4 * s.theta * v + s.residual * z2;
      const loss = error(sigmoid(h1 * (h1 - h2)), sigmoid(h2 * (h2 - h1)));
      s.sum += loss;
      s.squares += loss ** 2;
    }
  }
  return draws.map(({ alpha, sum, squares }) => ({
    alpha, mse: sum / trials, baseline: baseline / trials,
    se: Math.sqrt((squares - sum ** 2 / trials) / (trials * (trials - 1)))
  }));
}
