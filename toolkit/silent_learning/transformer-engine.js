/* Tiny causal decoder: learned token embeddings, fixed positions, pre-LN,
 * two exact attention heads, a tanh feed-forward block, and real Adam training. */
const LENGTH = 8, WIDTH = 8, HEADS = 2, HEAD_WIDTH = 4, FF_WIDTH = 16, VOCAB = 4;
const zero = n => new Float64Array(n);
const matrix = (rows, cols) => Array.from({ length: rows }, () => zero(cols));
const arrays = value => value.map(row => Array.from(row));
const clamp = (x, min, max) => Math.max(min, Math.min(max, x));

function randomGenerator(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = Math.imul(state ^ state >>> 15, state | 1);
    value ^= value + Math.imul(value ^ value >>> 7, value | 61);
    return ((value ^ value >>> 14) >>> 0) / 4294967296;
  };
}
function shuffle(values, random) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [result[i], result[j]] = [result[j], result[i]]; }
  return result;
}
function copyInput(input) {
  if (!input || input.length !== LENGTH || !Array.from(input).every(v => Number.isInteger(v) && v >= 0 && v < VOCAB)) throw new TypeError('Expected eight token IDs from zero to three');
  return Array.from(input);
}
function token(value) {
  if (!Number.isInteger(value) || value < 0 || value >= VOCAB) throw new TypeError('Expected a token ID from zero to three');
  return value;
}
function canonicalPattern(triple) {
  return [triple, [triple[1], triple[2], triple[0]], [triple[2], triple[0], triple[1]]].map(a => a.join('')).sort()[0];
}
function buildSamples(seed) {
  const groups = new Map();
  for (let a = 0; a < VOCAB; a++) for (let b = 0; b < VOCAB; b++) for (let c = 0; c < VOCAB; c++) {
    const triple = [a, b, c], key = canonicalPattern(triple);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(triple);
  }
  const random = randomGenerator(seed + 997);
  const triples = shuffle([...groups.keys()].filter(key => groups.get(key).length === 3), random);
  const constants = shuffle([...groups.keys()].filter(key => groups.get(key).length === 1), random);
  const heldOut = new Set([...triples.slice(0, 5), constants[0]]);
  const samples = [];
  for (const [pattern, group] of groups) for (const triple of group) {
    const sequence = Array.from({ length: LENGTH + 1 }, (_, i) => triple[i % 3]);
    samples.push({ input: sequence.slice(0, LENGTH), targetNext: sequence[LENGTH], targets: sequence.slice(1), split: heldOut.has(pattern) ? 'test' : 'train', pattern });
  }
  return [...shuffle(samples.filter(s => s.split === 'train'), random), ...shuffle(samples.filter(s => s.split === 'test'), random)];
}

const POSITIONS = Array.from({ length: LENGTH }, (_, position) => Float64Array.from({ length: WIDTH }, (_, i) => {
  const angle = position / 10000 ** (2 * Math.floor(i / 2) / WIDTH);
  return i % 2 ? Math.cos(angle) : Math.sin(angle);
}));

function makeParameters(random) {
  const params = {};
  const add = (name, count, scale = 0, initial = 0) => {
    params[name] = { value: Float64Array.from({ length: count }, () => scale ? (random() * 2 - 1) * scale : initial), grad: zero(count), m: zero(count), v: zero(count) };
  };
  const layer = (name, incoming, outgoing) => { add(`${name}W`, incoming * outgoing, Math.sqrt(6 / (incoming + outgoing))); add(`${name}B`, outgoing); };
  add('embedding', VOCAB * WIDTH, 0.65);
  add('ln1Gamma', WIDTH, 0, 1); add('ln1Beta', WIDTH);
  layer('q', WIDTH, WIDTH); layer('k', WIDTH, WIDTH); layer('v', WIDTH, WIDTH); layer('o', WIDTH, WIDTH);
  add('ln2Gamma', WIDTH, 0, 1); add('ln2Beta', WIDTH);
  layer('ff1', WIDTH, FF_WIDTH); layer('ff2', FF_WIDTH, WIDTH); layer('out', WIDTH, VOCAB);
  return params;
}

