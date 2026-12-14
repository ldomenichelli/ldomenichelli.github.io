const TOLERANCE = 1e-10;
const MAX_STEPS = 8;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const subtract = (a, b) => [a[0] - b[0], a[1] - b[1]];
const scaled = (a, scale) => [a[0] * scale, a[1] * scale];

function orthogonalCoefficients(target, atoms, active) {
  const coefficients = [0, 0];
  const first = active[0];
  const r11 = Math.hypot(...atoms[first]);
  const q1 = scaled(atoms[first], 1 / r11);
  if (active.length === 1) {
    coefficients[first] = dot(q1, target) / r11;
    return coefficients;
  }
  // Two-column QR with reorthogonalization, without forming normal equations.
  const second = active[1];
  let r12 = dot(q1, atoms[second]);
  let perpendicular = subtract(atoms[second], scaled(q1, r12));
  const correction = dot(q1, perpendicular);
  perpendicular = subtract(perpendicular, scaled(q1, correction));
  r12 += correction;
  const r22 = Math.hypot(...perpendicular);
  if (r22 <= TOLERANCE) throw new Error('The selected atoms are linearly dependent.');
  const q2 = scaled(perpendicular, 1 / r22);
  coefficients[second] = dot(q2, target) / r22;
  coefficients[first] = (dot(q1, target) - r12 * coefficients[second]) / r11;
  return coefficients;
}

/** Two-dimensional demo trace, including step zero. Atom indices are zero-based. */
export function pursuitTrace({ method = 'mp', dictionary = 'correlated', maxSteps = MAX_STEPS } = {}) {
  if (!['mp', 'omp'].includes(method)) throw new RangeError('Unknown pursuit method.');
  if (!['correlated', 'orthogonal'].includes(dictionary)) throw new RangeError('Unknown dictionary.');
  if (!Number.isInteger(maxSteps) || maxSteps < 0 || maxSteps > MAX_STEPS) {
    throw new RangeError('maxSteps must be an integer from 0 to 8.');
  }
  const target = [1, 1];
  const atoms = [[1, 0], dictionary === 'correlated' ? [0.6, 0.8] : [0, 1]];
  let coefficients = [0, 0];
  const active = [];
  const steps = [];
  function record(selected = null, correlation = 0) {
    const approximation = [
      coefficients[0] * atoms[0][0] + coefficients[1] * atoms[1][0],
      coefficients[0] * atoms[0][1] + coefficients[1] * atoms[1][1]
    ];
    const residual = subtract(target, approximation);
    const state = { step: steps.length, selected, correlation, coefficients: [...coefficients],
      approximation, residual, energy: dot(residual, residual), active: [...active] };
    steps.push(state);
    return state;
  }
  let state = record();
  for (let iteration = 0; iteration < maxSteps; iteration += 1) {
    if (state.energy <= TOLERANCE ** 2) break;
    let selected = -1, correlation = 0, largestMagnitude = -1;
    for (let index = 0; index < atoms.length; index += 1) {
      if (method === 'omp' && active.includes(index)) continue;
      const candidate = dot(atoms[index], state.residual);
      // Strict comparison retains the first index in an exact tie.
      if (Math.abs(candidate) > largestMagnitude) {
        selected = index;
        correlation = candidate;
        largestMagnitude = Math.abs(candidate);
      }
    }
    if (selected === -1 || largestMagnitude === 0) break;
    if (!active.includes(selected)) active.push(selected);
    if (method === 'mp') coefficients[selected] += correlation;
    else coefficients = orthogonalCoefficients(target, atoms, active);
    state = record(selected, correlation);
  }
  return { method, dictionary, maxSteps, tolerance: TOLERANCE, target, atoms, steps,
    converged: state.energy <= TOLERANCE ** 2 };
}

function renderMath() {
  if (!window.katex) return;
  document.querySelectorAll('[data-tex]').forEach(element => {
    try {
      window.katex.render(element.dataset.tex, element, {
        displayMode: element.classList.contains('math-display'),
        output: 'htmlAndMathml', throwOnError: true, strict: 'error', trust: false, fleqn: true
      });
    } catch (error) {
      // The original, readable HTML remains available if a formula cannot render.
      element.dataset.mathError = error.message;
    }
  });
}

