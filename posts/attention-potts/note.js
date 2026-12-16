import { fit, lossAndGradient, population, predict, sample, teacher } from './potts.js';
import { gaussianCurve } from './gaussian.js';
import { cloneDynamics, depthOrders, positiveProbability } from './simplicity.js';
import { mixAttention, phaseAt, thresholds, simulateTest, solutions } from './phase.js';

const byId = id => document.getElementById(id);
const fmt = value => value.toFixed(3);
const percent = value => (value * 100).toFixed(1) + '%';

function row(parent, values) {
  const tr = parent.insertRow();
  for (const value of values) tr.insertCell().textContent = value;
  return tr;
}

function updatePrediction() {
  const beta = byId('beta').valueAsNumber;
  const { energies, gibbs, logits, attention, similarities } = predict(
    byId('left').selectedIndex, byId('right').selectedIndex, beta, byId('similarity').selectedIndex === 1);
  byId('beta-value').value = beta.toFixed(1);
  const table = byId('predictions');
  table.replaceChildren();
  const letters = ['A', 'B', 'C'];
  letters.forEach((letter, i) => {
    const tr = row(table, [letter, energies[i].toFixed(1), logits[i].toFixed(2), percent(gibbs[i]), percent(attention[i])]);
    const bar = tr.insertCell();
    bar.className = 'probability-bar';
    bar.setAttribute('aria-hidden', 'true');
    const track = document.createElement('span');
    track.style.setProperty('--chance', percent(gibbs[i]));
    bar.append(track);
  });
  const top = Math.max(...gibbs);
  const winners = letters.filter((_, i) => Math.abs(gibbs[i] - top) < 1e-12);
  const message = winners.length === 3 ? 'All three letters are equally likely.'
    : winners.join(' and ') + (winners.length > 1 ? ' tie at ' : ' leads with ') + percent(top) + '.';
  byId('prediction-status').textContent = message + ' Loss if the answer is B = ' + fmt(-Math.log(gibbs[1])) + ' nats.';
  const [left, right, visible] = similarities;
  const field = 2 * left + right;
  const weights = logits.map(score => Math.exp(score - Math.max(...logits)).toFixed(4));
  byId('field-work').textContent = 'B matches the left letter with similarity ' + left + ' and the right with ' + right
    + '. Its field is 2 × ' + left + ' + 1 × ' + right + ' = ' + field + '.';
  byId('energy-work').textContent = 'The visible pair contributes ' + (-visible) + ' to every energy. For B the energy is '
    + (-visible) + ' − ' + field + ' = ' + energies[1] + '. Attention gives the logit β × field = '
    + beta.toFixed(1) + ' × ' + field + ' = ' + logits[1].toFixed(2) + '.';
  byId('softmax-work').textContent = 'Subtract the largest logit from each logit, then exponentiate. Divide the weight of B by the total. '
    + 'P(B) ≈ ' + weights[1] + ' / (' + weights.join(' + ') + ') ≈ ' + percent(gibbs[1]) + '.';
}

byId('mask').hidden = false;
byId('mask').addEventListener('input', updatePrediction);
byId('mask').addEventListener('reset', () => setTimeout(updatePrediction, 0));
updatePrediction();