function linear(params, name, input, tanh = false) {
  const weights = params[`${name}W`].value, biases = params[`${name}B`].value;
  const logits = matrix(input.length, biases.length), output = matrix(input.length, biases.length);
  for (let t = 0; t < input.length; t++) for (let j = 0; j < biases.length; j++) {
    let sum = biases[j];
    for (let i = 0; i < input[t].length; i++) sum += input[t][i] * weights[j * input[t].length + i];
    logits[t][j] = sum; output[t][j] = tanh ? Math.tanh(sum) : sum;
  }
  return { name, input, logits, output, tanh };
}
function backLinear(params, pass, upstream) {
  const weights = params[`${pass.name}W`], biases = params[`${pass.name}B`], downstream = matrix(pass.input.length, pass.input[0].length);
  for (let t = 0; t < pass.input.length; t++) for (let j = 0; j < pass.output[t].length; j++) {
    const delta = upstream[t][j] * (pass.tanh ? 1 - pass.output[t][j] ** 2 : 1);
    biases.grad[j] += delta;
    for (let i = 0; i < pass.input[t].length; i++) {
      weights.grad[j * pass.input[t].length + i] += delta * pass.input[t][i];
      downstream[t][i] += delta * weights.value[j * pass.input[t].length + i];
    }
  }
  return downstream;
}
function layerNorm(params, name, input) {
  const gamma = params[`${name}Gamma`].value, beta = params[`${name}Beta`].value;
  const normalized = matrix(input.length, WIDTH), output = matrix(input.length, WIDTH), inv = zero(input.length);
  for (let t = 0; t < input.length; t++) {
    const mean = input[t].reduce((a, b) => a + b, 0) / WIDTH;
    const variance = input[t].reduce((a, b) => a + (b - mean) ** 2, 0) / WIDTH;
    inv[t] = 1 / Math.sqrt(variance + 1e-5);
    for (let i = 0; i < WIDTH; i++) { normalized[t][i] = (input[t][i] - mean) * inv[t]; output[t][i] = normalized[t][i] * gamma[i] + beta[i]; }
  }
  return { name, input, normalized, output, inv };
}
function backLayerNorm(params, pass, upstream) {
  const gamma = params[`${pass.name}Gamma`], beta = params[`${pass.name}Beta`], downstream = matrix(pass.input.length, WIDTH);
  for (let t = 0; t < pass.input.length; t++) {
    let sum = 0, projected = 0;
    for (let i = 0; i < WIDTH; i++) {
      const g = upstream[t][i] * gamma.value[i];
      sum += g; projected += g * pass.normalized[t][i];
      gamma.grad[i] += upstream[t][i] * pass.normalized[t][i]; beta.grad[i] += upstream[t][i];
    }
    for (let i = 0; i < WIDTH; i++) downstream[t][i] = pass.inv[t] * (upstream[t][i] * gamma.value[i] - sum / WIDTH - pass.normalized[t][i] * projected / WIDTH);
  }
  return downstream;
}

