/* Input-space comparisons, not probabilities of familiarity or correctness. */
const lengths = { mlp: 2, cnn: 64, rnn: 10 };
const copy = value => JSON.parse(JSON.stringify(value));

function validate(kind, input) {
  if (kind === 'gnn') {
    if (!input || !Array.isArray(input.nodes) || input.nodes.length !== 7 || !Array.isArray(input.edges)) throw new TypeError('Expected a seven-node graph');
    for (const node of input.nodes) if (!Number.isFinite(node.value) || Math.abs(node.value) > 1) throw new RangeError('Node values must be in [-1, 1]');
    for (const edge of input.edges) if (!Array.isArray(edge) || edge.length !== 2 || edge.some(index => !Number.isInteger(index) || index < 0 || index >= 7)) throw new RangeError('Invalid graph edge');
    return;
  }
  if (!(kind in lengths)) throw new RangeError(`Unknown network: ${kind}`);
  if (!Array.isArray(input) || input.length !== lengths[kind]) throw new TypeError(`Invalid ${kind} input shape`);
  const lower = kind === 'cnn' ? 0 : -1;
  if (input.some(value => !Number.isFinite(value) || value < lower || value > 1)) throw new RangeError(`Input values must be in [${lower}, 1]`);
}

function meanSquareDifference(a, b, amplitude) {
  return a.reduce((sum, value, index) => sum + ((value - b[index]) / amplitude) ** 2, 0) / a.length;
}

function graphEdges(input) {
  // The seven node indices retain their meaning. This does not perform graph
  // matching, and therefore does not claim invariance to node permutations.
  const adjacency = new Set(input.edges.filter(([a, b]) => a !== b).map(([a, b]) => `${Math.min(a, b)}:${Math.max(a, b)}`));
  const result = [];
  for (let a = 0; a < 7; a++) for (let b = a + 1; b < 7; b++) result.push(Number(adjacency.has(`${a}:${b}`)));
  return result;
}

export function inputDistance(kind, a, b) {
  validate(kind, a);
  validate(kind, b);
  if (kind !== 'gnn') return Math.sqrt(meanSquareDifference(a, b, kind === 'cnn' ? 1 : 2));
  const values = meanSquareDifference(a.nodes.map(node => node.value), b.nodes.map(node => node.value), 2);
  const edges = meanSquareDifference(graphEdges(a), graphEdges(b), 1);
  // Each group contributes half the squared distance, regardless of dimension.
  return Math.sqrt((values + edges) / 2);
}

export function nearestTraining(engine, input = engine.input, limit = 3) {
  const count = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 3;
  return engine.samples
    .map((sample, index) => ({ sample, index }))
    .filter(({ sample }) => sample.split === 'train')
    .map(({ sample, index }) => ({ index, input: copy(sample.input), target: sample.target, distance: inputDistance(engine.kind, input, sample.input) }))
    .sort((a, b) => a.distance - b.distance || a.index - b.index)
    .slice(0, count);
}

export function makeProbe(kind, base) {
  if (kind === 'mlp') return [0, 0];
  if (kind === 'cnn') return Array(64).fill(1);
  if (kind === 'rnn') return Array.from({ length: 10 }, (_, i) => i % 2 ? -1 : 1);
  validate(kind, base);
  return { ...copy(base), nodes: base.nodes.map(node => ({ ...node, value: 1 })) };
}

export function interpolateInput(kind, from, to, t) {
  validate(kind, from);
  validate(kind, to);
  if (!Number.isFinite(t)) throw new TypeError('Interpolation position must be finite');
  const amount = Math.max(0, Math.min(1, t));
  const mix = (a, b) => amount === 0 ? a : amount === 1 ? b : a + (b - a) * amount;
  if (kind !== 'gnn') return from.map((value, index) => mix(value, to[index]));
  // Feature interpolation follows the source graph. Layout and discrete edges
  // remain unchanged; the built-in probe endpoint shares that same topology.
  return { ...copy(from), nodes: from.nodes.map((node, index) => ({ ...node, value: mix(node.value, to.nodes[index].value) })) };
}