function preparePlot(svg, width, height) {
  svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
  svg.replaceChildren();
  return (tag, attrs, content) => {
    const node = document.createElementNS(svg.namespaceURI, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (content !== undefined) node.textContent = content;
    svg.append(node);
  };
}

// All experiments use the same plotting conventions. Keep text at a readable
// size by calculating the viewBox from the rendered width, including on mobile.
function plot(id, points, index, reference, xLabel, ticks, threshold) {
  const svg = byId(id);
  const width = Math.max(svg.clientWidth, 230);
  const height = width < 500 ? 215 : 255;
  const left = 43, right = width - 18, top = 14, bottom = height - 46;
  const ys = points.flatMap(p => [p.train, p.test]).concat(reference);
  const min = Math.max(0, Math.floor((Math.min(...ys) - .025) * 10) / 10);
  const max = Math.ceil((Math.max(...ys) + .015) * 10) / 10;
  const first = points[0].x, last = points.at(-1).x;
  const x = t => left + (t - first) / (last - first) * (right - left);
  const y = t => bottom - (t - min) / (max - min) * (bottom - top);
  const add = preparePlot(svg, width, height);
  for (let i = 0; i <= 4; i++) {
    const value = min + (max - min) * i / 4;
    add('line', { x1: left, x2: right, y1: y(value), y2: y(value), class: 'gridline' });
    add('text', { x: left - 7, y: y(value) + 4, 'text-anchor': 'end' }, value.toFixed(2));
  }
  for (const t of ticks) add('text', { x: x(t), y: bottom + 18, 'text-anchor': 'middle' }, t);
  add('text', { x: (left + right) / 2, y: height - 3, 'text-anchor': 'middle' }, xLabel);
  add('line', { x1: left, x2: right, y1: y(reference), y2: y(reference), class: 'reference' });
  if (threshold) add('line', { x1: x(threshold), x2: x(threshold), y1: top, y2: bottom, class: 'threshold' });
  const point = points[index];
  add('line', { x1: x(point.x), x2: x(point.x), y1: top, y2: bottom, class: 'cursor' });
  for (const key of ['train', 'test']) {
    add('polyline', { points: points.map(p => x(p.x) + ',' + y(p[key])).join(' '), class: key });
    add('circle', { cx: x(point.x), cy: y(point[key]), r: 5, class: key });
  }
}

const optimalLoss = lossAndGradient(teacher, population).loss;
const step = byId('step');
let fitSeed = 42, history;

function showFit() {
  const n = step.valueAsNumber;
  const state = history[n];
  byId('step-value').value = n + ' / 100';
  byId('advance').disabled = byId('finish').disabled = n === 100;
  byId('start').disabled = n === 0;
  state.edges.forEach((value, k) => { byId('edge-' + k).value = fmt(value); });
  plot('fit-plot', history, n, optimalLoss, 'Gradient step', [0, 25, 50, 75, 100]);
  byId('fit-status').textContent = 'Training ' + fmt(state.train) + ' · Population ' + fmt(state.test)
    + ' · Optimal ' + fmt(optimalLoss) + ' nats' + (byId('size').value === '0' ? '' : ' · Seed ' + fitSeed);
}

function train() {
  const size = Number(byId('size').value);
  byId('fit-draw').disabled = !size;
  history = fit(size ? sample(size, fitSeed) : population, 100).map((p, x) => ({ ...p, x }));
  showFit();
}
step.addEventListener('input', showFit);
byId('size').addEventListener('change', train);
byId('fit-draw').onclick = () => { fitSeed++; train(); };
byId('start').onclick = () => { step.value = 0; showFit(); };
byId('advance').onclick = () => { step.stepUp(); showFit(); };
byId('finish').onclick = () => { step.value = step.max; showFit(); };
byId('fit-reset').onclick = () => {
  fitSeed = 42;
  byId('size').value = 240;
  step.value = 10;
  train();
};
byId('fit').hidden = false;
train();

let ridgeSeed = 42, curve;
const examples = byId('examples');
function showRidge() {
  const i = examples.valueAsNumber;
  const { M, train, test } = curve.points[i];
  const count = M + '  (M/L = ' + (M / curve.L).toFixed(2) + ')';
  byId('sample-value').value = count;
  examples.setAttribute('aria-valuetext', count);
  plot('ridge-plot', curve.points, i, curve.floor, 'Examples M', [5, 25, 50, 75, 100], curve.L - 1);
  byId('ridge-status').textContent = 'Training ' + fmt(train) + ' · Test ' + fmt(test)
    + ' · Noise floor ' + fmt(curve.floor) + ' · Seed ' + ridgeSeed;
}
function simulate() {
  const lambda = Number(byId('lambda').value);
  curve = gaussianCurve(ridgeSeed, lambda);
  examples.max = curve.points.length - 1;
  const table = byId('ridge-values');
  table.replaceChildren();
  curve.points.forEach(p => {
    p.x = p.M;
    row(table, [p.M, (p.M / curve.L).toFixed(2), fmt(p.train), fmt(p.test)]);
  });
  byId('ridge-caption').textContent = 'Mean squared errors · λ = ' + lambda + ' · Seed ' + ridgeSeed;
  showRidge();
}
examples.addEventListener('input', showRidge);
byId('lambda').addEventListener('change', simulate);
byId('redraw').onclick = () => { ridgeSeed++; simulate(); };
byId('ridge-reset').onclick = () => {
  ridgeSeed = 42;
  examples.value = 7;
  byId('lambda').value = '0.01';
  simulate();
};
byId('ridge').hidden = false;
simulate();

const depth = byId('depth');
function showOrder() {
  const n = depth.valueAsNumber;
  const { degree, order } = depthOrders(n);
  byId('depth-value').value = n;
  const sites = byId('order-sites');
  sites.replaceChildren();
  for (let i = 1; i <= degree; i++) {
    const tile = document.createElement('span');
    tile.textContent = i;
    sites.append(tile);
  }
  const mask = document.createElement('span');
  mask.textContent = '?';
  sites.append(mask);
  byId('order-status').textContent = degree + ' visible factor' + (degree > 1 ? 's' : '')
    + ' + 1 masked site = at most ' + order + ' positions.';
}
depth.addEventListener('input', showOrder);
byId('order').hidden = false;
showOrder();

const cloneStep = byId('clone-step');
const signal = byId('triple');
const initial = byId('initial-u');
let trajectory;
function showClone() {
  const n = cloneStep.valueAsNumber;
  const { w, u, c, train, test } = trajectory[n];
  const b = Number(signal.value);
  byId('clone-step-value').value = n + ' / 400';
  byId('pair-w').value = w.toFixed(4);
  byId('hidden-u').value = u.toFixed(4);
  byId('triple-c').value = c.toFixed(4);
  plot('clone-plot', trajectory, n, 0.875, 'Gradient step', [0, 100, 200, 300, 400]);
  byId('clone-status').textContent = 'Original ' + train.toFixed(4) + ' · Pair clone ' + test.toFixed(4)
    + ' · Gap ' + (test - train).toFixed(4);
  const rows = byId('clone-rows');
  rows.replaceChildren();
  for (const x of [1, -1]) for (const z of [1, -1]) {
    const prediction = w * (x - z) + c * x * z;
    row(rows, [x, z, percent(positiveProbability(x, z, b)), percent(positiveProbability(x, z, 0)), percent((1 + prediction) / 2)]);
  }
}
function trainClone() {
  const b = Number(signal.value);
  const u = Number(initial.value);
  trajectory = cloneDynamics(b, u);
  byId('triple-goal').textContent = 'Goal ' + b;
  byId('clone-hint').textContent = !b ? 'With b = 0 the distributions are identical. The two curves overlap at every step.'
    : !u ? 'The hidden weights stay at zero. Try step 400, then switch the initial weight to 0.01.'
    : 'Compare steps 50 and 400. The entire curve is shown. The vertical line marks the selected step.';
  showClone();
}
signal.addEventListener('change', trainClone);
initial.addEventListener('change', trainClone);
cloneStep.addEventListener('input', showClone);
for (const button of byId('checkpoints').querySelectorAll('button')) {
  button.onclick = () => { cloneStep.value = button.dataset.step; showClone(); };
}
byId('clone-reset').onclick = () => {
  signal.value = '0.4';
  initial.value = '0.01';
  cloneStep.value = 50;
  trainClone();
};
byId('clone-lab').hidden = false;
trainClone();

const mixInputs = ['feature-u', 'feature-v', 'mix-weight'].map(byId);
function paintMatrix(id, matrix) {
  const body = byId(id);
  body.replaceChildren();
  for (const values of matrix) {
    const tr = row(body, values.map(percent));
    values.forEach((value, i) => tr.cells[i].style.setProperty('--weight', value.toFixed(3)));
  }
}
function showMix() {
  const [u, v, omega] = mixInputs.map(input => {
    byId(input.id + '-value').value = input.valueAsNumber.toFixed(2);
    return input.valueAsNumber;
  });
  const teacher = mixAttention(u, v, omega);
  paintMatrix('matrix-content', mixAttention(u, v, 0));
  paintMatrix('matrix-teacher', teacher);
  byId('mix-readout').textContent = 'First output ≈ ' + teacher[0][0].toFixed(4)
    + ' × token 1 + ' + teacher[0][1].toFixed(4) + ' × token 2';
}
mixInputs.forEach(input => input.addEventListener('input', showMix));
byId('mix-reset').onclick = () => {
  mixInputs.forEach(input => { input.value = input.defaultValue; });
  showMix();
};
byId('mechanism').hidden = false;
paintMatrix('matrix-position', mixAttention(0, 0, 1));
showMix();

const alphaInput = byId('phase-alpha');
const omegaInput = byId('phase-omega');
function showPhase() {
  const alpha = alphaInput.valueAsNumber, omega = Number(omegaInput.value);
  const { critical, linear, semantic, beatsBaseline } = phaseAt(alpha, omega);
  byId('alpha-value').value = 'α = ' + alpha.toFixed(2);
  byId('train-rule').textContent = alpha === critical ? 'Tied' : semantic ? 'Semantic' : 'Positional';
  byId('test-rule').textContent = beatsBaseline ? 'Attention head' : 'Fixed matrix';
  byId('train-cut').textContent = 'αc ≈ ' + fmt(critical);
  byId('test-cut').textContent = 'αℓ ≈ ' + fmt(linear);
  byId('phase-status').textContent = alpha === critical ? 'The two training objectives meet here.'
    : beatsBaseline ? 'The semantic solution now beats the linear baseline on new sequences.'
    : semantic ? 'The semantic solution wins in training. The fixed matrix still wins on new sequences.'
    : 'The positional solution wins in training. The fixed matrix wins on new sequences.';

  const svg = byId('phase-plot');
  const width = Math.max(svg.clientWidth, 230), height = 265;
  const add = preparePlot(svg, width, height);
  const left = 43, right = width - 18, top = 25, bottom = height - 46;
  const x = t => left + t / 2 * (right - left);
  const y = t => bottom - t / 0.35 * (bottom - top);
  const path = index => thresholds.map(point => x(point[index]) + ',' + y(point[0]));
  add('polygon', { points: path(1).concat(path(2).reverse()).join(' '), fill: '#e8dcb8' });
  add('text', { x: left, y: 11 }, 'Position ω');
  for (const [value] of thresholds) {
    add('line', { x1: left, x2: right, y1: y(value), y2: y(value), class: value === omega ? 'cursor' : 'gridline' });
    add('text', { x: left - 7, y: y(value) + 4, 'text-anchor': 'end' }, value.toFixed(2));
  }
  for (const tick of [0, 0.5, 1, 1.5, 2]) {
    add('text', { x: x(tick), y: bottom + 18, 'text-anchor': 'middle' }, tick);
  }
  add('text', { x: (left + right) / 2, y: height - 3, 'text-anchor': 'middle' }, 'Sample ratio α = n / d');
  add('polyline', { points: path(1).join(' '), class: 'train' });
  add('polyline', { points: path(2).join(' '), class: 'test', 'stroke-dasharray': '7 3' });
  add('line', { x1: x(alpha), x2: x(alpha), y1: top, y2: bottom, class: 'cursor' });
  add('circle', { cx: x(alpha), cy: y(omega), r: 5, class: 'selected-point' });
  svg.onclick = event => {
    const pointer = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM().inverse());
    // Snap position to the closest published row. The range input clamps alpha.
    const [closest] = thresholds.reduce((a, b) =>
      Math.abs(y(a[0]) - pointer.y) < Math.abs(y(b[0]) - pointer.y) ? a : b);
    omegaInput.value = String(closest);
    alphaInput.value = (2 * (pointer.x - left) / (right - left)).toFixed(2);
    showPhase();
  };
}
alphaInput.addEventListener('input', showPhase);
omegaInput.addEventListener('change', showPhase);
byId('phase-reset').onclick = () => {
  omegaInput.value = '0.3';
  alphaInput.value = alphaInput.defaultValue;
  showPhase();
};
byId('phase-map').hidden = false;
showPhase();

