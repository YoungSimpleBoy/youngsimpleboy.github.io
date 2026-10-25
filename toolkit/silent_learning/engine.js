/* Small deterministic neural networks. No rendering and no third-party runtime. */
const TAU = Math.PI * 2;
const clone = value => JSON.parse(JSON.stringify(value));
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const zeros = length => new Float64Array(length);
const sigmoidSoftmax = logits => {
  const difference = clamp(logits[1] - logits[0], -40, 40);
  const p1 = 1 / (1 + Math.exp(-difference));
  return [1 - p1, p1];
};
const crossEntropy = (probabilities, target) => -Math.log(Math.max(1e-12, probabilities[target]));
const entropy = probabilities => -probabilities.reduce((sum, p) => sum + p * Math.log(Math.max(p, 1e-12)), 0) / Math.LN2;

function randomGenerator(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(random) {
  return Math.sqrt(-2 * Math.log(Math.max(1e-10, random()))) * Math.cos(TAU * random());
}

function buildDataset(kind, seed) {
  const random = randomGenerator(seed + 997);
  const counts = { mlp: [80, 32], cnn: [64, 24], rnn: [64, 24], gnn: [84, 28] }[kind];
  const samples = [];
  for (let index = 0; index < counts[0] + counts[1]; index++) {
    const target = index % 2;
    let input;
    if (kind === 'mlp') {
      const sign = random() > 0.5 ? 1 : -1;
      input = [sign * (0.16 + random() * 0.77), sign * (target ? -1 : 1) * (0.16 + random() * 0.77)];
    } else if (kind === 'cnn') {
      input = Array.from({ length: 64 }, () => random() * 0.1);
      const offset = 1 + Math.floor(random() * 5);
      const start = Math.floor(random() * 3);
      const length = 4 + Math.floor(random() * 3);
      for (let position = start; position < Math.min(8, start + length); position++) {
        const x = target === 0 ? position : offset;
        const y = target === 0 ? offset : position;
        input[y * 8 + x] = 0.84 + random() * 0.16;
        if (random() > 0.5 && offset < 6) input[target === 0 ? (y + 1) * 8 + x : y * 8 + x + 1] = 0.42 + random() * 0.25;
      }
    } else if (kind === 'rnn') {
      const direction = target ? 1 : -1;
      const offset = (random() - 0.5) * 0.52;
      const amplitude = 0.4 + random() * 0.36;
      const phase = random() * TAU;
      input = Array.from({ length: 10 }, (_, t) => clamp(offset + direction * amplitude * (t / 4.5 - 1) + Math.sin(t * 0.9 + phase) * 0.13 + gaussian(random) * 0.07, -1, 1));
    } else {
      const first = Math.floor(random() * 7);
      const distance = target ? 1 : 2 + Math.floor(random() * 2);
      const second = (first + distance) % 7;
      input = {
        nodes: Array.from({ length: 7 }, (_, i) => ({
          x: Math.cos(TAU * i / 7 - Math.PI / 2) * 0.8,
          y: Math.sin(TAU * i / 7 - Math.PI / 2) * 0.8,
          value: (i === first || i === second ? 0.82 : -0.82) + (random() - 0.5) * 0.2
        })),
        edges: Array.from({ length: 7 }, (_, i) => [i, (i + 1) % 7])
      };
    }
    samples.push({ input, target, split: index < counts[0] ? 'train' : 'test' });
  }
  return samples;
}

function makeParameters(kind, random) {
  const params = {};
  const add = (name, count, scale = 0) => {
    params[name] = { value: Float64Array.from({ length: count }, () => scale ? gaussian(random) * scale : 0), grad: zeros(count), m: zeros(count), v: zeros(count) };
  };
  if (kind === 'mlp') {
    add('w1', 12, 0.7); add('b1', 6, 0.04);
    add('w2', 30, 0.42); add('b2', 5, 0.04);
    add('out', 10, 0.38); add('bias', 2);
  } else if (kind === 'cnn') {
    add('kernel', 27, 0.3); add('convBias', 3, 0.02);
    add('out', 54, 0.2); add('bias', 2);
  } else if (kind === 'rnn') {
    add('wx', 5, 0.6); add('wh', 25, 0.3); add('bh', 5, 0.02);
    add('out', 10, 0.35); add('bias', 2);
  } else {
    add('self1', 5, 0.6); add('neighbor1', 5, 0.6); add('b1', 5, 0.12);
    add('self2', 25, 0.4); add('neighbor2', 25, 0.4); add('b2', 5, 0.08);
    add('out', 10, 0.4); add('bias', 2);
  }
  return params;
}

function linearTanh(input, weights, biases, count) {
  const result = zeros(count);
  for (let j = 0; j < count; j++) {
    let sum = biases[j];
    for (let i = 0; i < input.length; i++) sum += weights[j * input.length + i] * input[i];
    result[j] = Math.tanh(sum);
  }
  return result;
}

function backLinearTanh(input, output, upstream, weight, bias) {
  const downstream = zeros(input.length);
  for (let j = 0; j < output.length; j++) {
    const delta = upstream[j] * (1 - output[j] * output[j]);
    bias.grad[j] += delta;
    for (let i = 0; i < input.length; i++) {
      weight.grad[j * input.length + i] += delta * input[i];
      downstream[i] += weight.value[j * input.length + i] * delta;
    }
  }
  return downstream;
}

function adjacency(input) {
  const neighbors = Array.from({ length: input.nodes.length }, () => []);
  for (const edge of input.edges) {
    const [a, b] = edge;
    if (a === b || !neighbors[a] || !neighbors[b] || neighbors[a].includes(b)) continue;
    neighbors[a].push(b);
    neighbors[b].push(a);
  }
  return neighbors;
}

function forward(kind, params, input) {
  const p = Object.fromEntries(Object.entries(params).map(([key, value]) => [key, value.value]));
  let features, cache;
  if (kind === 'mlp') {
    const a = linearTanh(input, p.w1, p.b1, 6);
    features = linearTanh(a, p.w2, p.b2, 5);
    cache = { a };
  } else if (kind === 'cnn') {
    const activations = Array.from({ length: 3 }, () => zeros(36));
    features = zeros(27);
    for (let f = 0; f < 3; f++) {
      for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) {
        let sum = p.convBias[f];
        for (let ky = 0; ky < 3; ky++) for (let kx = 0; kx < 3; kx++) sum += input[(y + ky) * 8 + x + kx] * p.kernel[f * 9 + ky * 3 + kx];
        activations[f][y * 6 + x] = Math.tanh(sum);
      }
      for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) {
        const offset = y * 12 + x * 2;
        features[f * 9 + y * 3 + x] = (activations[f][offset] + activations[f][offset + 1] + activations[f][offset + 6] + activations[f][offset + 7]) / 4;
      }
    }
    cache = { activations };
  } else if (kind === 'rnn') {
    const states = [zeros(5)];
    for (let t = 0; t < input.length; t++) {
      const next = zeros(5);
      for (let j = 0; j < 5; j++) {
        let sum = p.bh[j] + p.wx[j] * input[t];
        for (let k = 0; k < 5; k++) sum += p.wh[j * 5 + k] * states[t][k];
        next[j] = Math.tanh(sum);
      }
      states.push(next);
    }
    features = states[states.length - 1];
    cache = { states };
  } else {
    const count = input.nodes.length;
    const neighbors = adjacency(input);
    const inputNeighbors = input.nodes.map((_, i) => neighbors[i].reduce((sum, j) => sum + input.nodes[j].value, 0) / Math.max(1, neighbors[i].length));
    const first = input.nodes.map((node, i) => Float64Array.from({ length: 5 }, (_, j) => Math.tanh(p.self1[j] * node.value + p.neighbor1[j] * inputNeighbors[i] + p.b1[j])));
    const firstNeighbors = first.map((_, i) => Float64Array.from({ length: 5 }, (_, j) => neighbors[i].reduce((sum, k) => sum + first[k][j], 0) / Math.max(1, neighbors[i].length)));
    const second = first.map((h, i) => Float64Array.from({ length: 5 }, (_, j) => {
      let sum = p.b2[j];
      for (let k = 0; k < 5; k++) sum += p.self2[j * 5 + k] * h[k] + p.neighbor2[j * 5 + k] * firstNeighbors[i][k];
      return Math.tanh(sum);
    }));
    features = Float64Array.from({ length: 5 }, (_, j) => second.reduce((sum, h) => sum + h[j], 0) / Math.max(1, count));
    cache = { neighbors, inputNeighbors, first, firstNeighbors, second };
  }
  const logits = [p.bias[0], p.bias[1]];
  for (let j = 0; j < 2; j++) for (let k = 0; k < features.length; k++) logits[j] += p.out[j * features.length + k] * features[k];
  return { input, features, cache, logits, probs: sigmoidSoftmax(logits) };
}

