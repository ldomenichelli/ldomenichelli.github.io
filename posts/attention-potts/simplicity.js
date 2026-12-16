// Each intervening square doubles the degree. Scoring the held-out token
// includes one more site in the energy of the sequence.
export function depthOrders(n) {
  const degree = 2 ** (n - 1);
  return { degree, order: degree + 1 };
}

// Two visible signs X and Z, one hidden sign Y. The pair clone has b = 0.
// E[Y | X,Z] = a(X-Z) + bXZ. The controls keep 2a + |b| < 1.
const a = 0.25;
export function positiveProbability(x, z, b) {
  return (1 + a * (x - z) + b * x * z) / 2;
}

// Eq. (7) of Rende et al. (NeurIPS 2024) with a symmetric initialisation.
// The population gradient preserves the rows (u,u), (u,-u) and readout
// (w,-w). Update each original weight, without tying gradients together.
export function cloneDynamics(b, initial) {
  let w = 0, u = initial;
  const path = [];
  for (let x = 0; x <= 400; x++) {
    const c = 4 * w * u ** 2;
    // Both risks are population MSEs. Only the full law drives training.
    const pairRisk = 1 - 2 * a ** 2 + 2 * (w - a) ** 2 + c ** 2;
    path.push({ x, w, u, c, train: pairRisk - 2 * b * c, test: pairRisk });
    const dw = a - w + 2 * u ** 2 * (b - c);
    const du = 2 * w * u * (b - c);
    w += 0.1 * dw;
    u += 0.1 * du;
  }
  return path;
}
