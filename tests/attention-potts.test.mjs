import test from 'node:test';
import assert from 'node:assert/strict';
import { predict, population, sample, teacher, lossAndGradient, fit } from '../posts/attention-potts/potts.js';
import { gaussianCurve } from '../posts/attention-potts/gaussian.js';
import { cloneDynamics, depthOrders, positiveProbability } from '../posts/attention-potts/simplicity.js';
import { mixAttention, phaseAt, simulateTest } from '../posts/attention-potts/phase.js';

function close(actual, expected, tolerance = 1e-10) {
  assert.ok(Math.abs(actual - expected) < tolerance, `Expected ${expected}, got ${actual}`);
}

function distribution(values, length) {
  assert.equal(values.length, length);
  assert.ok(values.every(p => p >= 0 && p <= 1));
  close(values.reduce((sum, p) => sum + p, 0), 1);
}

test('attention matches the Gibbs conditional for all nine contexts with both similarity matrices', () => {
  for (const standard of [false, true]) {
    for (const beta of [0, 0.1, 1, 1.7, 3]) {
      for (let context = 0; context < 9; context++) {
        const { attention, gibbs, similarities, energies, logits } =
          predict(Math.floor(context / 3), context % 3, beta, standard);
        const [left, right, visible] = similarities;
        const fieldB = 2 * left + right;
        close(energies[1], -visible - fieldB);
        close(logits[1], beta * fieldB);
        distribution(attention, 3);
        distribution(gibbs, 3);
        attention.forEach((p, i) => close(p, gibbs[i]));
        if (beta === 0) gibbs.forEach(p => close(p, 1 / 3));
      }
    }
  }
});

test('ABB reproduces the worked energies, logits, middle loss and average over three masks', () => {
  const { energies, logits, attention } = predict(0, 1, 1, false);
  assert.deepEqual(energies, [-3, -2.5, -1]);
  assert.deepEqual(logits, [2.5, 2, 0.5]);
  assert.deepEqual(predict(0, 1, 1, true).logits, [2, 1, 0]);
  const weights = [1, Math.exp(-0.5), Math.exp(-2)];
  weights.forEach((w, i) => close(attention[i], w / (weights[0] + weights[1] + weights[2])));
  close(-Math.log(attention[1]), 1.054956919642);
  const abb = Array(27).fill(0);
  abb[4] = 1;
  const leftLoss = Math.log(2 + Math.exp(1.5));
  const rightLoss = Math.log(2 + Math.exp(-1));
  close(lossAndGradient(teacher, abb).loss, (leftLoss - Math.log(attention[1]) + rightLoss) / 3);
});

test('the population gradient vanishes at the teacher and 100 steps recover the couplings', () => {
  distribution(population, 27);
  const optimum = lossAndGradient(teacher, population);
  optimum.gradient.forEach(g => close(g, 0));
  const history = fit(population, 100);
  assert.equal(history.length, 101);
  close(history[0].train, Math.log(3));
  history.at(-1).edges.forEach((edge, i) => close(edge, teacher[i], 5e-5));
  close(history.at(-1).test, optimum.loss);
});

test('seeded sample counts are reproducible and nested, and 24 draws can overfit', () => {
  const small = sample(24, 42);
  const large = sample(240, 42);
  distribution(small, 27);
  assert.deepEqual(small, sample(24, 42));
  assert.notDeepEqual(small, sample(24, 43));
  small.forEach((p, i) => assert.ok(Math.round(p * 24) <= Math.round(large[i] * 240)));
  const end = fit(small, 100).at(-1);
  const optimum = lossAndGradient(teacher, population).loss;
  assert.ok(end.train < optimum && end.test > optimum);
  assert.ok(end.edges.every(edge => edge >= 0));
});

test('each shared coupling gradient agrees with a central difference', () => {
  const edges = [0.6, 1.3, 0.4];
  const frequencies = sample(240, 42);
  const h = 1e-5;
  lossAndGradient(edges, frequencies).gradient.forEach((g, i) => {
    const loss = delta => lossAndGradient(edges.map((x, j) => i === j ? x + delta : x), frequencies).loss;
    close(g, (loss(h) - loss(-h)) / (2 * h), 1e-8);
  });
});

test('the seeded Gaussian curve respects the noise floor and ridge suppresses the interpolation peak', () => {
  const weak = gaussianCurve(42, 0.001);
  assert.deepEqual(gaussianCurve(42, 0.001), weak);
  assert.equal(weak.L, 25);
  assert.equal(weak.repeats, 24);
  assert.ok(weak.floor > 0 && weak.floor < weak.baseline);
  assert.ok(weak.points.every(p => p.train >= 0 && p.test >= weak.floor));
  const peak = weak.points.reduce((a, b) => a.test > b.test ? a : b);
  assert.equal(peak.M, weak.L - 1);
  assert.ok(peak.test > 2 * Math.max(weak.points[0].test, weak.points.at(-1).test));
  let previous = weak;
  for (const lambda of [0.01, 0.1, 1]) {
    const curve = gaussianCurve(42, lambda);
    close(curve.floor, weak.floor);
    close(curve.baseline, weak.baseline);
    curve.points.forEach(({ M, train, test }, i) => {
      assert.equal(M, previous.points[i].M);
      assert.ok(train >= previous.points[i].train && test >= curve.floor);
      if (M === peak.M) assert.ok(test < previous.points[i].test);
    });
    previous = curve;
  }
  assert.throws(() => gaussianCurve(42, 0), RangeError);
});