function forward(params, input, targetNext) {
  const targets = [...input.slice(1), targetNext];
  const tokenEmbeddings = input.map(id => Float64Array.from({ length: WIDTH }, (_, i) => params.embedding.value[id * WIDTH + i]));
  const embeddings = tokenEmbeddings.map((row, t) => Float64Array.from(row, (v, i) => v + POSITIONS[t][i]));
  const ln1 = layerNorm(params, 'ln1', embeddings);
  const q = linear(params, 'q', ln1.output), k = linear(params, 'k', ln1.output), v = linear(params, 'v', ln1.output);
  const attention = Array.from({ length: HEADS }, () => matrix(LENGTH, LENGTH));
  const attentionScores = Array.from({ length: HEADS }, () => matrix(LENGTH, LENGTH));
  const attnConcat = matrix(LENGTH, WIDTH);
  for (let head = 0; head < HEADS; head++) for (let t = 0; t < LENGTH; t++) {
    let maximum = -Infinity;
    for (let source = 0; source <= t; source++) {
      let score = 0;
      for (let d = 0; d < HEAD_WIDTH; d++) score += q.output[t][head * HEAD_WIDTH + d] * k.output[source][head * HEAD_WIDTH + d];
      score /= Math.sqrt(HEAD_WIDTH); attentionScores[head][t][source] = score; maximum = Math.max(maximum, score);
    }
    let total = 0;
    for (let source = 0; source <= t; source++) { const a = Math.exp(attentionScores[head][t][source] - maximum); attention[head][t][source] = a; total += a; }
    for (let source = 0; source <= t; source++) {
      const a = attention[head][t][source] /= total;
      for (let d = 0; d < HEAD_WIDTH; d++) attnConcat[t][head * HEAD_WIDTH + d] += a * v.output[source][head * HEAD_WIDTH + d];
    }
  }
  const projectedAttention = linear(params, 'o', attnConcat);
  const residual1 = embeddings.map((row, t) => Float64Array.from(row, (value, i) => value + projectedAttention.output[t][i]));
  const ln2 = layerNorm(params, 'ln2', residual1);
  const ff1 = linear(params, 'ff1', ln2.output, true), ff2 = linear(params, 'ff2', ff1.output);
  const residual2 = residual1.map((row, t) => Float64Array.from(row, (value, i) => value + ff2.output[t][i]));
  const readout = linear(params, 'out', residual2), probs = matrix(LENGTH, VOCAB), losses = zero(LENGTH);
  for (let t = 0; t < LENGTH; t++) {
    const maximum = Math.max(...readout.output[t]);
    let total = 0;
    for (let i = 0; i < VOCAB; i++) { const p = Math.exp(readout.output[t][i] - maximum); probs[t][i] = p; total += p; }
    for (let i = 0; i < VOCAB; i++) probs[t][i] /= total;
    losses[t] = maximum + Math.log(total) - readout.output[t][targets[t]];
  }
  const loss = losses.reduce((a, b) => a + b, 0) / LENGTH;
  return { input, targets, tokenEmbeddings, embeddings, ln1, q, k, v, attention, attentionScores, attnConcat, projectedAttention, residual1, ln2, ff1, ff2, residual2, readout, probs, losses, loss };
}

function backward(params, pass) {
  const delta = pass.probs.map((row, t) => Float64Array.from(row, (p, i) => (p - (i === pass.targets[t] ? 1 : 0)) / LENGTH));
  const dResidual2 = backLinear(params, pass.readout, delta);
  const dFFHidden = backLinear(params, pass.ff2, dResidual2);
  const dLN2 = backLinear(params, pass.ff1, dFFHidden);
  const dResidual1 = backLayerNorm(params, pass.ln2, dLN2);
  for (let t = 0; t < LENGTH; t++) for (let i = 0; i < WIDTH; i++) dResidual1[t][i] += dResidual2[t][i];
  const dConcat = backLinear(params, pass.projectedAttention, dResidual1);
  const dq = matrix(LENGTH, WIDTH), dk = matrix(LENGTH, WIDTH), dv = matrix(LENGTH, WIDTH);
  for (let head = 0; head < HEADS; head++) for (let t = 0; t < LENGTH; t++) {
    const dAttention = zero(t + 1);
    let dot = 0;
    for (let source = 0; source <= t; source++) {
      for (let d = 0; d < HEAD_WIDTH; d++) {
        const i = head * HEAD_WIDTH + d;
        dAttention[source] += dConcat[t][i] * pass.v.output[source][i];
        dv[source][i] += pass.attention[head][t][source] * dConcat[t][i];
      }
      dot += pass.attention[head][t][source] * dAttention[source];
    }
    for (let source = 0; source <= t; source++) {
      const ds = pass.attention[head][t][source] * (dAttention[source] - dot) / Math.sqrt(HEAD_WIDTH);
      for (let d = 0; d < HEAD_WIDTH; d++) {
        const i = head * HEAD_WIDTH + d;
        dq[t][i] += ds * pass.k.output[source][i]; dk[source][i] += ds * pass.q.output[t][i];
      }
    }
  }
  const dLN1q = backLinear(params, pass.q, dq), dLN1k = backLinear(params, pass.k, dk), dLN1v = backLinear(params, pass.v, dv);
  const dLN1 = dLN1q.map((row, t) => Float64Array.from(row, (v, i) => v + dLN1k[t][i] + dLN1v[t][i]));
  const dEmbeddings = backLayerNorm(params, pass.ln1, dLN1);
  for (let t = 0; t < LENGTH; t++) for (let i = 0; i < WIDTH; i++) params.embedding.grad[pass.input[t] * WIDTH + i] += dEmbeddings[t][i] + dResidual1[t][i];
  return { dFFHidden, ffDeltas: dFFHidden.map((row, t) => Float64Array.from(row, (v, i) => v * (1 - pass.ff1.output[t][i] ** 2))) };
}

