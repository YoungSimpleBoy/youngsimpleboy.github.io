/* Actual, small VAE and GAN models. Rendering never draws from the training RNG. */
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const zero = size => new Float64Array(size);
const sigmoid = x => x >= 0 ? 1 / (1 + Math.exp(-x)) : Math.exp(x) / (1 + Math.exp(x));
const binaryLoss = (logit, target) => Math.max(logit, 0) - logit * target + Math.log1p(Math.exp(-Math.abs(logit)));

function randomGenerator(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = Math.imul(state ^ state >>> 15, state | 1);
    value ^= value + Math.imul(value ^ value >>> 7, value | 61);
    return ((value ^ value >>> 14) >>> 0) / 4294967296;
  };
}
const normal = random => Math.sqrt(-2 * Math.log(Math.max(1e-12, random()))) * Math.cos(2 * Math.PI * random());
const normalPair = random => [normal(random), normal(random)];
const copyInput = input => {
  if (!input || input.length !== 64 || !Array.from(input).every(Number.isFinite)) throw new TypeError('Expected 64 finite grayscale pixels');
  return Array.from(input, value => clamp(value, 0, 1));
};
const pair = (input, fallback = [0, 0]) => input?.length === 2 && Array.from(input).every(Number.isFinite) ? Array.from(input) : [...fallback];
function fixedPerturbation(perturb) {
  if (perturb == null) return null;
  if (!Array.isArray(perturb) || perturb.length !== 2 || !perturb.every(row => row?.length === 64 && Array.from(row).every(Number.isFinite))) throw new TypeError('Expected fixed real and generated noise vectors of 64 finite values');
  return perturb.map(row => Array.from(row));
}

function buildSamples(seed) {
  const random = randomGenerator(seed + 997);
  return Array.from({ length: 80 }, (_, index) => {
    const vertical = index % 2;
    const position = 1 + Math.floor(random() * 6);
    const start = Math.floor(random() * 3);
    const length = 4 + Math.floor(random() * 3);
    const thickness = random() < 0.32 ? 2 : 1;
    const input = Array.from({ length: 64 }, () => random() * 0.025);
    for (let along = start; along < Math.min(8, start + length); along++) {
      for (let across = position; across < Math.min(8, position + thickness); across++) {
        input[vertical ? along * 8 + across : across * 8 + along] = 0.88 + random() * 0.12;
      }
    }
    return { input, split: index < 64 ? 'train' : 'test' };
  });
}

function makeParameters(kind, random) {
  const params = {};
  const add = (name, count, scale = 0) => {
    params[name] = { value: Float64Array.from({ length: count }, () => (random() * 2 - 1) * scale), grad: zero(count), m: zero(count), v: zero(count), updates: 0 };
  };
  const layer = (name, incoming, outgoing, factor = 1) => {
    add(`${name}W`, incoming * outgoing, factor * Math.sqrt(6 / (incoming + outgoing)));
    add(`${name}B`, outgoing);
  };
  if (kind === 'vae') {
    layer('e', 64, 32); layer('mu', 32, 2); layer('lv', 32, 2, 0.15);
    layer('d', 2, 32); layer('dOut', 32, 64);
    // Sparse-image prior at initialization, not a learned or pre-rendered output.
    params.dOutB.value.fill(-2);
  } else {
    layer('g', 2, 64); layer('gOut', 64, 64);
    layer('q', 64, 32); layer('qOut', 32, 1);
  }
  return params;
}

function linear(params, name, input, activation = 'linear') {
  const weights = params[`${name}W`].value, bias = params[`${name}B`].value;
  const logits = zero(bias.length), output = zero(bias.length);
  for (let j = 0; j < bias.length; j++) {
    let value = bias[j];
    for (let i = 0; i < input.length; i++) value += weights[j * input.length + i] * input[i];
    logits[j] = value;
    output[j] = activation === 'tanh' ? Math.tanh(value) : activation === 'sigmoid' ? sigmoid(value) : value;
  }
  return { input, logits, output, name, activation };
}