function backward(kind, params, pass, target) {
  const { features, input, cache } = pass;
  const outputDelta = pass.probs.map((probability, index) => probability - (target === index ? 1 : 0));
  const featureDelta = zeros(features.length);
  for (let j = 0; j < 2; j++) {
    params.bias.grad[j] += outputDelta[j];
    for (let k = 0; k < features.length; k++) {
      params.out.grad[j * features.length + k] += outputDelta[j] * features[k];
      featureDelta[k] += outputDelta[j] * params.out.value[j * features.length + k];
    }
  }
  if (kind === 'mlp') {
    const firstDelta = backLinearTanh(cache.a, features, featureDelta, params.w2, params.b2);
    backLinearTanh(input, cache.a, firstDelta, params.w1, params.b1);
  } else if (kind === 'cnn') {
    for (let f = 0; f < 3; f++) for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) {
      const activation = cache.activations[f][y * 6 + x];
      const delta = featureDelta[f * 9 + Math.floor(y / 2) * 3 + Math.floor(x / 2)] * 0.25 * (1 - activation * activation);
      params.convBias.grad[f] += delta;
      for (let ky = 0; ky < 3; ky++) for (let kx = 0; kx < 3; kx++) params.kernel.grad[f * 9 + ky * 3 + kx] += delta * input[(y + ky) * 8 + x + kx];
    }
  } else if (kind === 'rnn') {
    let hiddenDelta = featureDelta;
    for (let t = input.length - 1; t >= 0; t--) {
      const previousDelta = zeros(5);
      for (let j = 0; j < 5; j++) {
        const delta = hiddenDelta[j] * (1 - cache.states[t + 1][j] ** 2);
        params.bh.grad[j] += delta;
        params.wx.grad[j] += delta * input[t];
        for (let k = 0; k < 5; k++) {
          params.wh.grad[j * 5 + k] += delta * cache.states[t][k];
          previousDelta[k] += delta * params.wh.value[j * 5 + k];
        }
      }
      hiddenDelta = previousDelta;
    }
  } else {
    const count = input.nodes.length;
    const firstDelta = Array.from({ length: count }, () => zeros(5));
    for (let i = 0; i < count; i++) for (let j = 0; j < 5; j++) {
      const delta = featureDelta[j] / Math.max(1, count) * (1 - cache.second[i][j] ** 2);
      params.b2.grad[j] += delta;
      for (let k = 0; k < 5; k++) {
        params.self2.grad[j * 5 + k] += delta * cache.first[i][k];
        params.neighbor2.grad[j * 5 + k] += delta * cache.firstNeighbors[i][k];
        firstDelta[i][k] += delta * params.self2.value[j * 5 + k];
        for (const neighbor of cache.neighbors[i]) firstDelta[neighbor][k] += delta * params.neighbor2.value[j * 5 + k] / cache.neighbors[i].length;
      }
    }
    for (let i = 0; i < count; i++) for (let j = 0; j < 5; j++) {
      const delta = firstDelta[i][j] * (1 - cache.first[i][j] ** 2);
      params.b1.grad[j] += delta;
      params.self1.grad[j] += delta * input.nodes[i].value;
      params.neighbor1.grad[j] += delta * cache.inputNeighbors[i];
    }
  }
}

