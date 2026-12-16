import { seededRandom } from '../../assets/js/id-data.js';

// Edge order is 12, 13, 23. The two endpoints share a single parameter.
const pairs = [[0, 1], [0, 2], [1, 2]];
export const teacher = [2, 1, 1];
const U = [[1, .5, 0], [.5, 1, .5], [0, .5, 1]];
const identity = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const states = Array.from({ length: 27 }, (_, n) =>
  [Math.floor(n / 9), Math.floor(n / 3) % 3, n % 3]);

function softmax(logits) {
  const max = Math.max(...logits);
  const exp = logits.map(z => Math.exp(z - max));
  const sum = exp.reduce((a, b) => a + b);
  return exp.map(x => x / sum);
}

function energy(tokens, edges, similarity) {
  return -pairs.reduce((sum, [i, j], k) => sum + edges[k] * similarity[tokens[i]][tokens[j]], 0);
}

// Compute the two predictions independently. The mask has a zero value
// but still occupies a slot in the position softmax.
export function predict(left, right, beta, standard) {
  const similarity = standard ? identity : U;
  const energies = similarity.map((_, c) => energy([left, c, right], teacher, similarity));
  const gibbs = softmax(energies.map(e => -beta * e));
  const weights = softmax([Math.log(2), 0, 0]);
  const logits = similarity.map(row => 4 * beta * (weights[0] * row[left] + weights[2] * row[right]));
  const similarities = [similarity[1][left], similarity[1][right], similarity[left][right]];
  return { energies, gibbs, logits, attention: softmax(logits), similarities };
}

export const population = softmax(states.map(s => -energy(s, teacher, U)));

// Draw i.i.d. sequences directly from the 27-state joint distribution.
// The loss depends only on the relative count of each unique sequence.
export function sample(size, seed) {
  const random = seededRandom(seed);
  const counts = states.map(() => 0);
  for (let m = 0; m < size; m++) {
    let u = random();
    let k = 0;
    while (k < counts.length - 1 && u >= population[k]) u -= population[k++];
    counts[k]++;
  }
  return counts.map(n => n / size);
}

export function lossAndGradient(edges, frequencies) {
  let loss = 0;
  const gradient = [0, 0, 0];
  states.forEach((s, index) => {
    const weight = frequencies[index] / 3;
    if (!weight) return;
    for (let i = 0; i < 3; i++) {
      const field = [0, 0, 0];
      // Only edges touching the mask contribute to the local field.
      pairs.forEach(([a, b], k) => {
        if (a !== i && b !== i) return;
        const neighbour = s[a === i ? b : a];
        U.forEach((row, c) => { field[c] += edges[k] * row[neighbour]; });
      });
      const p = softmax(field);
      loss -= weight * Math.log(p[s[i]]);
      pairs.forEach(([a, b], k) => {
        if (a !== i && b !== i) return;
        const neighbour = s[a === i ? b : a];
        const expected = p.reduce((sum, pc, c) => sum + pc * U[c][neighbour], 0);
        gradient[k] += weight * (expected - U[s[i]][neighbour]);
      });
    }
  });
  return { loss, gradient };
}

export function fit(frequencies, steps) {
  let edges = [0, 0, 0];
  const history = [];
  for (let step = 0; step <= steps; step++) {
    const { loss, gradient } = lossAndGradient(edges, frequencies);
    const test = lossAndGradient(edges, population).loss;
    history.push({ edges, train: loss, test });
    edges = edges.map((v, k) => Math.max(0, v - 2 * gradient[k]));
  }
  return history;
}