function backwardLinear(params, pass, upstream, { accumulate = true, logits = false } = {}) {
  const weight = params[`${pass.name}W`], bias = params[`${pass.name}B`], downstream = zero(pass.input.length);
  for (let j = 0; j < pass.output.length; j++) {
    const out = pass.output[j];
    const delta = upstream[j] * (logits ? 1 : pass.activation === 'tanh' ? 1 - out * out : pass.activation === 'sigmoid' ? out * (1 - out) : 1);
    if (accumulate) bias.grad[j] += delta;
    for (let i = 0; i < pass.input.length; i++) {
      if (accumulate) weight.grad[j * pass.input.length + i] += delta * pass.input[i];
      downstream[i] += weight.value[j * pass.input.length + i] * delta;
    }
  }
  return downstream;
}

function encoder(params, input) {
  const hidden = linear(params, 'e', input, 'tanh');
  const mu = linear(params, 'mu', hidden.output), logvar = linear(params, 'lv', hidden.output);
  // Bounding log variance prevents overflow; its derivative is zero outside the bounds.
  const lv = Float64Array.from(logvar.output, value => clamp(value, -8, 8));
  const sigma = Float64Array.from(lv, value => Math.exp(value / 2));
  return { hidden, mu, logvar, lv, sigma };
}

function decoder(params, z) {
  const hidden = linear(params, 'd', z, 'tanh');
  return { hidden, pixels: linear(params, 'dOut', hidden.output, 'sigmoid') };
}

function generator(params, z) {
  const hidden = linear(params, 'g', z, 'tanh');
  return { hidden, pixels: linear(params, 'gOut', hidden.output, 'sigmoid') };
}

function discriminator(params, input) {
  const hidden = linear(params, 'q', input, 'tanh');
  return { hidden, score: linear(params, 'qOut', hidden.output, 'sigmoid') };
}

function vaePass(params, input, epsilon = [0, 0], latent = null) {
  const enc = encoder(params, input);
  const z = latent ? pair(latent) : Array.from(enc.mu.output, (mu, i) => mu + enc.sigma[i] * epsilon[i]);
  const dec = decoder(params, z);
  const reconstruction = dec.pixels.logits.reduce((sum, logit, i) => sum + binaryLoss(logit, input[i]), 0);
  const kl = enc.mu.output.reduce((sum, mu, i) => sum + 0.5 * (mu * mu + Math.exp(enc.lv[i]) - enc.lv[i] - 1), 0);
  return { input, epsilon, enc, dec, z, reconstruction, kl, loss: reconstruction + kl };
}

function backwardVAE(params, pass) {
  const pixelDelta = Float64Array.from(pass.dec.pixels.output, (value, i) => value - pass.input[i]);
  const decUpstream = backwardLinear(params, pass.dec.pixels, pixelDelta, { logits: true });
  const dz = backwardLinear(params, pass.dec.hidden, decUpstream);
  const dmu = Float64Array.from(dz, (value, i) => value + pass.enc.mu.output[i]);
  const dlv = Float64Array.from(dz, (value, i) => {
    const raw = pass.enc.logvar.output[i];
    return raw < -8 || raw > 8 ? 0 : 0.5 * value * pass.enc.sigma[i] * pass.epsilon[i] + 0.5 * (Math.exp(pass.enc.lv[i]) - 1);
  });
  const muUpstream = backwardLinear(params, pass.enc.mu, dmu);
  const lvUpstream = backwardLinear(params, pass.enc.logvar, dlv);
  const encUpstream = Float64Array.from(muUpstream, (value, i) => value + lvUpstream[i]);
  backwardLinear(params, pass.enc.hidden, encUpstream);
  return { encoder: encUpstream, decoder: decUpstream };
}

function ganPass(params, input, z, perturb = null) {
  const generated = generator(params, z);
  // Equal-scale independent instance noise regularizes D during training.
  // No clipping: the additive perturbation has identity derivative to G.
  const realInput = perturb ? input.map((value, i) => value + perturb[0][i]) : input;
  const fakeInput = perturb ? generated.pixels.output.map((value, i) => value + perturb[1][i]) : generated.pixels.output;
  const real = discriminator(params, realInput), fake = discriminator(params, fakeInput);
  const dLoss = (binaryLoss(real.score.logits[0], 1) + binaryLoss(fake.score.logits[0], 0)) / 2;
  const gLoss = binaryLoss(fake.score.logits[0], 1);
  return { input, z, generated, real, fake, dLoss, gLoss };
}