function formatPrediction(kind, params, pass) {
  const { input, features, cache, probs } = pass;
  const result = { probs, entropy: entropy(probs) };
  if (kind === 'mlp') {
    result.layers = [Array.from(input), Array.from(cache.a), Array.from(features), probs];
    result.weights = [[params.w1.value, 2, 6], [params.w2.value, 6, 5], [params.out.value, 5, 2]].map(([weights, sources, targets]) => Array.from({ length: sources }, (_, source) => Array.from({ length: targets }, (_, target) => weights[target * sources + source])));
  }
  if (kind === 'cnn') {
    result.maps = cache.activations.map(map => Array.from({ length: 6 }, (_, y) => Array.from(map.slice(y * 6, y * 6 + 6))));
    result.pooledMaps = Array.from({ length: 3 }, (_, f) => Array.from({ length: 3 }, (_, y) => Array.from(features.slice(f * 9 + y * 3, f * 9 + y * 3 + 3))));
    result.filters = Array.from({ length: 3 }, (_, f) => Array.from({ length: 3 }, (_, y) => Array.from(params.kernel.value.slice(f * 9 + y * 3, f * 9 + y * 3 + 3))));
    result.layers = [Array.from(input), cache.activations.map(map => map.reduce((a, b) => a + b, 0) / 36), Array.from(features), probs];
  }
  if (kind === 'rnn') {
    result.states = cache.states.slice(1).map(state => Array.from(state));
    result.layers = [Array.from(input), Array.from(features), probs];
  }
  if (kind === 'gnn') {
    result.nodeStates = [cache.first, cache.second].map(layer => layer.map(state => Array.from(state)));
    result.layers = [input.nodes.map(node => node.value), cache.first.map(state => state.reduce((a, b) => a + b, 0) / 5), cache.second.map(state => state.reduce((a, b) => a + b, 0) / 5), probs];
  }
  return result;
}