function formatPrediction(pass) {
  const nextProbs = Array.from(pass.probs[LENGTH - 1]);
  const result = {
    input: [...pass.input], tokens: [...pass.input], targets: [...pass.targets], probs: arrays(pass.probs), nextProbs,
    prediction: nextProbs.indexOf(Math.max(...nextProbs)), logits: arrays(pass.readout.output), losses: Array.from(pass.losses), loss: pass.loss,
    tokenEmbeddings: arrays(pass.tokenEmbeddings), positions: arrays(POSITIONS), embeddings: arrays(pass.embeddings),
    ln1: arrays(pass.ln1.output), Q: arrays(pass.q.output), K: arrays(pass.k.output), V: arrays(pass.v.output),
    attention: pass.attention.map(arrays), attentionScores: pass.attentionScores.map(head => head.map((row, t) => Array.from(row, (value, source) => source > t ? null : value))),
    attnConcat: arrays(pass.attnConcat), attentionOutput: arrays(pass.projectedAttention.output), residual1: arrays(pass.residual1),
    ln2: arrays(pass.ln2.output), ffHidden: arrays(pass.ff1.output), ffPreactivation: arrays(pass.ff1.logits), ffOutput: arrays(pass.ff2.output), residual2: arrays(pass.residual2)
  };
  result.embedding = result.embeddings; result.output = result.residual2; result.nextToken = result.prediction;
  return result;
}
const scratchParameters = params => Object.fromEntries(Object.entries(params).map(([name, p]) => [name, { value: p.value, grad: zero(p.value.length) }]));