test('each quadratic layer doubles the degree, and the target adds one site', () => {
  [1, 2, 4, 8, 16, 32].forEach((degree, i) => {
    assert.deepEqual(depthOrders(i + 1), { degree, order: degree + 1 });
  });
});

test('the eight outcomes reproduce both clone losses and the simultaneous untied updates', () => {
  const b = 0.4;
  const path = cloneDynamics(b, 0.01);
  assert.equal(path.length, 401);
  close(path[0].w, 0);
  close(path[0].u, 0.01);
  path.forEach(({ w, u, c, train, test }, step) => {
    assert.equal(path[step].x, step);
    let full = 0, pair = 0, dw = 0, du = 0;
    for (const x of [-1, 1]) for (const z of [-1, 1]) for (const y of [-1, 1]) {
      const p0 = (1 + y * 0.25 * (x - z)) / 8;
      const p = p0 + y * b * x * z / 8;
      const h1 = x + (u * x + u * z) ** 2;
      const h2 = z + (u * x - u * z) ** 2;
      const residual = w * h1 - w * h2 - y;
      full += p * residual ** 2;
      pair += p0 * residual ** 2;
      // Differentiate half MSE with respect to the first output weight and W₁₁ separately.
      dw += p * residual * h1;
      du += p * residual * w * 2 * (u * x + u * z) * x;
    }
    close(c, 4 * w * u ** 2);
    close(train, full);
    close(test, pair);
    if (path[step + 1]) {
      close(path[step + 1].w, w - 0.1 * dw);
      close(path[step + 1].u, u - 0.1 * du);
    }
  });
  close(path.at(-1).w, 0.25, 0.004);
  close(path.at(-1).c, b, 0.004);
  assert.ok(path.at(-1).train < path.at(-1).test);
});

test('zero initialization traps the quadratic part and zero interaction removes the loss split', () => {
  const trapped = cloneDynamics(0.4, 0);
  assert.ok(trapped.every(({ u, c }) => u === 0 && c === 0));
  close(trapped.at(-1).w, 0.25);
  for (const { train, test } of cloneDynamics(0, 0.1)) close(train, test);
});

test('all displayed conditional probabilities are valid and the pair marginals agree', () => {
  const signs = [-1, 1];
  for (const b of [0, 0.2, 0.4]) {
    for (const x of signs) for (const z of signs) {
      const p = positiveProbability(x, z, b);
      close(p, (1 + 0.25 * (x - z) + b * x * z) / 2);
      assert.ok(p > 0 && p < 1);
      const average = f => (f(-1) + f(1)) / 2;
      close(average(t => positiveProbability(x, t, b)), (1 + 0.25 * x) / 2);
      close(average(t => positiveProbability(t, z, b)), (1 - 0.25 * z) / 2);
    }
    for (const initial of [0, 0.01, 0.1]) {
      for (const { w, c } of cloneDynamics(b, initial)) {
        assert.ok(2 * Math.abs(w) + Math.abs(c) <= 1);
      }
    }
  }
});

test('mixed attention interpolates row probabilities and respects swaps and joint sign flips', () => {
  const u = 1.2, v = -0.7;
  for (const omega of [0, 0.3, 1]) {
    const matrix = mixAttention(u, v, omega);
    const flipped = mixAttention(-u, -v, omega);
    const swapped = mixAttention(v, u, omega);
    assert.equal(matrix.length, 2);
    matrix.forEach((row, i) => {
      distribution(row, 2);
      const query = [u, v][i];
      const first = Math.exp(query * u) / (Math.exp(query * u) + Math.exp(query * v));
      close(row[0], (1 - omega) * first + omega * [0.6, 0.4][i]);
      row.forEach((p, j) => {
        close(p, flipped[i][j]);
        close(p, swapped[1 - i][1 - j]);
      });
    });
  }
});

test('the semantic transition precedes the linear baseline crossing on the tabulated grid', () => {
  const { critical, linear } = phaseAt(1.357, 0.3);
  close(critical, 1.241018, 1e-6);
  close(linear, 1.450580, 1e-6);
  for (const omega of [0, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35]) {
    const { critical, linear } = phaseAt(1, omega);
    assert.ok(critical < linear);
    assert.equal(phaseAt(critical - 1e-5, omega).semantic, false);
    assert.equal(phaseAt(critical + 1e-5, omega).semantic, true);
    assert.equal(phaseAt(linear - 1e-5, omega).beatsBaseline, false);
    assert.equal(phaseAt(linear + 1e-5, omega).beatsBaseline, true);
  }
  assert.throws(() => phaseAt(1, 0.28), RangeError);
});

test('seeded test errors reproduce the three regimes against a shared linear baseline', () => {
  const rows = simulateTest(42, 30000);
  assert.deepEqual(rows, simulateTest(42, 30000));
  assert.equal(rows.length, 3);
  close(rows[0].baseline, 0.00197, 0.00015);
  rows.forEach(({ alpha, mse, baseline, se }, i) => {
    close(alpha, [0.905, 1.357, 1.786][i], 0.0005);
    close(baseline, rows[0].baseline);
    assert.ok(se > 0 && se < 0.0001);
    close(mse, [0.00329, 0.00209, 0.00158][i], 5 * se + 0.00001);
    assert.equal(mse < baseline, phaseAt(alpha, 0.3).beatsBaseline);
  });
});