// The microscope follows one occurrence of an operation. Shared weights remain
// shared, while the local derivative is d(loss)/d(that occurrence's preactivation).
// This reverse pass deliberately never touches the optimizer's gradient buffers.
function localDeltas(kind, params, pass, target) {
  const { input, cache, features, probs, logits } = pass;
  const isClipped = Math.abs(logits[1] - logits[0]) >= 40 || probs[target] <= 1e-12;
  const outputDelta = probs.map((p, i) => isClipped ? 0 : p - (i === target ? 1 : 0));
  const featureDelta = Float64Array.from(features, (_, k) => outputDelta[0] * params.out.value[k] + outputDelta[1] * params.out.value[features.length + k]);
  if (kind === 'mlp') {
    const second = Float64Array.from(features, (a, j) => featureDelta[j] * (1 - a * a));
    const first = Float64Array.from(cache.a, (a, k) => second.reduce((sum, delta, j) => sum + delta * params.w2.value[j * cache.a.length + k], 0) * (1 - a * a));
    return [first, second];
  }
  if (kind === 'cnn') {
    return cache.activations.map((map, f) => Float64Array.from(map, (a, index) => {
      const y = Math.floor(index / 6), x = index % 6;
      return featureDelta[f * 9 + Math.floor(y / 2) * 3 + Math.floor(x / 2)] * 0.25 * (1 - a * a);
    }));
  }
  if (kind === 'rnn') {
    const deltas = Array.from({ length: input.length }, () => zeros(5));
    let upstream = featureDelta;
    for (let t = input.length - 1; t >= 0; t--) {
      deltas[t] = Float64Array.from(cache.states[t + 1], (a, j) => upstream[j] * (1 - a * a));
      upstream = Float64Array.from({ length: 5 }, (_, k) => deltas[t].reduce((sum, delta, j) => sum + delta * params.wh.value[j * 5 + k], 0));
    }
    return deltas;
  }
  const count = input.nodes.length;
  const firstUpstream = Array.from({ length: count }, () => zeros(5));
  const second = cache.second.map(state => Float64Array.from(state, (a, j) => featureDelta[j] / Math.max(1, count) * (1 - a * a)));
  for (let i = 0; i < count; i++) for (let j = 0; j < 5; j++) for (let k = 0; k < 5; k++) {
    firstUpstream[i][k] += second[i][j] * params.self2.value[j * 5 + k];
    for (const neighbor of cache.neighbors[i]) firstUpstream[neighbor][k] += second[i][j] * params.neighbor2.value[j * 5 + k] / cache.neighbors[i].length;
  }
  const first = cache.first.map((state, i) => Float64Array.from(state, (a, j) => firstUpstream[i][j] * (1 - a * a)));
  return [first, second];
}