function backwardGAN(params, pass, network) {
  if (network === 'discriminator') {
    const realUpstream = backwardLinear(params, pass.real.score, [(pass.real.score.output[0] - 1) / 2], { logits: true });
    const fakeUpstream = backwardLinear(params, pass.fake.score, [pass.fake.score.output[0] / 2], { logits: true });
    backwardLinear(params, pass.real.hidden, realUpstream);
    backwardLinear(params, pass.fake.hidden, fakeUpstream);
    return { real: realUpstream, fake: fakeUpstream };
  }
  // Frozen discriminator still propagates derivatives to the generator pixels.
  const scoreUpstream = backwardLinear(params, pass.fake.score, [pass.fake.score.output[0] - 1], { logits: true, accumulate: false });
  const pixelsUpstream = backwardLinear(params, pass.fake.hidden, scoreUpstream, { accumulate: false });
  const hiddenUpstream = backwardLinear(params, pass.generated.pixels, pixelsUpstream);
  backwardLinear(params, pass.generated.hidden, hiddenUpstream);
  return { generator: hiddenUpstream, fake: scoreUpstream };
}

function prediction(kind, params, input, options = {}) {
  if (kind === 'vae') {
    const prior = options.mode === 'prior';
    const pass = vaePass(params, input, pair(options.epsilon), prior ? pair(options.latent) : null);
    return {
      output: Array.from(pass.dec.pixels.output), mu: Array.from(pass.enc.mu.output), sigma: Array.from(pass.enc.sigma), logvar: Array.from(pass.enc.lv), z: [...pass.z],
      encoderHidden: Array.from(pass.enc.hidden.output), decoderHidden: Array.from(pass.dec.hidden.output),
      reconstruction: prior ? null : pass.reconstruction, kl: pass.kl, total: prior ? null : pass.loss, mode: prior ? 'prior' : 'reconstruct'
    };
  }
  const pass = ganPass(params, input, pair(options.latent), fixedPerturbation(options.perturb));
  return {
    output: Array.from(pass.generated.pixels.output), z: [...pass.z], generatorHidden: Array.from(pass.generated.hidden.output),
    discriminatorHidden: Array.from(pass.fake.hidden.output), realDiscriminatorHidden: Array.from(pass.real.hidden.output),
    realDiscriminatorInput: Array.from(pass.real.hidden.input), fakeDiscriminatorInput: Array.from(pass.fake.hidden.input),
    realScore: pass.real.score.output[0], fakeScore: pass.fake.score.output[0], dLoss: pass.dLoss, gLoss: pass.gLoss
  };
}

const scratchParameters = params => Object.fromEntries(Object.entries(params).map(([name, p]) => [name, { value: p.value, grad: zero(p.value.length) }]));
const parameterNames = (kind, network) => kind === 'vae' ? null : network === 'discriminator' ? ['qW', 'qB', 'qOutW', 'qOutB'] : ['gW', 'gB', 'gOutW', 'gOutB'];