const COLORS = { target: '#171717', approximation: '#41644e', residual: '#b82020' };
function svgElement(tag, attributes = {}, text) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, String(value)));
  if (text !== undefined) element.textContent = text;
  return element;
}
function drawTrace(svg, trace, state) {
  const drawing = svgElement('g', { id: 'pursuit-drawing' });
  const point = ([x, y]) => [140 + 205 * x, 320 - 205 * y];
  const definitions = svgElement('defs');
  for (const [name, color] of Object.entries(COLORS)) {
    const marker = svgElement('marker', { id: `pursuit-arrow-${name}`, viewBox: '0 0 8 8',
      refX: 7, refY: 4, markerWidth: 6, markerHeight: 6, orient: 'auto' });
    marker.append(svgElement('path', { d: 'M 0 0 L 8 4 L 0 8 Z', fill: color }));
    definitions.append(marker);
  }
  drawing.append(definitions);
  function line(from, to, attributes = {}) {
    const [x1, y1] = point(from), [x2, y2] = point(to);
    drawing.append(svgElement('line', { x1, y1, x2, y2, ...attributes }));
  }
  function label(text, position, dx = 0, dy = 0, color = '#656565') {
    const [x, y] = point(position);
    drawing.append(svgElement('text', { x: x + dx, y: y + dy, fill: color, 'font-size': 16 }, text));
  }
  for (const value of [0.5, 1]) {
    line([value, -0.2], [value, 1.4], { stroke: '#e7e7e3' });
    line([-0.4, value], [2, value], { stroke: '#e7e7e3' });
    label(String(value), [value, 0], -8, 24);
    label(String(value), [0, value], -35, 5);
  }
  line([-0.4, 0], [2, 0], { stroke: '#aaa' });
  line([0, -0.2], [0, 1.4], { stroke: '#aaa' });
  label('0', [0, 0], -18, 24);
  trace.atoms.forEach((atom, index) => {
    const endpoint = scaled(atom, 1.35);
    line([0, 0], endpoint, { stroke: '#888', 'stroke-width': 2, 'stroke-dasharray': '6 6' });
    label(index === 0 ? 'd₁' : 'd₂', endpoint, 10, index === 0 ? -10 : 0);
  });
  // A broad translucent target remains visible when vectors coincide.
  line([0, 0], trace.target, { stroke: COLORS.target, 'stroke-width': 5,
    'stroke-opacity': 0.35, 'marker-end': 'url(#pursuit-arrow-target)' });
  if (Math.hypot(...state.approximation) > TOLERANCE) {
    line([0, 0], state.approximation, { stroke: COLORS.approximation, 'stroke-width': 2.5,
      'marker-end': 'url(#pursuit-arrow-approximation)' });
  }
  if (state.energy > TOLERANCE ** 2) {
    line(state.approximation, trace.target, { stroke: COLORS.residual, 'stroke-width': 2.5,
      'marker-end': 'url(#pursuit-arrow-residual)' });
    label('r', [(state.approximation[0] + 1) / 2, (state.approximation[1] + 1) / 2],
      42, 4, COLORS.residual);
  } else label('r ≈ 0', trace.target, 16, 49, COLORS.residual);
  const [cx, cy] = point(state.approximation);
  drawing.append(svgElement('circle', { cx, cy, r: 4, fill: COLORS.approximation }));
  label('x', trace.target, 10, -14, COLORS.target);
  label('x̂', state.approximation, 12, 24, COLORS.approximation);
  svg.querySelector('#pursuit-drawing').replaceWith(drawing);
  svg.querySelector('desc').textContent = `Step ${state.step}. Input (1, 1); approximation ` +
    `(${state.approximation.map(formatNumber).join(', ')}); residual ` +
    `(${state.residual.map(formatNumber).join(', ')}).`;
}
function formatNumber(value) {
  return Math.abs(value) < 1e-12 ? '0' : String(Number(value.toPrecision(5)));
}
function initializePursuit() {
  renderMath();
  const elements = Object.fromEntries(['method', 'dictionary', 'next', 'reset', 'plot', 'step',
    'energy', 'coefficients', 'status'].map(id => [id, document.getElementById(`pursuit-${id}`)]));
  if (Object.values(elements).some(element => !element)) return;
  let trace, position = 0;
  function render() {
    const state = trace.steps[position];
    const converged = state.energy <= trace.tolerance ** 2;
    const finished = position === trace.steps.length - 1;
    elements.step.textContent = String(state.step);
    elements.energy.textContent = formatNumber(state.energy);
    elements.coefficients.textContent = `(${state.coefficients.map(formatNumber).join(', ')})`;
    elements.next.disabled = finished;
    if (converged) {
      elements.status.textContent = `Converged after ${state.step} steps: the residual norm is below 10⁻¹⁰.`;
    } else if (finished) {
      elements.status.textContent = `Reached the limit of ${trace.maxSteps} steps. The residual is still nonzero.`;
    } else if (state.step === 0) {
      elements.status.textContent = 'The initial approximation is zero. Advance one step to select an atom.';
    } else {
      elements.status.textContent = `Step ${state.step}: selected ${state.selected === 0 ? 'd₁' : 'd₂'}, ` +
        `with correlation ${formatNumber(state.correlation)}.`;
    }
    drawTrace(elements.plot, trace, state);
  }
  function reset() {
    trace = pursuitTrace({ method: elements.method.value, dictionary: elements.dictionary.value });
    position = 0;
    render();
  }
  elements.method.addEventListener('change', reset);
  elements.dictionary.addEventListener('change', reset);
  elements.reset.addEventListener('click', reset);
  elements.next.addEventListener('click', () => {
    if (position < trace.steps.length - 1) { position += 1; render(); }
  });
  reset();
  elements.method.disabled = false;
  elements.dictionary.disabled = false;
  elements.reset.disabled = false;
}
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializePursuit, { once: true });
  } else initializePursuit();
}