function inspectNeuron(kind, params, pass, requested = {}, target = 0) {
  const { input, cache, features } = pass;
  const coordinate = (key, fallback, max) => clamp(Number.isFinite(Number(requested[key])) && requested[key] !== null ? Math.round(Number(requested[key])) : fallback, 0, max);
  const terms = [];
  const term = (value, name, index, source) => {
    const weight = params[name].value[index];
    terms.push({ input: value, weight, contribution: value * weight, param: { name, index }, source });
  };
  let selection, biasParam, activation, gradient, operation, localContext;
  const deltas = localDeltas(kind, params, pass, target);
  if (kind === 'mlp') {
    const layer = coordinate('layer', 0, 1), unit = coordinate('unit', 0, layer ? 4 : 5);
    selection = { layer, unit };
    const inputs = layer ? cache.a : input;
    inputs.forEach((value, source) => term(value, layer ? 'w2' : 'w1', unit * inputs.length + source, { kind: layer ? 'state' : 'input', layer: layer - 1, unit: source, value }));
    biasParam = { name: layer ? 'b2' : 'b1', index: unit };
    activation = (layer ? features : cache.a)[unit];
    gradient = deltas[layer][unit];
    operation = 'dense';
    localContext = { layerCount: 2, unitCount: layer ? 5 : 6, sourceCount: inputs.length };
  } else if (kind === 'cnn') {
    const filter = coordinate('filter', 0, 2), row = coordinate('row', 2, 5), col = coordinate('col', 2, 5);
    selection = { filter, row, col };
    for (let ky = 0; ky < 3; ky++) for (let kx = 0; kx < 3; kx++) {
      const value = input[(row + ky) * 8 + col + kx];
      term(value, 'kernel', filter * 9 + ky * 3 + kx, { kind: 'pixel', row: row + ky, col: col + kx, kernelRow: ky, kernelCol: kx, value });
    }
    biasParam = { name: 'convBias', index: filter };
    activation = cache.activations[filter][row * 6 + col];
    gradient = deltas[filter][row * 6 + col];
    operation = 'convolution';
    localContext = { filterCount: 3, rows: 6, cols: 6, inputRows: 8, inputCols: 8, kernelSize: 3, sharedOccurrences: 36 };
  } else if (kind === 'rnn') {
    const time = coordinate('time', Math.min(5, input.length - 1), input.length - 1), unit = coordinate('unit', 0, 4);
    selection = { time, unit };
    term(input[time], 'wx', unit, { kind: 'input', time, value: input[time] });
    cache.states[time].forEach((value, source) => term(value, 'wh', unit * 5 + source, { kind: 'state', time: time - 1, unit: source, value }));
    biasParam = { name: 'bh', index: unit };
    activation = cache.states[time + 1][unit];
    gradient = deltas[time][unit];
    operation = 'recurrence';
    localContext = { timeCount: input.length, unitCount: 5, sharedOccurrences: input.length, previousState: Array.from(cache.states[time]) };
  } else {
    const layer = coordinate('layer', 0, 1), node = coordinate('node', 0, input.nodes.length - 1), unit = coordinate('unit', 0, 4);
    selection = { layer, node, unit };
    const neighbors = cache.neighbors[node], divisor = Math.max(1, neighbors.length);
    const dimensions = layer ? 5 : 1;
    const values = source => layer ? cache.first[source] : [input.nodes[source].value];
    values(node).forEach((value, dimension) => term(value, layer ? 'self2' : 'self1', layer ? unit * 5 + dimension : unit, { kind: 'self', layer: layer - 1, node, unit: dimension, value, scale: 1 }));
    for (const neighbor of neighbors) values(neighbor).forEach((value, dimension) => term(value / divisor, layer ? 'neighbor2' : 'neighbor1', layer ? unit * 5 + dimension : unit, { kind: 'neighbor', layer: layer - 1, node: neighbor, unit: dimension, value, scale: 1 / divisor }));
    biasParam = { name: layer ? 'b2' : 'b1', index: unit };
    activation = (layer ? cache.second : cache.first)[node][unit];
    gradient = deltas[layer][node][unit];
    operation = 'message';
    localContext = { layerCount: 2, nodeCount: input.nodes.length, unitCount: 5, neighbors: [...neighbors], degree: neighbors.length, sourceDimensions: dimensions, sharedOccurrences: input.nodes.length };
  }
  const bias = { value: params[biasParam.name].value[biasParam.index], param: biasParam };
  const z = terms.reduce((sum, item) => sum + item.contribution, bias.value);
  return { selection, terms, bias, z, activation, derivative: 1 - activation * activation, gradient, loss: crossEntropy(pass.probs, target), probs: [...pass.probs], operation, localContext };
}