export function createTransformerEngine(seed = 73) {
  let params, trainingRandom, metricCache;
  const checkReference = reference => {
    const p = params[reference?.name], index = reference?.index;
    if (!p || !Number.isInteger(index) || index < 0 || index >= p.value.length) throw new RangeError('Unknown parameter coordinate');
    return p;
  };
  const engine = {
    kind: 'transformer', input: null, targetNext: 0, samples: buildSamples(seed), stepCount: 0,
    learningRate: 0.006, batchSize: 12, history: [],
    architecture: Object.freeze({ contextLength: LENGTH, vocabularySize: VOCAB, modelWidth: WIDTH, heads: HEADS, headWidth: HEAD_WIDTH, feedForwardWidth: FF_WIDTH, blocks: 1 }),
    predict(input = engine.input, options = {}) {
      if (Number.isInteger(options)) options = { targetNext: options };
      return formatPrediction(forward(params, copyInput(input), token(options.targetNext ?? engine.targetNext)));
    },
    snapshot() {
      const fixed = Object.fromEntries(Object.entries(params).map(([name, p]) => [name, { value: Float64Array.from(p.value) }]));
      const input = copyInput(engine.input), targetNext = engine.targetNext;
      return Object.freeze({ kind: 'transformer', predict(value = input, options = {}) {
        if (Number.isInteger(options)) options = { targetNext: options };
        return formatPrediction(forward(fixed, copyInput(value), token(options.targetNext ?? targetNext)));
      } });
    },
    lossAndGradients({ input = engine.input, targetNext = engine.targetNext } = {}) {
      const scratch = scratchParameters(params), pass = forward(scratch, copyInput(input), token(targetNext));
      backward(scratch, pass);
      return { loss: pass.loss, losses: Array.from(pass.losses), targets: [...pass.targets], gradients: Object.fromEntries(Object.entries(scratch).map(([name, p]) => [name, Array.from(p.grad)])) };
    },
    inspect(request = {}, { input = engine.input, targetNext = engine.targetNext } = {}) {
      const scratch = scratchParameters(params), pass = forward(scratch, copyInput(input), token(targetNext));
      const position = clamp(Number.isFinite(request.position) ? Math.round(request.position) : LENGTH - 1, 0, LENGTH - 1);
      const unit = clamp(Number.isFinite(request.unit) ? Math.round(request.unit) : 0, 0, FF_WIDTH - 1);
      const gradient = backward(scratch, pass).ffDeltas[position][unit];
      const terms = Array.from(pass.ln2.output[position], (value, index) => {
        const weight = params.ff1W.value[unit * WIDTH + index];
        return { input: value, weight, contribution: value * weight, param: { name: 'ff1W', index: unit * WIDTH + index }, source: { kind: 'state', position, unit: index, value } };
      });
      const activation = pass.ff1.output[position][unit];
      return { selection: { unit, position }, terms, bias: { value: params.ff1B.value[unit], param: { name: 'ff1B', index: unit } }, z: pass.ff1.logits[position][unit], activation, derivative: 1 - activation * activation, gradient, loss: pass.loss, operation: 'dense', localContext: { unitCount: FF_WIDTH, positionCount: LENGTH, sourceCount: WIDTH, sharedOccurrences: LENGTH } };
    },
    getParameter(reference) { return checkReference(reference).value[reference.index]; },
    setParameter(reference, value) {
      if (!Number.isFinite(value)) throw new TypeError('Parameter value must be finite');
      const p = checkReference(reference);
      p.value[reference.index] = value; p.grad[reference.index] = p.m[reference.index] = p.v[reference.index] = 0;
      metricCache = null; return value;
    },
    parameterCurve(reference, { input = engine.input, targetNext = engine.targetNext, size = 25, range: fixedRange, radius = 2 } = {}) {
      const parameter = checkReference(reference), value = parameter.value[reference.index];
      input = copyInput(input); targetNext = token(targetNext); size = Number.isFinite(size) ? clamp(Math.round(size), 3, 129) : 25;
      radius = Number.isFinite(radius) && radius > 0 ? radius : 2;
      const range = fixedRange?.length === 2 && fixedRange.every(Number.isFinite) && fixedRange[1] > fixedRange[0] ? [...fixedRange] : [value - radius, value + radius];
      const evaluation = engine.lossAndGradients({ input, targetNext }), values = [];
      try {
        for (let i = 0; i < size; i++) { parameter.value[reference.index] = range[0] + (range[1] - range[0]) * i / (size - 1); values.push(forward(params, input, targetNext).loss); }
      } finally { parameter.value[reference.index] = value; }
      return { available: true, values, range, value, point: (value - range[0]) / (range[1] - range[0]), gradient: evaluation.gradients[reference.name][reference.index], loss: evaluation.loss };
    },
    metrics() {
      if (metricCache) return { ...metricCache };
      const totals = { train: { count: 0, loss: 0, correct: 0, contextCorrect: 0, lastCorrect: 0, contextLoss: 0, lastLoss: 0 }, test: { count: 0, loss: 0, correct: 0, contextCorrect: 0, lastCorrect: 0, contextLoss: 0, lastLoss: 0 } };
      for (const sample of engine.samples) {
        const pass = forward(params, sample.input, sample.targetNext), total = totals[sample.split === 'test' ? 'test' : 'train'];
        total.count++; total.loss += pass.loss; total.lastLoss += pass.losses[LENGTH - 1];
        for (let t = 0; t < LENGTH; t++) {
          const predicted = pass.probs[t].indexOf(Math.max(...pass.probs[t])), correct = predicted === pass.targets[t] ? 1 : 0;
          total.correct += correct;
          if (t >= 2) { total.contextCorrect += correct; total.contextLoss += pass.losses[t]; }
          if (t === LENGTH - 1) total.lastCorrect += correct;
        }
      }
      const a = totals.train, b = totals.test, an = Math.max(1, a.count), bn = Math.max(1, b.count);
      metricCache = { trainLoss: a.loss / an, testLoss: b.loss / bn, trainAccuracy: a.correct / (an * LENGTH), testAccuracy: b.correct / (bn * LENGTH), lastAccuracy: a.lastCorrect / an, testLastAccuracy: b.lastCorrect / bn, contextAccuracy: a.contextCorrect / (an * 6), testContextAccuracy: b.contextCorrect / (bn * 6), contextLoss: a.contextLoss / (an * 6), testContextLoss: b.contextLoss / (bn * 6), lastLoss: a.lastLoss / an, testLastLoss: b.lastLoss / bn };
      return { ...metricCache };
    },
    train(steps = 1) {
      const samples = engine.samples.filter(s => s.split !== 'test');
      if (!samples.length) return engine.metrics();
      const count = Number.isFinite(steps) ? Math.max(0, Math.floor(steps)) : 0;
      const batchSize = clamp(Math.round(Number(engine.batchSize) || 12), 1, 128);
      for (let step = 0; step < count; step++) {
        for (const p of Object.values(params)) p.grad.fill(0);
        for (let b = 0; b < batchSize; b++) { const sample = samples[Math.floor(trainingRandom() * samples.length)]; backward(params, forward(params, sample.input, sample.targetNext)); }
        let squared = 0;
        for (const p of Object.values(params)) for (const g of p.grad) squared += (g / batchSize) ** 2;
        const scale = Math.min(1, 5 / Math.max(1e-12, Math.sqrt(squared))) / batchSize;
        const rate = clamp(Number(engine.learningRate) || 0.006, 0.00001, 0.05);
        engine.stepCount++;
        const correction1 = 1 - 0.9 ** engine.stepCount, correction2 = 1 - 0.999 ** engine.stepCount;
        for (const p of Object.values(params)) for (let i = 0; i < p.value.length; i++) {
          const g = p.grad[i] * scale;
          p.m[i] = 0.9 * p.m[i] + 0.1 * g; p.v[i] = 0.999 * p.v[i] + 0.001 * g * g;
          p.value[i] -= rate * p.m[i] / correction1 / (Math.sqrt(p.v[i] / correction2) + 1e-8);
        }
        metricCache = null;
        if (engine.stepCount % 10 === 0 || step === count - 1) engine.history.push({ step: engine.stepCount, ...engine.metrics() });
      }
      return engine.metrics();
    },
    reset() {
      params = makeParameters(randomGenerator(seed + 7103)); trainingRandom = randomGenerator(seed + 9161);
      engine.stepCount = 0; engine.history = []; metricCache = null;
      const current = engine.metrics(); engine.history.push({ step: 0, ...current }); return current;
    },
    sample(index) {
      const i = ((Math.floor(index) % engine.samples.length) + engine.samples.length) % engine.samples.length, entry = engine.samples[i];
      engine.input = copyInput(entry.input); engine.targetNext = entry.targetNext; return engine.input;
    },
    addSample(input = engine.input, targetNext = engine.targetNext) {
      input = copyInput(input); targetNext = token(targetNext);
      engine.samples.push({ input, targetNext, targets: [...input.slice(1), targetNext], split: 'train', pattern: null }); metricCache = null;
      return engine.samples.length - 1;
    },
    get weights() { return Object.fromEntries(Object.entries(params).map(([name, p]) => [name, Array.from(p.value)])); }
  };
  engine.sample(0); engine.reset(); return engine;
}
