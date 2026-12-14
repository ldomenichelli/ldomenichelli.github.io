import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../assets/js/matching-pursuit-notes.js', import.meta.url), 'utf8');
const { pursuitTrace } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
function close(actual, expected, tolerance = 1e-12) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `Expected ${actual} to be near ${expected}`);
}

test('every state reconstructs the target from coefficients and residual', () => {
  for (const method of ['mp', 'omp']) for (const dictionary of ['correlated', 'orthogonal']) {
    const trace = pursuitTrace({ method, dictionary });
    for (const state of trace.steps) {
      for (let dimension = 0; dimension < 2; dimension += 1) {
        close(state.approximation[dimension] + state.residual[dimension], trace.target[dimension]);
        close(state.approximation[dimension], state.coefficients.reduce((sum, coefficient, index) =>
          sum + coefficient * trace.atoms[index][dimension], 0));
      }
      close(state.energy, dot(state.residual, state.residual));
    }
  }
});
test('MP energy drop equals the squared selected correlation at every step', () => {
  const trace = pursuitTrace();
  assert.equal(trace.steps.length, 9);
  for (let index = 1; index < trace.steps.length; index += 1) {
    const previous = trace.steps[index - 1], state = trace.steps[index];
    close(state.correlation, dot(trace.atoms[state.selected], previous.residual));
    assert.ok(state.energy <= previous.energy);
    close(previous.energy - state.energy, state.correlation ** 2);
    close(dot(trace.atoms[state.selected], state.residual), 0);
  }
});
test('MP revisits a correlated atom and accumulates its negative correction', () => {
  const trace = pursuitTrace();
  assert.deepEqual(trace.steps.slice(1, 4).map(state => state.selected), [1, 0, 1]);
  close(trace.steps[1].coefficients[1], 1.4);
  close(trace.steps[2].residual[1], -0.12);
  close(trace.steps[3].coefficients[1], 1.304);
  close(trace.steps[3].energy, 0.005184);
  assert.equal(trace.converged, false);
});
test('OMP refits both coefficients and terminates after two selections', () => {
  const trace = pursuitTrace({ method: 'omp' });
  assert.equal(trace.steps.length, 3);
  assert.equal(trace.converged, true);
  close(trace.steps.at(-1).coefficients[0], 0.25);
  close(trace.steps.at(-1).coefficients[1], 1.25);
  assert.ok(Math.hypot(...trace.steps.at(-1).residual) <= trace.tolerance);
});
test('OMP residual is orthogonal to the entire selected span', () => {
  const trace = pursuitTrace({ method: 'omp' });
  for (const state of trace.steps) for (const index of state.active) {
    close(dot(trace.atoms[index], state.residual), 0);
  }
});
test('both methods agree for orthogonal atoms and resolve ties by index', () => {
  for (const method of ['mp', 'omp']) {
    const trace = pursuitTrace({ method, dictionary: 'orthogonal' });
    assert.equal(trace.steps.length, 3);
    assert.deepEqual(trace.steps.slice(1).map(state => state.selected), [0, 1]);
    assert.equal(trace.converged, true);
    assert.deepEqual(trace.steps.at(-1).coefficients, [1, 1]);
    assert.deepEqual(trace.steps.at(-1).residual, [0, 0]);
  }
});
test('iteration budget stops an unfinished trace', () => {
  const trace = pursuitTrace({ maxSteps: 1 });
  assert.equal(trace.steps.length, 2);
  assert.equal(trace.converged, false);
  assert.equal(pursuitTrace({ maxSteps: 0 }).steps.length, 1);
  assert.throws(() => pursuitTrace({ maxSteps: 9 }), RangeError);
});