/**
 * Mutable browser teaching engine. Every update is full-batch Adam on real
 * cross-entropy. All displayed activations and holdout losses are computed.
 * Input shapes and auxiliary output shapes are specified in the caller contract.
 */
export function createEngine(kind, seed = 1471) {
  if (!['mlp', 'cnn', 'rnn', 'gnn'].includes(kind)) throw new Error(`Unknown network: ${kind}`);
  const kindSeed = seed + ['mlp', 'cnn', 'rnn', 'gnn'].indexOf(kind) * 1009;
  let params, landscapeCache, metricCache, landscapeCenter;
  let revision = 0;
  const engine = {
    kind,
    samples: buildDataset(kind, kindSeed),
    input: null,
    stepCount: 0,
    history: [],
    learningRate: kind === 'rnn' ? 0.025 : 0.035,
    selectedTarget: 0,
    predict(input = engine.input) {
      return formatPrediction(kind, params, forward(kind, params, input));
    },
    snapshot() {
      // Private copies capture parameters, not a mutable engine or editable input.
      // Prediction formatting copies all arrays before returning them to callers.
      const fixed = Object.fromEntries(Object.entries(params).map(([name, parameter]) => [name, { value: Float64Array.from(parameter.value) }]));
      return Object.freeze({
        kind,
        predict(input) {
          if (input == null) throw new TypeError('Snapshot prediction requires an explicit input');
          return formatPrediction(kind, fixed, forward(kind, fixed, input));
        }
      });
    },
    inspect(selection = {}, input = engine.input, target = engine.selectedTarget) {
      return inspectNeuron(kind, params, forward(kind, params, input), selection, target === 1 ? 1 : 0);
    },
    represent(input = engine.input) {
      const { cache, features, logits } = forward(kind, params, input);
      if (kind === 'mlp') return [Array.from(input), Array.from(cache.a), Array.from(features), [...logits]];
      if (kind === 'cnn') return [Array.from(input), cache.activations.flatMap(map => Array.from(map)), Array.from(features), [...logits]];
      if (kind === 'rnn') return [Array.from(input), Array.from(cache.states[Math.min(5, input.length)]), Array.from(features), [...logits]];
      return [input.nodes.map(node => node.value), cache.first.flatMap(state => Array.from(state)), cache.second.flatMap(state => Array.from(state)), [...logits]];
    },
    setParameter(reference, value) {
      const parameter = params[reference?.name], index = reference?.index;
      if (!parameter || !Number.isInteger(index) || index < 0 || index >= parameter.value.length) throw new RangeError('Unknown parameter coordinate');
      if (!Number.isFinite(value)) throw new TypeError('Parameter value must be finite');
      parameter.value[index] = value;
      parameter.grad[index] = parameter.m[index] = parameter.v[index] = 0;
      metricCache = null;
      landscapeCache = null;
      revision++;
      return value;
    },
    parameterCurve(reference, { size = 33, radius = 2, range: fixedRange, input = engine.input, target = engine.selectedTarget } = {}) {
      const parameter = params[reference?.name], index = reference?.index;
      if (!parameter || !Number.isInteger(index) || index < 0 || index >= parameter.value.length) throw new RangeError('Unknown parameter coordinate');
      size = Number.isFinite(size) ? clamp(Math.round(size), 3, 129) : 33;
      radius = Number.isFinite(radius) && radius > 0 ? radius : 2;
      target = target === 1 ? 1 : 0;
      const value = parameter.value[index];
      const range = Array.isArray(fixedRange) && fixedRange.length === 2 && fixedRange.every(Number.isFinite) && fixedRange[1] > fixedRange[0] ? [...fixedRange] : [value - radius, value + radius];
      const pass = forward(kind, params, input);
      const scratch = Object.fromEntries(Object.entries(params).map(([name, p]) => [name, { value: p.value, grad: zeros(p.value.length) }]));
      backward(kind, scratch, pass, target);
      const gradient = Math.abs(pass.logits[1] - pass.logits[0]) >= 40 || pass.probs[target] <= 1e-12 ? 0 : scratch[reference.name].grad[index];
      const values = [];
      try {
        for (let i = 0; i < size; i++) {
          parameter.value[index] = range[0] + (range[1] - range[0]) * i / (size - 1);
          values.push(crossEntropy(forward(kind, params, input).probs, target));
        }
      } finally {
        parameter.value[index] = value;
      }
      return { values, range, value, point: (value - range[0]) / (range[1] - range[0]), gradient };
    },
    metrics() {
      if (metricCache) return { ...metricCache };
      const totals = { train: { count: 0, loss: 0, correct: 0 }, test: { count: 0, loss: 0, correct: 0 } };
      for (const sample of engine.samples) {
        const probabilities = forward(kind, params, sample.input).probs;
        const total = totals[sample.split === 'test' ? 'test' : 'train'];
        total.count++;
        total.loss += crossEntropy(probabilities, sample.target);
        total.correct += (probabilities[1] >= 0.5 ? 1 : 0) === sample.target ? 1 : 0;
      }
      metricCache = {
        trainLoss: totals.train.loss / Math.max(1, totals.train.count),
        testLoss: totals.test.loss / Math.max(1, totals.test.count),
        trainAccuracy: totals.train.correct / Math.max(1, totals.train.count),
        testAccuracy: totals.test.correct / Math.max(1, totals.test.count)
      };
      return { ...metricCache };
    },
    train(steps = 1) {
      const training = engine.samples.filter(sample => sample.split !== 'test');
      if (!training.length) return engine.metrics();
      for (let update = 0; update < Math.max(0, Math.floor(steps)); update++) {
        for (const parameter of Object.values(params)) parameter.grad.fill(0);
        for (const sample of training) backward(kind, params, forward(kind, params, sample.input), sample.target);
        let normSquared = 0;
        for (const parameter of Object.values(params)) for (const gradient of parameter.grad) normSquared += (gradient / training.length) ** 2;
        const gradientScale = Math.min(1, 5 / Math.max(1e-12, Math.sqrt(normSquared))) / training.length;
        engine.stepCount++;
        const correction1 = 1 - 0.9 ** engine.stepCount;
        const correction2 = 1 - 0.999 ** engine.stepCount;
        const learningRate = clamp(Number(engine.learningRate) || 0.035, 0.0001, 0.25);
        for (const parameter of Object.values(params)) for (let i = 0; i < parameter.value.length; i++) {
          const gradient = parameter.grad[i] * gradientScale;
          parameter.m[i] = 0.9 * parameter.m[i] + 0.1 * gradient;
          parameter.v[i] = 0.999 * parameter.v[i] + 0.001 * gradient * gradient;
          parameter.value[i] -= learningRate * (parameter.m[i] / correction1) / (Math.sqrt(parameter.v[i] / correction2) + 1e-8);
        }
        metricCache = null;
        landscapeCache = null;
        revision++;
        const current = engine.metrics();
        engine.history.push({ step: engine.stepCount, trainLoss: current.trainLoss, testLoss: current.testLoss });
      }
      return engine.metrics();
    },
    reset() {
      params = makeParameters(kind, randomGenerator(kindSeed));
      engine.stepCount = 0;
      engine.history = [];
      metricCache = null;
      landscapeCache = null;
      revision++;
      const width = params.out.value.length / 2;
      landscapeCenter = [params.out.value[0], params.out.value[width + 1]];
      const current = engine.metrics();
      engine.history.push({ step: 0, trainLoss: current.trainLoss, testLoss: current.testLoss });
      return current;
    },
    sample(index) {
      const entry = engine.samples[((Math.floor(index) % engine.samples.length) + engine.samples.length) % engine.samples.length];
      engine.input = clone(entry.input);
      engine.selectedTarget = entry.target;
      return engine.input;
    },
    addSample(input, target) {
      engine.samples.push({ input: clone(input), target: target === 1 ? 1 : 0, split: 'train' });
      metricCache = null;
      landscapeCache = null;
      revision++;
      return engine.samples.length - 1;
    },
    landscape(size = 17) {
      size = clamp(Math.round(size), 3, 65);
      if (landscapeCache?.revision === revision && landscapeCache.size === size) return landscapeCache.result;
      const width = params.out.value.length / 2;
      const current = [params.out.value[0], params.out.value[width + 1]];
      const radius = 4;
      const weightRange = landscapeCenter.map(center => [center - radius, center + radius]);
      const point = current.map((value, i) => (value - weightRange[i][0]) / (2 * radius));
      const passes = engine.samples.filter(sample => sample.split !== 'test').map(sample => ({ target: sample.target, ...forward(kind, params, sample.input) }));
      const values = [];
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const a = weightRange[0][0] + 2 * radius * x / (size - 1) - current[0];
        const b = weightRange[1][0] + 2 * radius * y / (size - 1) - current[1];
        let loss = 0;
        for (const pass of passes) {
          const probabilities = sigmoidSoftmax([pass.logits[0] + a * pass.features[0], pass.logits[1] + b * pass.features[1]]);
          loss += crossEntropy(probabilities, pass.target);
        }
        values.push(loss / Math.max(1, passes.length));
      }
      const result = { values, size, point, weightRange };
      landscapeCache = { revision, size, result };
      return result;
    },
    get weights() {
      return Object.fromEntries(Object.entries(params).map(([name, parameter]) => [name, Array.from(parameter.value)]));
    }
  };
  engine.sample(0);
  engine.reset();
  return engine;
}