/** Standard VAE ELBO and alternating non-saturating GAN, with deterministic read APIs. */
export function createGenerativeEngine(kind, seed = 73) {
  if (kind !== 'vae' && kind !== 'gan') throw new RangeError('Expected vae or gan');
  let params, trainingRandom, metricCache = null;
  const fixedRandom = randomGenerator(60493);
  const fixedLatents = Array.from({ length: 16 }, () => normalPair(fixedRandom));
  const metricEpsilon = Array.from({ length: 4 }, () => normalPair(fixedRandom));
  const checkReference = reference => {
    const p = params[reference?.name], index = reference?.index;
    if (!p || !Number.isInteger(index) || index < 0 || index >= p.value.length) throw new RangeError('Unknown parameter coordinate');
    return p;
  };
  const invalidate = () => { metricCache = null; };
  const engine = {
    kind,
    input: null,
    samples: buildSamples(seed),
    stepCount: 0,
    learningRate: kind === 'vae' ? 0.01 : 0.001,
    batchSize: 16,
    trainingNoise: kind === 'gan' ? 0.1 : 0,
    phase: kind === 'vae' ? 'encoder-decoder' : null,
    nextPhase: kind === 'vae' ? 'encoder-decoder' : 'discriminator',
    history: [],
    fixedLatents: fixedLatents.map(z => [...z]),
    predict(input = engine.input, options = {}) {
      return prediction(kind, params, copyInput(input), options);
    },
    generate(latent = [0, 0]) {
      const pass = kind === 'vae' ? decoder(params, pair(latent)) : generator(params, pair(latent));
      return Array.from(pass.pixels.output);
    },
    encode(input = engine.input) {
      if (kind !== 'vae') return null;
      const pass = encoder(params, copyInput(input));
      return { mu: Array.from(pass.mu.output), sigma: Array.from(pass.sigma), logvar: Array.from(pass.lv), hidden: Array.from(pass.hidden.output) };
    },
    snapshot() {
      const fixed = Object.fromEntries(Object.entries(params).map(([name, p]) => [name, { value: Float64Array.from(p.value) }]));
      const fixedInput = copyInput(engine.input);
      return Object.freeze({
        kind,
        predict(input = fixedInput, options = {}) { return prediction(kind, fixed, copyInput(input), options); },
        generate(latent = [0, 0]) { return Array.from((kind === 'vae' ? decoder(fixed, pair(latent)) : generator(fixed, pair(latent))).pixels.output); },
        encode(input = fixedInput) {
          if (kind !== 'vae') return null;
          const pass = encoder(fixed, copyInput(input));
          return { mu: Array.from(pass.mu.output), sigma: Array.from(pass.sigma), logvar: Array.from(pass.lv), hidden: Array.from(pass.hidden.output) };
        }
      });
    },
    lossAndGradients(options = {}) {
      const input = copyInput(options.input ?? engine.input), scratch = scratchParameters(params);
      if (kind === 'vae') {
        if (options.mode === 'prior') return { available: false, loss: null, gradients: {} };
        const pass = vaePass(scratch, input, pair(options.epsilon));
        backwardVAE(scratch, pass);
        return { available: true, loss: pass.loss, reconstruction: pass.reconstruction, kl: pass.kl, gradients: Object.fromEntries(Object.entries(scratch).map(([name, p]) => [name, Array.from(p.grad)])) };
      }
      const network = options.network === 'discriminator' ? 'discriminator' : 'generator';
      const pass = ganPass(scratch, input, pair(options.latent), fixedPerturbation(options.perturb));
      backwardGAN(scratch, pass, network);
      return { available: true, loss: network === 'discriminator' ? pass.dLoss : pass.gLoss, gradients: Object.fromEntries(Object.entries(scratch).map(([name, p]) => [name, Array.from(p.grad)])) };
    },
    inspect(selection = {}, options = {}) {
      const input = copyInput(options.input ?? engine.input), scratch = scratchParameters(params);
      const network = kind === 'vae' ? selection.network === 'encoder' ? 'encoder' : 'decoder' : selection.network === 'discriminator' ? 'discriminator' : 'generator';
      let pass, hidden, upstream, loss;
      if (kind === 'vae') {
        pass = vaePass(scratch, input, pair(options.epsilon), options.mode === 'prior' ? pair(options.latent) : null);
        hidden = network === 'encoder' ? pass.enc.hidden : pass.dec.hidden;
        if (options.mode !== 'prior') { upstream = backwardVAE(scratch, pass)[network]; loss = pass.loss; }
      } else {
        pass = ganPass(scratch, input, pair(options.latent), fixedPerturbation(options.perturb));
        const real = options.discriminatorInput === 'real';
        hidden = network === 'generator' ? pass.generated.hidden : real ? pass.real.hidden : pass.fake.hidden;
        const deltas = backwardGAN(scratch, pass, network);
        upstream = network === 'generator' ? deltas.generator : real ? deltas.real : deltas.fake;
        loss = network === 'generator' ? pass.gLoss : pass.dLoss;
      }
      const unit = clamp(Number.isFinite(selection.unit) ? Math.round(selection.unit) : 0, 0, hidden.output.length - 1);
      const name = hidden.name, width = hidden.input.length;
      const terms = Array.from(hidden.input, (value, i) => {
        const weight = params[`${name}W`].value[unit * width + i];
        return { input: value, weight, contribution: value * weight, param: { name: `${name}W`, index: unit * width + i }, source: { kind: width === 64 ? 'pixel' : 'latent', index: i, value } };
      });
      const activation = hidden.output[unit], derivative = 1 - activation * activation;
      return { network, selection: { network, unit }, terms, bias: { value: params[`${name}B`].value[unit], param: { name: `${name}B`, index: unit } }, z: hidden.logits[unit], activation, derivative, gradient: upstream ? upstream[unit] * derivative : null, loss: loss ?? null, operation: 'dense', localContext: { unitCount: hidden.output.length, sourceCount: width } };
    },
    getParameter(reference) { return checkReference(reference).value[reference.index]; },
    setParameter(reference, value) {
      const parameter = checkReference(reference);
      if (!Number.isFinite(value)) throw new TypeError('Parameter value must be finite');
      parameter.value[reference.index] = value;
      parameter.m[reference.index] = parameter.v[reference.index] = parameter.grad[reference.index] = 0;
      invalidate();
      return value;
    },
    parameterCurve(reference, options = {}) {
      const p = checkReference(reference), value = p.value[reference.index];
      const size = Number.isFinite(options.size) ? clamp(Math.round(options.size), 3, 129) : 25;
      const range = options.range?.length === 2 && options.range.every(Number.isFinite) && options.range[1] > options.range[0] ? [...options.range] : [value - 2, value + 2];
      const point = (value - range[0]) / (range[1] - range[0]);
      if (kind === 'vae' && options.mode === 'prior') return { available: false, values: [], range, value, point, gradient: null, loss: null };
      const network = options.network ?? (kind === 'gan' && reference.name.startsWith('q') ? 'discriminator' : 'generator');
      const evaluation = { ...options, network };
      const original = engine.lossAndGradients(evaluation);
      const values = [];
      try {
        for (let i = 0; i < size; i++) {
          p.value[reference.index] = range[0] + (range[1] - range[0]) * i / (size - 1);
          values.push(engine.lossAndGradients(evaluation).loss);
        }
      } finally { p.value[reference.index] = value; }
      return { available: true, values, range, value, point, gradient: original.gradients[reference.name][reference.index], loss: original.loss };
    },
    metrics() {
      if (metricCache) return { ...metricCache };
      const train = engine.samples.filter(s => s.split !== 'test'), test = engine.samples.filter(s => s.split === 'test');
      if (kind === 'vae') {
        const evaluate = samples => {
          let reconstruction = 0, kl = 0;
          for (const sample of samples) {
            for (const epsilon of metricEpsilon) {
              const pass = vaePass(params, sample.input, epsilon);
              reconstruction += pass.reconstruction; kl += pass.kl;
            }
          }
          const divisor = Math.max(1, samples.length * metricEpsilon.length);
          return { reconstruction: reconstruction / divisor, kl: kl / divisor };
        };
        const a = evaluate(train), b = evaluate(test);
        metricCache = { reconstruction: a.reconstruction, kl: a.kl, total: a.reconstruction + a.kl, testReconstruction: b.reconstruction, testKl: b.kl, testTotal: b.reconstruction + b.kl, trainLoss: a.reconstruction + a.kl, testLoss: b.reconstruction + b.kl };
      } else {
        // Deterministic clean probes, not the stochastic augmented minibatch loss.
        let realScore = 0, realLoss = 0, fakeScore = 0, fakeLoss = 0, gLoss = 0;
        for (const sample of train) {
          const pass = discriminator(params, sample.input);
          realScore += pass.score.output[0]; realLoss += binaryLoss(pass.score.logits[0], 1);
        }
        const outputs = fixedLatents.map(z => generator(params, z).pixels.output);
        for (const output of outputs) {
          const pass = discriminator(params, output);
          fakeScore += pass.score.output[0]; fakeLoss += binaryLoss(pass.score.logits[0], 0); gLoss += binaryLoss(pass.score.logits[0], 1);
        }
        let diversity = 0, pairs = 0;
        for (let a = 0; a < outputs.length; a++) for (let b = a + 1; b < outputs.length; b++) {
          let squared = 0;
          for (let i = 0; i < 64; i++) squared += (outputs[a][i] - outputs[b][i]) ** 2;
          diversity += Math.sqrt(squared / 64); pairs++;
        }
        const dLoss = (realLoss / Math.max(1, train.length) + fakeLoss / outputs.length) / 2;
        gLoss /= outputs.length;
        metricCache = { dLoss, gLoss, realScore: realScore / Math.max(1, train.length), fakeScore: fakeScore / outputs.length, diversity: diversity / Math.max(1, pairs) };
      }
      return { ...metricCache };
    },
    recordMetrics() {
      const current = engine.metrics(), record = { step: engine.stepCount, ...current };
      if (engine.history.at(-1)?.step === engine.stepCount) engine.history[engine.history.length - 1] = record;
      else engine.history.push(record);
      if (engine.history.length > 600) engine.history = engine.history.filter((_, i, all) => i % 2 === 0 || i === all.length - 1);
      return current;
    },
    train(steps = 1, { record = true } = {}) {
      const train = engine.samples.filter(sample => sample.split !== 'test');
      if (!train.length) return record ? engine.metrics() : null;
      const count = Number.isFinite(steps) ? Math.max(0, Math.floor(steps)) : 0;
      const batchSize = clamp(Math.round(Number(engine.batchSize) || 16), 1, 128);
      for (let step = 0; step < count; step++) {
        for (const p of Object.values(params)) p.grad.fill(0);
        const network = engine.nextPhase;
        for (let b = 0; b < batchSize; b++) {
          const input = train[Math.floor(trainingRandom() * train.length)].input;
          const noise = normalPair(trainingRandom);
          if (kind === 'vae') backwardVAE(params, vaePass(params, input, noise));
          else {
            const perturb = Array.from({ length: 2 }, () => Array.from({ length: 64 }, () => normal(trainingRandom) * engine.trainingNoise));
            backwardGAN(params, ganPass(params, input, noise, perturb), network);
          }
        }
        const selectedNames = parameterNames(kind, network);
        const updated = selectedNames ? selectedNames.map(name => params[name]) : Object.values(params);
        let squaredNorm = 0;
        for (const p of updated) for (const g of p.grad) squaredNorm += (g / batchSize) ** 2;
        const gradientScale = Math.min(1, 10 / Math.max(1e-12, Math.sqrt(squaredNorm))) / batchSize;
        const learningRate = clamp(Number(engine.learningRate) || (kind === 'vae' ? 0.01 : 0.001), 0.00001, 0.05);
        const beta1 = kind === 'gan' ? 0.5 : 0.9;
        for (const p of updated) {
          p.updates++;
          const firstCorrection = 1 - beta1 ** p.updates, secondCorrection = 1 - 0.999 ** p.updates;
          for (let i = 0; i < p.value.length; i++) {
            const g = p.grad[i] * gradientScale;
            p.m[i] = beta1 * p.m[i] + (1 - beta1) * g;
            p.v[i] = 0.999 * p.v[i] + 0.001 * g * g;
            p.value[i] -= learningRate * p.m[i] / firstCorrection / (Math.sqrt(p.v[i] / secondCorrection) + 1e-8);
          }
        }
        engine.stepCount++;
        engine.phase = network;
        engine.nextPhase = kind === 'vae' ? 'encoder-decoder' : network === 'discriminator' ? 'generator' : 'discriminator';
        invalidate();
        if (record && (engine.stepCount % 10 === 0 || step === count - 1)) engine.recordMetrics();
      }
      return record ? engine.metrics() : null;
    },
    reset() {
      params = makeParameters(kind, randomGenerator(seed + (kind === 'vae' ? 2909 : 3911)));
      trainingRandom = randomGenerator(seed + 14869);
      engine.stepCount = 0; engine.history = [];
      engine.phase = kind === 'vae' ? 'encoder-decoder' : null;
      engine.nextPhase = kind === 'vae' ? 'encoder-decoder' : 'discriminator';
      invalidate();
      const current = engine.metrics();
      engine.history.push({ step: 0, ...current });
      return current;
    },
    sample(index) {
      const i = ((Math.floor(index) % engine.samples.length) + engine.samples.length) % engine.samples.length;
      engine.input = copyInput(engine.samples[i].input);
      return engine.input;
    },
    addSample(input = engine.input) {
      engine.samples.push({ input: copyInput(input), split: 'train' });
      invalidate();
      return engine.samples.length - 1;
    },
    get weights() { return Object.fromEntries(Object.entries(params).map(([name, p]) => [name, Array.from(p.value)])); }
  };
  engine.sample(0);
  engine.reset();
  return engine;
}