const drawCount = byId('draw-count');
let testSeed = 42;
function showTestDraws() {
  const results = simulateTest(testSeed, Number(drawCount.value));
  const rows = byId('test-rows');
  rows.replaceChildren();
  for (const {alpha, mse, se} of results) {
    row(rows, [fmt(alpha), phaseAt(alpha, 0.3).semantic ? 'Semantic' : 'Positional', mse.toFixed(6), se.toFixed(6)]);
  }
  byId('test-status').textContent = 'Fixed matrix MSE ' + results[0].baseline.toFixed(6) + ' · Seed ' + testSeed;
}
drawCount.addEventListener('change', showTestDraws);
byId('draw-again').onclick = () => { testSeed++; showTestDraws(); };
byId('draw-reset').onclick = () => {
  drawCount.value = '50000';
  testSeed = 42;
  showTestDraws();
};
for (const {alpha, q, m, theta} of solutions) {
  row(byId('overlap-rows'), [fmt(alpha), ...[q, m, theta].map(v => v.toFixed(5))]);
}
byId('test-draws').hidden = false;
showTestDraws();

for (const [id, draw] of [['fit-plot', showFit], ['ridge-plot', showRidge], ['clone-plot', showClone], ['phase-plot', showPhase]]) {
  const svg = byId(id);
  let width = svg.clientWidth;
  new ResizeObserver(() => {
    if (width !== svg.clientWidth) {
      width = svg.clientWidth;
      draw();
    }
  }).observe(svg);
}
