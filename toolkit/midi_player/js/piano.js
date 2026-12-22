const STORAGE_KEY = 'midi-player-piano-keymap-v2';
const LAYOUT_KEY = 'midi-player-piano-layout';
const PEDAL_MODE_KEY = 'midi-player-piano-pedal-mode';
const THEME_KEY = 'theme';
const METRONOME_SETTINGS_KEY = 'midi-player-piano-metronome-v1';
const BASE_MIDI = 55;
const KEY_COUNT = 37;
const MIN_OCTAVE_SHIFT = -2;
const MAX_OCTAVE_SHIFT = 2;

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const BLACK_PITCH_CLASSES = new Set([1, 3, 6, 8, 10]);

const DEFAULT_MAPPING = [
  { code: 'KeyZ', label: 'Z' },
  { code: 'KeyS', label: 'S' },
  { code: 'KeyX', label: 'X' },
  { code: 'KeyD', label: 'D' },
  { code: 'KeyC', label: 'C' },
  { code: 'KeyV', label: 'V' },
  { code: 'KeyG', label: 'G' },
  { code: 'KeyB', label: 'B' },
  { code: 'KeyH', label: 'H' },
  { code: 'KeyN', label: 'N' },
  { code: 'KeyM', label: 'M' },
  { code: 'KeyK', label: 'K' },
  { code: 'Comma', label: ',' },
  { code: 'KeyL', label: 'L' },
  { code: 'Period', label: '.' },
  { code: 'Semicolon', label: ';' },
  { code: 'Slash', label: '/' },
  { code: 'KeyQ', label: 'Q' },
  { code: 'Digit2', label: '2' },
  { code: 'KeyW', label: 'W' },
  { code: 'Digit3', label: '3' },
  { code: 'KeyE', label: 'E' },
  { code: 'KeyR', label: 'R' },
  { code: 'Digit5', label: '5' },
  { code: 'KeyT', label: 'T' },
  { code: 'Digit6', label: '6' },
  { code: 'KeyY', label: 'Y' },
  { code: 'Digit7', label: '7' },
  { code: 'KeyU', label: 'U' },
  { code: 'KeyI', label: 'I' },
  { code: 'Digit9', label: '9' },
  { code: 'KeyO', label: 'O' },
  { code: 'Digit0', label: '0' },
  { code: 'KeyP', label: 'P' },
  { code: 'BracketLeft', label: '[' },
  { code: 'Equal', label: '=' },
  { code: 'BracketRight', label: ']' },
];
// One octave on the home row, with its accidentals one row above.
const HOME_MAPPING = [
  'KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB',
  'KeyA', 'KeyW', 'KeyS', 'KeyE', 'KeyD', 'KeyF', 'KeyT', 'KeyG', 'KeyY', 'KeyH', 'KeyU', 'KeyJ',
  'KeyK', 'KeyO', 'KeyL', 'KeyP', 'Semicolon', 'Quote', 'BracketLeft', 'BracketRight',
  'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal',
];
const DEFAULT_SUSTAIN_MAPPING = { code: 'Space', label: '空格' };

const CODE_LABELS = {
  Space: '空格',
  Backspace: '退格',
  Enter: '回车',
  Tab: 'Tab',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backquote: '`',
};

const BLOCKED_MAPPING_CODES = new Set([
  'Escape',
  'Tab',
  'CapsLock',
  'ShiftLeft',
  'ShiftRight',
  'ControlLeft',
  'ControlRight',
  'AltLeft',
  'AltRight',
  'MetaLeft',
  'MetaRight',
]);

const elements = {
  piano: document.getElementById('piano'),
  pianoScroll: document.getElementById('pianoScroll'),
  keyboardPan: document.getElementById('keyboardPan'),
  keyViewport: document.getElementById('keyViewport'),
  layoutSelect: document.getElementById('layoutSelect'),
  layoutHint: document.getElementById('layoutHint'),
  chordShortcut: document.getElementById('chordShortcut'),
  chordMode: document.getElementById('chordMode'),
  chordHint: document.getElementById('chordHint'),
  sustainMode: document.getElementById('sustainMode'),
  transposeDown: document.getElementById('transposeDown'),
  transposeUp: document.getElementById('transposeUp'),
  transposeValue: document.getElementById('transposeValue'),
  octaveValue: document.getElementById('octaveValue'),
  pitchShortcuts: document.getElementById('pitchShortcuts'),
  resetPitch: document.getElementById('resetPitch'),
  quickMetronome: document.getElementById('quickMetronome'),
  quickBpm: document.getElementById('quickBpm'),
  mappingGrid: document.getElementById('mappingGrid'),
  captureBanner: document.getElementById('captureBanner'),
  captureNote: document.getElementById('captureNote'),
  captureCancel: document.getElementById('captureCancel'),
  mappingSaveStatus: document.getElementById('mappingSaveStatus'),
  resetMappingButton: document.getElementById('resetMappingButton'),
  clearMappingButton: document.getElementById('clearMappingButton'),
  octaveDown: document.getElementById('octaveDown'),
  octaveUp: document.getElementById('octaveUp'),
  octaveRange: document.getElementById('octaveRange'),
  volumeSlider: document.getElementById('volumeSlider'),
  volumeValue: document.getElementById('volumeValue'),
  sustainButton: document.getElementById('sustainButton'),
  sustainState: document.getElementById('sustainState'),
  sustainShortcut: document.getElementById('sustainShortcut'),
  sustainMappingKey: document.getElementById('sustainMappingKey'),
  releaseAllButton: document.getElementById('releaseAllButton'),
  nowPlaying: document.getElementById('nowPlaying'),
  audioStatus: document.getElementById('audioStatus'),
  audioStatusDot: document.getElementById('audioStatusDot'),
  themeToggle: document.getElementById('themeToggle'),
  audioEngineSelect: document.getElementById('audioEngineSelect'),
  instrumentSelect: document.getElementById('instrumentSelect'),
  soundHint: document.getElementById('soundHint'),
  metronomeToggle: document.getElementById('metronomeToggle'),
  metronomeBpm: document.getElementById('metronomeBpm'),
  metronomeBeats: document.getElementById('metronomeBeats'),
  metronomeVolume: document.getElementById('metronomeVolume'),
  metronomeVolumeValue: document.getElementById('metronomeVolumeValue'),
  metronomeBeatLights: document.getElementById('metronomeBeatLights'),
  metronomeStatus: document.getElementById('metronomeStatus'),
};

function preference(key) {
  try { return localStorage.getItem(key); } catch (_) { return null; }
}

function remember(key, value) {
  try { localStorage.setItem(key, value); return true; } catch (_) { return false; }
}

// A returning player should never lose a learned or custom fingering.
let layout = preference(LAYOUT_KEY) || (preference(STORAGE_KEY) ? 'classic' : 'home');
elements.layoutSelect.value = layout;
elements.sustainMode.value = preference(PEDAL_MODE_KEY) === 'toggle' ? 'toggle' : 'hold';
let transpose = 0;
let chordCode = null;
let pedalLatched = false;
const mappingState = loadMapping();
let mapping = mappingState.notes;
let sustainMapping = mappingState.sustain;
let octaveShift = 0;
let captureTarget = null;
let sustainEnabled = false;
let sustainKeyboardPressed = false;
let audioReady = false;
let audioLoadPromise = null;
let currentSoundFontUrl = null;
let saveStatusTimer = null;
let practice = null;

const sourceNotes = new Map();
const noteSources = new Map();
const sustainedNotes = new Set();
const noteSessions = new Map();
const soundingNotes = new Set();
const pressedCodes = new Set();
const activePointers = new Set();
const previewVoices = new Map();
let previewGeneration = 0;

const SOUNDFONTS = {
  'fluidsynth-arachno': { url: 'soundfonts/Arachno.sf2', label: 'Arachno' },
  'fluidsynth-generaluser': { url: 'soundfonts/GeneralUser-GS.sf2', label: 'GeneralUser' },
};
const SOUND_HINT = '采样音色首次使用需要下载。切换音色或引擎会停止当前音符。';
const SAMPLE_INSTRUMENTS = [
  ['piano', '钢琴'], ['violin', '小提琴'], ['viola', '中提琴'], ['cello', '大提琴'],
  ['piccolo', '短笛'], ['flute', '长笛'], ['acoustic_guitar', '吉他'],
  ['music_box', '八音盒'], ['shamisen', '三味线'], ['voice', '人声'],
];
const SYNTH_INSTRUMENTS = [
  ['default', '基础合成器'], ['fm', 'FM 电钢琴'], ['am', 'AM 复古'], ['fat', '胖锯齿波'],
];
// Keep a short scheduling margin for live input on this page only.
if (window.Tone?.getContext) window.Tone.getContext().lookAhead = 0.012;
const audioEngine = window.MidiPlayerAudio.createController({
  initial: 'tone',
  engineOptions: {
    tone: { onStatus: message => setAudioStatus(message, false) },
    fluidsynth: { onStatus: message => setAudioStatus(message, false) },
  },
});
audioEngine.setVolume(Number(elements.volumeSlider.value));

const metronomeSettings = { bpm: 120, beatsPerBar: 4, volume: 0.5 };
const metronome = window.MidiPlayerMetronome.create({
  ...metronomeSettings,
  onBeat: beat => showMetronomeBeat(beat),
  onStateChange: running => updateMetronomeStatus(running),
  onError: error => {
    elements.metronomeStatus.textContent = `节拍器启动失败：${error.message}`;
  },
});

function showMetronomeBeat(beat) {
  elements.quickMetronome.classList.toggle('downbeat', beat === 0);
  elements.quickBpm.textContent = beat < 0 ? `${metronomeSettings.bpm} BPM` :
    `${metronomeSettings.bpm} · ${beat + 1}/${metronomeSettings.beatsPerBar}`;
  Array.from(elements.metronomeBeatLights.children).forEach((light, index) => {
    light.classList.toggle('active', index === beat);
  });
}

function renderMetronomeBeats() {
  elements.metronomeBeatLights.innerHTML = '';
  for (let index = 0; index < metronomeSettings.beatsPerBar; index++) {
    const light = document.createElement('span');
    light.className = 'metronome-beat';
    light.classList.toggle('accent', index === 0 && metronomeSettings.beatsPerBar > 1);
    light.textContent = String(index + 1);
    elements.metronomeBeatLights.appendChild(light);
  }
}

function updateMetronomeStatus(running = metronome.isRunning()) {
  elements.quickMetronome.setAttribute('aria-pressed', String(running));
  elements.quickMetronome.title = `${running ? '停止' : '开始'}节拍器 · ${metronomeSettings.bpm} BPM`;
  elements.metronomeToggle.setAttribute('aria-pressed', String(running));
  elements.metronomeToggle.textContent = running ? '停止节拍器' : '开始节拍器';
  elements.metronomeStatus.textContent =
    `${running ? '进行中' : '已停止'} · ${metronomeSettings.bpm} BPM · 每小节 ${metronomeSettings.beatsPerBar} 拍`;
  if (!running) showMetronomeBeat(-1);
}

function saveMetronomeSettings() {
  try {
    localStorage.setItem(METRONOME_SETTINGS_KEY, JSON.stringify(metronomeSettings));
  } catch (_) {
    // Practice controls still work when browser storage is unavailable.
  }
}

function initializeMetronome() {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(METRONOME_SETTINGS_KEY));
  } catch (_) {}
  metronomeSettings.bpm = metronome.setBpm(saved?.bpm ?? 120);
  metronomeSettings.beatsPerBar = metronome.setBeatsPerBar(saved?.beatsPerBar ?? 4);
  metronomeSettings.volume = metronome.setVolume(saved?.volume ?? 0.5);
  elements.metronomeBpm.value = String(metronomeSettings.bpm);
  elements.metronomeBeats.value = String(metronomeSettings.beatsPerBar);
  elements.metronomeVolume.value = String(Math.round(metronomeSettings.volume * 100));
  elements.metronomeVolumeValue.textContent = `${elements.metronomeVolume.value}%`;
  renderMetronomeBeats();
  updateMetronomeStatus();
}

function renderInstruments() {
  const groups = [
    ['常用乐器', SAMPLE_INSTRUMENTS],
    ['合成器音色（Tone.js）', SYNTH_INSTRUMENTS],
    ['GM 标准音色', MidiPlayerCore.GM_PROGRAM_NAMES.map((name, index) =>
      [`gm:${index}`, `GM ${index + 1}: ${name}`])],
    ['打击乐', [['gm_drum', '标准鼓组']]],
  ];
  for (const [label, entries] of groups) {
    const group = document.createElement('optgroup');
    group.label = label;
    if (entries === SYNTH_INSTRUMENTS) group.dataset.toneOnly = 'true';
    for (const [value, label] of entries) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      group.appendChild(option);
    }
    elements.instrumentSelect.appendChild(group);
  }
  elements.instrumentSelect.value = 'piano';
}

function updateInstrumentAvailability() {
  const isTone = elements.audioEngineSelect.value === 'tone';
  const synthGroup = elements.instrumentSelect.querySelector('[data-tone-only]');
  synthGroup.disabled = !isTone;
  if (!isTone && SYNTH_INSTRUMENTS.some(([value]) => value === elements.instrumentSelect.value)) {
    elements.instrumentSelect.value = 'piano';
  }
}

function prepareSound() {
  if (audioLoadPromise) return audioLoadPromise;
  const selection = elements.audioEngineSelect.value;
  const type = elements.instrumentSelect.value;
  const soundFont = SOUNDFONTS[selection];
  const engineName = soundFont ? 'fluidsynth' : 'tone';
  audioReady = false;
  elements.audioEngineSelect.disabled = true;
  elements.instrumentSelect.disabled = true;
  elements.piano.setAttribute('aria-busy', 'true');
  elements.soundHint.textContent = SOUND_HINT;
  setAudioStatus('正在准备音色，请稍候…', false);

  audioLoadPromise = (async () => {
    try {
      if (soundFont && currentSoundFontUrl !== soundFont.url) {
        await audioEngine.configureEngine('fluidsynth', {
          // ZIP / GitHub Pages may contain only LFS pointers. Fetch the same
          // SoundFont from this repository's LFS media endpoint as a fallback.
          soundFontUrls: [
            soundFont.url,
            `https://media.githubusercontent.com/media/YoungSimpleBoy/youngsimpleboy.github.io/web_v1.0/toolkit/midi_player/${soundFont.url}`,
          ],
        });
        currentSoundFontUrl = soundFont.url;
      }
      await audioEngine.switchTo(engineName);
      await audioEngine.prepareLiveInstrument(type);
      audioReady = true;
      const label = elements.instrumentSelect.selectedOptions[0].textContent;
      setAudioStatus(`${label} · ${soundFont ? `FluidSynth / ${soundFont.label}` : 'Tone.js'} 已就绪`);
    } catch (error) {
      console.warn('演奏音色加载失败，回退合成器:', error);
      try {
        await audioEngine.switchTo('tone');
        await audioEngine.prepareLiveInstrument('default');
        audioReady = true;
        elements.audioEngineSelect.value = 'tone';
        elements.instrumentSelect.value = 'default';
        setAudioStatus('音色加载失败，已切换到基础合成器，可继续演奏');
      } catch (fallbackError) {
        setAudioStatus(`音频启动失败：${fallbackError.message}`, false);
      }
      elements.soundHint.textContent = `加载失败：${error.message}。可重新选择音色或引擎重试。`;
    } finally {
      elements.audioEngineSelect.disabled = false;
      elements.instrumentSelect.disabled = false;
      elements.piano.setAttribute('aria-busy', 'false');
      updateInstrumentAvailability();
      audioLoadPromise = null;
    }
    return audioReady;
  })();
  return audioLoadPromise;
}

function changeSound() {
  if (audioLoadPromise) return audioLoadPromise;
  releaseAll();
  updateInstrumentAvailability();
  return prepareSound();
}

function mappingKey() {
  return layout === 'home' ? STORAGE_KEY + '-home' : STORAGE_KEY;
}

function cloneDefaultMapping() {
  if (layout === 'home') return HOME_MAPPING.map(code => ({ code, label: codeToLabel(code) }));
  return DEFAULT_MAPPING.map(item => ({ ...item }));
}

function loadMapping() {
  try {
    const saved = JSON.parse(preference(mappingKey()));
    if (!saved || !Array.isArray(saved.notes) || saved.notes.length !== KEY_COUNT) {
      return {
        notes: cloneDefaultMapping(),
        sustain: { ...DEFAULT_SUSTAIN_MAPPING },
      };
    }
    const notes = saved.notes.map(item => {
      if (!item || typeof item.code !== 'string') return null;
      return {
        code: item.code,
        label: typeof item.label === 'string' ? item.label : codeToLabel(item.code),
      };
    });
    const sustain = saved.sustain === null
      ? null
      : saved.sustain && typeof saved.sustain.code === 'string'
        ? {
            code: saved.sustain.code,
            label: typeof saved.sustain.label === 'string'
              ? saved.sustain.label
              : codeToLabel(saved.sustain.code),
          }
        : { ...DEFAULT_SUSTAIN_MAPPING };
    return { notes, sustain };
  } catch (_) {
    return {
      notes: cloneDefaultMapping(),
      sustain: { ...DEFAULT_SUSTAIN_MAPPING },
    };
  }
}

function saveMapping(message = '映射已保存。') {
  const saved = remember(mappingKey(), JSON.stringify({
    notes: mapping,
    sustain: sustainMapping,
  }));
  elements.mappingSaveStatus.textContent = saved ? message : '当前浏览器无法保存，键位仅本次有效。';
  clearTimeout(saveStatusTimer);
  saveStatusTimer = setTimeout(() => {
    elements.mappingSaveStatus.textContent = '映射会自动保存在当前浏览器中。';
  }, 2200);
}

function midiToNoteName(midi) {
  const pitchClass = ((midi % 12) + 12) % 12;
  return `${NOTE_NAMES[pitchClass]}${Math.floor(midi / 12) - 1}`;
}

function slotToMidi(slot) {
  return BASE_MIDI + slot + octaveShift * 12 + transpose;
}

function codeToLabel(code) {
  if (CODE_LABELS[code]) return CODE_LABELS[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  return code;
}

function setAudioStatus(message, ready = true) {
  elements.audioStatus.textContent = message;
  elements.audioStatusDot.classList.toggle('loading', !ready);
  const notice = document.getElementById('loadingNotice');
  notice.hidden = ready;
  notice.textContent = ready ? '' : message;
}

async function ensureAudio() {
  return audioReady || await prepareSound();
}

function renderPiano() {
  // As on a digital piano, transposing changes pitch, never the physical key shape.
  const isBlack = slot => BLACK_PITCH_CLASSES.has((BASE_MIDI + slot) % 12);
  const whiteCount = Array.from({ length: KEY_COUNT }, (_, slot) => !isBlack(slot)).filter(Boolean).length;
  elements.piano.style.setProperty('--white-count', String(whiteCount));
  const fragment = document.createDocumentFragment();
  let whites = 0;
  for (let slot = 0; slot < KEY_COUNT; slot++) {
    const key = createPianoKey(slot, slotToMidi(slot), isBlack(slot));
    if (isBlack(slot)) key.style.setProperty('--black-left', `${whites / whiteCount * 100}%`);
    else whites++;
    fragment.appendChild(key);
  }
  elements.piano.replaceChildren(fragment);
  updatePianoActiveStates();
  practice?.refreshBindings();
  syncPan();
}

function createPianoKey(slot, midi, isBlack) {
  const key = document.createElement('button');
  key.type = 'button';
  key.className = `piano-key ${isBlack ? 'black' : 'white'}`;
  key.dataset.slot = String(slot);
  key.tabIndex = slot === 5 ? 0 : -1;
  key.classList.toggle('middle-c', midi === 60);
  key.setAttribute('aria-label', `${midiToNoteName(midi)}，键盘 ${mapping[slot]?.label || '未映射'}`);

  const noteLabel = document.createElement('span');
  noteLabel.className = 'key-note';
  noteLabel.textContent = midiToNoteName(midi);

  const bindingLabel = document.createElement('span');
  bindingLabel.className = 'key-binding';
  bindingLabel.textContent = mapping[slot]?.label || '—';

  key.append(noteLabel, bindingLabel);
  return key;
}

function renderMapping() {
  const fragment = document.createDocumentFragment();

  for (let slot = 0; slot < KEY_COUNT; slot++) {
    const item = document.createElement('div');
    item.className = 'mapping-item';

    const note = document.createElement('span');
    note.className = 'mapping-note';
    note.textContent = midiToNoteName(slotToMidi(slot));

    const keyButton = document.createElement('button');
    keyButton.type = 'button';
    keyButton.className = 'mapping-key';
    keyButton.dataset.slot = String(slot);
    keyButton.textContent = mapping[slot]?.label || '未映射';
    keyButton.title = `修改 ${note.textContent} 的键盘映射`;
    keyButton.classList.toggle('is-empty', !mapping[slot]);
    keyButton.classList.toggle(
      'is-capturing',
      captureTarget?.type === 'note' && captureTarget.slot === slot
    );

    item.append(note, keyButton);
    fragment.appendChild(item);
  }

  elements.mappingGrid.innerHTML = '';
  elements.mappingGrid.appendChild(fragment);
  renderShortcuts();
  elements.sustainMappingKey.textContent = sustainMapping?.label || '未映射';
  elements.sustainShortcut.textContent = sustainMapping?.label || '未映射';
  elements.sustainMappingKey.classList.toggle('is-empty', !sustainMapping);
  elements.sustainMappingKey.classList.toggle(
    'is-capturing',
    captureTarget?.type === 'sustain'
  );
}

function signed(value) {
  return value > 0 ? '+' + value : String(value);
}

const pitchActions = {
  ArrowLeft: () => setPitch(octaveShift, transpose - 1),
  ArrowRight: () => setPitch(octaveShift, transpose + 1),
  ArrowDown: () => setPitch(octaveShift - 1, transpose),
  ArrowUp: () => setPitch(octaveShift + 1, transpose),
};

function isMapped(code) {
  return sustainMapping?.code === code || findSlotByCode(code) >= 0;
}

function renderShortcuts() {
  chordCode = ['KeyF', 'KeyR', 'KeyQ', 'Backquote', 'Backslash'].find(code => !isMapped(code));
  elements.chordShortcut.textContent = chordCode ? codeToLabel(chordCode) : '';
  const available = codes => codes.filter(code => !isMapped(code)).map(codeToLabel).join(' ');
  const semitones = available(['ArrowLeft', 'ArrowRight']);
  const octaves = available(['ArrowDown', 'ArrowUp']);
  elements.pitchShortcuts.textContent = [
    semitones && semitones + ' 移调', octaves && octaves + ' 八度', 'Shift + 琴键 临时升半音',
  ].filter(Boolean).join('　');
  const notes = [5, 9, 12];
  const labels = notes.map(slot => mapping[slot]?.label);
  elements.layoutHint.textContent = labels.every(Boolean)
    ? `${midiToNoteName(slotToMidi(5))} 大三和弦　${labels.join(' + ')}`
    : '可在下方为琴键设置按键';
  updateChordHint();
}

function updateChordHint() {
  const shortcut = elements.chordShortcut.textContent;
  elements.chordHint.textContent = {
    step: '逐个弹出目标音，松手也算。集齐后听完整和弦。',
    strict: '同时按住全部目标音。红色是错音，松开后可继续。',
    assist: `跟弹时${shortcut ? '按 ' + shortcut + ' 或' : ''}点「辅助和弦」弹整组。单音自己弹。`,
  }[elements.chordMode.value];
}

function renderRange() {
  elements.octaveRange.textContent =
    `${midiToNoteName(slotToMidi(0))} – ${midiToNoteName(slotToMidi(KEY_COUNT - 1))}`;
  elements.octaveValue.textContent = signed(octaveShift);
  elements.transposeValue.textContent = signed(transpose);
  elements.octaveDown.disabled = octaveShift <= MIN_OCTAVE_SHIFT;
  elements.octaveUp.disabled = octaveShift >= MAX_OCTAVE_SHIFT;
  elements.transposeDown.disabled = transpose <= -11;
  elements.transposeUp.disabled = transpose >= 11;
  elements.resetPitch.disabled = !transpose && !octaveShift;
}

function setPitch(octave, semitones) {
  const nextOctave = Math.max(MIN_OCTAVE_SHIFT, Math.min(MAX_OCTAVE_SHIFT, octave));
  const nextTranspose = Math.max(-11, Math.min(11, semitones));
  if (nextOctave === octaveShift && nextTranspose === transpose) return;
  octaveShift = nextOctave;
  transpose = nextTranspose;
  // Preserve the original MIDI of held notes, pointer capture and tab focus.
  for (const key of elements.piano.children) {
    const slot = Number(key.dataset.slot);
    const midi = slotToMidi(slot);
    const label = midiToNoteName(midi);
    key.querySelector('.key-note').textContent = label;
    key.classList.toggle('middle-c', midi === 60);
    key.setAttribute('aria-label', `${label}，键盘 ${mapping[slot]?.label || '未映射'}`);
  }
  renderRange();
  renderMapping();
  updatePianoActiveStates();
  practice?.refreshBindings();
}

function syncPan() {
  const { scrollWidth, clientWidth, scrollLeft } = elements.pianoScroll;
  const max = Math.max(0, scrollWidth - clientWidth);
  elements.keyViewport.hidden = max < 2;
  elements.keyboardPan.max = max;
  elements.keyboardPan.value = scrollLeft;
}

function revealTargets() {
  const targets = [...elements.piano.querySelectorAll('.practice-target')];
  if (targets.length) revealNotes(targets.map(key => slotToMidi(Number(key.dataset.slot))));
}

function revealNotes(midis) {
  if (activePointers.size) return;
  const scroll = elements.pianoScroll;
  if (scroll.scrollWidth <= scroll.clientWidth) return;
  const keys = midis.map(midi => elements.piano.children[midi - slotToMidi(0)]).filter(Boolean);
  if (!keys.length) return;
  const box = scroll.getBoundingClientRect();
  const rects = keys.map(key => key.getBoundingClientRect());
  const start = Math.min(...rects.map(r => r.left));
  const end = Math.max(...rects.map(r => r.right));
  if (start < box.left + 2 || end > box.right - 2) {
    scroll.scrollLeft += (start + end - box.left - box.right) / 2;
  }
}

function sourceForPointer(event) {
  return `pointer:${event.pointerId}`;
}

async function pressSlot(slot, source, velocity = 0.86, accidental = 0) {
  if (sourceNotes.has(source)) return;

  const midi = slotToMidi(slot) + accidental;
  practice?.stopDemo();
  sourceNotes.set(source, midi);
  if (!noteSources.has(midi)) noteSources.set(midi, new Set());
  const sources = noteSources.get(midi);
  const isFirstSource = sources.size === 0;
  sources.add(source);
  sustainedNotes.delete(midi);
  updatePianoActiveStates();
  updateNowPlaying();
  if (!isFirstSource) return;
  if (source.startsWith('keyboard:')) revealNotes([midi]);
  const session = {};
  noteSessions.set(midi, session);
  try {
    if (!audioReady && !await ensureAudio()) return;
    // A released key must not sound or score after an asynchronous sample load.
    if (noteSessions.get(midi) !== session || !noteSources.has(midi)) return;
    clearTimeout(previewVoices.get(midi));
    previewVoices.delete(midi);
    if (audioEngine.noteOn(midi, velocity) !== false) {
      soundingNotes.add(midi);
      session.played = true;
      practice?.onNoteOn(midi);
    }
  } catch (error) {
    setAudioStatus(`音频启动失败：${error.message}`, false);
  }
}

function releaseSource(source) {
  const midi = sourceNotes.get(source);
  if (midi === undefined) return;
  sourceNotes.delete(source);

  const sources = noteSources.get(midi);
  if (sources) {
    sources.delete(source);
    if (sources.size === 0) {
      noteSources.delete(midi);
      const played = noteSessions.get(midi)?.played;
      noteSessions.delete(midi);
      if (sustainEnabled && soundingNotes.has(midi)) {
        sustainedNotes.add(midi);
      } else if (!previewVoices.has(midi)) {
        releaseMidi(midi);
      }
      if (played) practice?.onNoteOff(midi);
    }
  }
  updatePianoActiveStates();
  updateNowPlaying();
}

function releaseMidi(midi) {
  if (soundingNotes.has(midi)) audioEngine.noteOff(midi);
  soundingNotes.delete(midi);
  sustainedNotes.delete(midi);
}

function releaseAll() {
  practice?.stopDemo();
  stopDemoNotes();
  pedalLatched = false;
  sustainKeyboardPressed = false;
  activePointers.clear();
  sourceNotes.clear();
  noteSources.clear();
  noteSessions.clear();
  sustainedNotes.clear();
  pressedCodes.clear();
  audioEngine.allNotesOff();
  soundingNotes.clear();
  setSustain(false);
  practice?.resetHeld();
}

function updatePianoActiveStates() {
  document.querySelectorAll('.piano-key').forEach(key => {
    const midi = slotToMidi(Number(key.dataset.slot));
    const down = noteSources.has(midi);
    key.classList.toggle('active', down);
    key.classList.toggle('sustained', sustainedNotes.has(midi));
    key.classList.toggle('chord-sounding', !down && previewVoices.has(midi));
    key.setAttribute('aria-pressed', String(down));
  });
}

function updateNowPlaying() {
  const notes = [...noteSources.keys()].sort((a, b) => a - b);
  const names = notes.map(midiToNoteName).join(' · ');
  const ringing = sustainedNotes.size ? `延音 ${sustainedNotes.size}` : '';
  elements.nowPlaying.textContent = [names, ringing].filter(Boolean).join('　') || '—';
  elements.nowPlaying.title = [...notes, ...sustainedNotes].map(midiToNoteName).join(' · ');
}

function setSustain(enabled) {
  sustainEnabled = enabled;
  elements.sustainButton.setAttribute('aria-pressed', String(enabled));
  elements.sustainState.textContent = pedalLatched ? '锁定' : enabled ? '踩下' : '关';
  if (!enabled) {
    for (const midi of [...sustainedNotes]) {
      if (!noteSources.has(midi) && !previewVoices.has(midi)) releaseMidi(midi);
      else sustainedNotes.delete(midi);
    }
    updatePianoActiveStates();
    updateNowPlaying();
  }
}

function syncPedal() {
  setSustain(pedalLatched || (sustainKeyboardPressed && elements.sustainMode.value === 'hold'));
}

function startCapture(target) {
  releaseAll();
  captureTarget = target;
  elements.captureNote.textContent = target.type === 'sustain'
    ? '延音踏板'
    : midiToNoteName(slotToMidi(target.slot));
  elements.captureBanner.hidden = false;
  renderMapping();
}

function cancelCapture() {
  captureTarget = null;
  elements.captureBanner.hidden = true;
  renderMapping();
}

function assignCapturedKey(code) {
  if (captureTarget === null) return;

  const target = captureTarget;
  const nextMapping = {
    code,
    label: codeToLabel(code),
  };
  const conflictSlot = mapping.findIndex(item => item?.code === code);
  const conflictsWithSustain = sustainMapping?.code === code;

  if (target.type === 'sustain') {
    const oldSustainMapping = sustainMapping;
    sustainMapping = nextMapping;
    if (conflictSlot >= 0) mapping[conflictSlot] = oldSustainMapping;
    saveMapping(
      conflictSlot >= 0
        ? `已交换延音踏板与 ${midiToNoteName(slotToMidi(conflictSlot))} 的映射。`
        : `延音踏板已映射为 ${nextMapping.label}。`
    );
  } else {
    const targetSlot = target.slot;
    const oldTargetMapping = mapping[targetSlot];
    const otherNoteSlot = mapping.findIndex((item, slot) =>
      slot !== targetSlot && item?.code === code
    );
    mapping[targetSlot] = nextMapping;

    if (otherNoteSlot >= 0) {
      mapping[otherNoteSlot] = oldTargetMapping;
      saveMapping(
        `已交换 ${midiToNoteName(slotToMidi(targetSlot))} 与 ${midiToNoteName(slotToMidi(otherNoteSlot))} 的映射。`
      );
    } else if (conflictsWithSustain) {
      sustainMapping = oldTargetMapping;
      saveMapping(`已交换 ${midiToNoteName(slotToMidi(targetSlot))} 与延音踏板的映射。`);
    } else {
      saveMapping(`${midiToNoteName(slotToMidi(targetSlot))} 已映射为 ${nextMapping.label}。`);
    }
  }

  captureTarget = null;
  elements.captureBanner.hidden = true;
  renderMapping();
  renderPiano();
}

function handleCaptureKey(event) {
  event.preventDefault();
  event.stopPropagation();

  if (event.code === 'Escape') {
    cancelCapture();
    return;
  }
  if (event.ctrlKey || event.altKey || event.metaKey ||
      BLOCKED_MAPPING_CODES.has(event.code)) {
    elements.mappingSaveStatus.textContent = '该按键或组合键不能用于演奏映射。';
    return;
  }
  assignCapturedKey(event.code);
}

function findSlotByCode(code) {
  return mapping.findIndex(item => item?.code === code);
}

function initializeTheme() {
  const savedTheme = preference(THEME_KEY);
  const prefersLight = window.matchMedia?.('(prefers-color-scheme: light)').matches;
  document.documentElement.classList.toggle('light', savedTheme ? savedTheme === 'light' : prefersLight);
}

function focusPiano() {
  elements.piano.focus({ preventScroll: true });
}

elements.piano.addEventListener('pointerdown', event => {
  const key = event.target.closest('.piano-key');
  if (!key || event.button !== 0) return;
  event.preventDefault();
  focusPiano();
  activePointers.add(event.pointerId);
  elements.piano.setPointerCapture(event.pointerId);
  pressSlot(Number(key.dataset.slot), sourceForPointer(event), 0.9);
});

elements.piano.addEventListener('pointermove', event => {
  if (!activePointers.has(event.pointerId)) return;
  const source = sourceForPointer(event);
  const key = document.elementFromPoint(event.clientX, event.clientY)?.closest('.piano-key');
  const slot = key && elements.piano.contains(key) ? Number(key.dataset.slot) : null;
  if (slot !== null && sourceNotes.get(source) === slotToMidi(slot)) return;
  releaseSource(source);
  if (slot !== null) pressSlot(slot, source, 0.9);
});

for (const eventName of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  elements.piano.addEventListener(eventName, event => {
    activePointers.delete(event.pointerId);
    releaseSource(sourceForPointer(event));
    if (!activePointers.size) revealTargets();
  });
}

// A mouse click should not turn the next pedal press into a button click.
// Keep native activation intact when the user tabs to a control.
document.addEventListener('click', event => {
  if (event.detail && event.target.closest('button, summary, .practice-check') &&
      !event.target.closest('#mappingPanel')) focusPiano();
});
document.addEventListener('change', event => {
  if (event.target.matches('select')) focusPiano();
});
document.addEventListener('pointerup', event => {
  if (event.target.matches('input[type=range]')) focusPiano();
});
document.addEventListener('keydown', event => {
  if (event.code === 'Enter' && event.target.matches('input[type=number], input[type=range]')) {
    event.preventDefault();
    focusPiano();
  }
});
elements.pianoScroll.addEventListener('scroll', syncPan, { passive: true });
elements.keyboardPan.addEventListener('input', () => {
  elements.pianoScroll.scrollLeft = Number(elements.keyboardPan.value);
});
window.addEventListener('resize', () => {
  syncPan();
  revealTargets();
});

elements.mappingGrid.addEventListener('click', event => {
  const button = event.target.closest('.mapping-key');
  if (!button) return;
  startCapture({ type: 'note', slot: Number(button.dataset.slot) });
});

document.addEventListener('keydown', event => {
  if (captureTarget !== null) {
    handleCaptureKey(event);
    return;
  }

  if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
  if (event.code === 'Escape') {
    event.preventDefault();
    releaseAll();
    focusPiano();
    return;
  }
  if (event.target.isContentEditable || event.target.matches('input, select, textarea')) return;
  const key = event.target.closest('.piano-key');
  if (key && ['ArrowLeft', 'ArrowRight'].includes(event.code)) {
    event.preventDefault();
    const nextSlot = Number(key.dataset.slot) + (event.code === 'ArrowLeft' ? -1 : 1);
    const next = elements.piano.children[nextSlot];
    if (next) {
      key.tabIndex = -1;
      next.tabIndex = 0;
      next.focus();
    }
    return;
  }
  if (key && ['Space', 'Enter'].includes(event.code)) {
    event.preventDefault();
    if (!event.repeat && !pressedCodes.has(event.code)) {
      pressedCodes.add(event.code);
      pressSlot(Number(key.dataset.slot), 'keyboard:' + event.code);
    }
    return;
  }
  if (event.target.closest('button, summary, a') &&
      (event.code === 'Space' || event.code === 'Enter')) return;
  if (!isMapped(event.code) && Object.hasOwn(pitchActions, event.code)) {
    event.preventDefault();
    if (!event.repeat) pitchActions[event.code]();
    return;
  }
  if (event.code === chordCode && !event.repeat && practice?.playTargetChord()) {
    event.preventDefault();
    return;
  }

  if (sustainMapping?.code === event.code) {
    event.preventDefault();
    if (event.repeat || sustainKeyboardPressed) return;
    sustainKeyboardPressed = true;
    if (elements.sustainMode.value === 'toggle') pedalLatched = !pedalLatched;
    syncPedal();
    return;
  }

  const slot = findSlotByCode(event.code);
  if (slot < 0) return;
  event.preventDefault();
  if (event.repeat || pressedCodes.has(event.code)) return;
  pressedCodes.add(event.code);
  if (event.target.closest('button, summary, a')) focusPiano();
  pressSlot(slot, `keyboard:${event.code}`, 0.86, event.shiftKey ? 1 : 0);
});

document.addEventListener('keyup', event => {
  if (sustainKeyboardPressed && sustainMapping?.code === event.code) {
    event.preventDefault();
    sustainKeyboardPressed = false;
    syncPedal();
    return;
  }
  if (!pressedCodes.has(event.code)) return;
  event.preventDefault();
  pressedCodes.delete(event.code);
  releaseSource(`keyboard:${event.code}`);
});

elements.audioEngineSelect.addEventListener('change', changeSound);
elements.instrumentSelect.addEventListener('change', changeSound);
elements.quickMetronome.addEventListener('click', () => elements.metronomeToggle.click());
elements.metronomeToggle.addEventListener('click', async () => {
  if (metronome.isRunning()) {
    metronome.stop();
    return;
  }
  elements.metronomeToggle.disabled = true;
  try {
    await metronome.start();
  } catch (error) {
    elements.metronomeStatus.textContent = `节拍器启动失败：${error.message}`;
  } finally {
    elements.metronomeToggle.disabled = false;
  }
});
elements.metronomeBpm.addEventListener('change', () => {
  const value = elements.metronomeBpm.value.trim();
  metronomeSettings.bpm = metronome.setBpm(value === '' ? metronomeSettings.bpm : Number(value));
  elements.metronomeBpm.value = String(metronomeSettings.bpm);
  updateMetronomeStatus();
  saveMetronomeSettings();
});
elements.metronomeBeats.addEventListener('change', () => {
  metronomeSettings.beatsPerBar = metronome.setBeatsPerBar(Number(elements.metronomeBeats.value));
  elements.metronomeBeats.value = String(metronomeSettings.beatsPerBar);
  renderMetronomeBeats();
  updateMetronomeStatus();
  saveMetronomeSettings();
});
elements.metronomeVolume.addEventListener('input', () => {
  metronomeSettings.volume = metronome.setVolume(Number(elements.metronomeVolume.value) / 100);
  elements.metronomeVolumeValue.textContent = `${Math.round(metronomeSettings.volume * 100)}%`;
  saveMetronomeSettings();
});
elements.captureCancel.addEventListener('click', cancelCapture);
elements.sustainMappingKey.addEventListener('click', () => {
  startCapture({ type: 'sustain' });
});
elements.resetMappingButton.addEventListener('click', () => {
  cancelCapture();
  releaseAll();
  mapping = cloneDefaultMapping();
  sustainMapping = { ...DEFAULT_SUSTAIN_MAPPING };
  saveMapping('已恢复默认键盘映射。');
  renderMapping();
  renderPiano();
});
elements.clearMappingButton.addEventListener('click', () => {
  cancelCapture();
  releaseAll();
  mapping = new Array(KEY_COUNT).fill(null);
  sustainMapping = null;
  saveMapping('已清空全部键盘映射。');
  renderMapping();
  renderPiano();
});
elements.layoutSelect.addEventListener('change', () => {
  cancelCapture();
  releaseAll();
  layout = elements.layoutSelect.value;
  remember(LAYOUT_KEY, layout);
  const next = loadMapping();
  mapping = next.notes;
  sustainMapping = next.sustain;
  renderMapping();
  renderPiano();
});
elements.chordMode.addEventListener('change', updateChordHint);
elements.octaveDown.addEventListener('click', pitchActions.ArrowDown);
elements.octaveUp.addEventListener('click', pitchActions.ArrowUp);
elements.transposeDown.addEventListener('click', pitchActions.ArrowLeft);
elements.transposeUp.addEventListener('click', pitchActions.ArrowRight);
elements.resetPitch.addEventListener('click', () => setPitch(0, 0));
elements.sustainButton.addEventListener('click', () => {
  pedalLatched = !pedalLatched;
  syncPedal();
});
elements.sustainMode.addEventListener('change', () => {
  remember(PEDAL_MODE_KEY, elements.sustainMode.value);
  pedalLatched = false;
  sustainKeyboardPressed = false;
  syncPedal();
});
elements.releaseAllButton.addEventListener('click', releaseAll);
document.getElementById('mappingPanel').addEventListener('toggle', event => {
  if (!event.target.open && captureTarget) cancelCapture();
});
elements.volumeSlider.addEventListener('input', event => {
  const value = Number(event.target.value);
  audioEngine.setVolume(value);
  elements.volumeValue.value = `${value} dB`;
  elements.volumeValue.textContent = `${value} dB`;
});
elements.themeToggle.addEventListener('click', () => {
  const isLight = document.documentElement.classList.toggle('light');
  remember(THEME_KEY, isLight ? 'light' : 'dark');
});

window.addEventListener('blur', releaseAll);
function leavePage() {
  metronome.stop();
  releaseAll();
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) leavePage();
});
window.addEventListener('pagehide', leavePage);

// One owner per pitch. Old preview timers must never silence a re-attacked note.
function stopDemoNotes() {
  previewGeneration++;
  for (const [midi, timer] of previewVoices) {
    clearTimeout(timer);
    if (!noteSources.has(midi) && !sustainedNotes.has(midi)) releaseMidi(midi);
  }
  previewVoices.clear();
  updatePianoActiveStates();
}

async function demoPracticeNotes(notes, duration) {
  const generation = previewGeneration;
  if (!audioReady && !await ensureAudio()) return false;
  if (generation !== previewGeneration) return false;
  let played = false;
  for (const { midi, velocity } of notes) {
    if (!noteSources.has(midi) && audioEngine.noteOn(midi, velocity || 0.76) === false) continue;
    played = true;
    soundingNotes.add(midi);
    clearTimeout(previewVoices.get(midi));
    const timer = setTimeout(() => {
      if (previewVoices.get(midi) !== timer) return;
      previewVoices.delete(midi);
      if (!noteSources.has(midi) && !sustainedNotes.has(midi)) releaseMidi(midi);
      updatePianoActiveStates();
    }, duration * 1000);
    previewVoices.set(midi, timer);
  }
  updatePianoActiveStates();
  return played;
}

function playChord(midis) {
  stopDemoNotes();
  return demoPracticeNotes(midis.map(midi => ({ midi })), 0.65);
}

initializeTheme();
initializeMetronome();
renderInstruments();
renderRange();
renderPiano();
renderMapping();
practice = window.PianoPractice.create({
  get baseMidi() { return BASE_MIDI + transpose; },
  isAudioReady: () => audioReady,
  prepareSound,
  minShift: MIN_OCTAVE_SHIFT,
  maxShift: MAX_OCTAVE_SHIFT,
  get minMidi() { return slotToMidi(0); },
  get maxMidi() { return slotToMidi(KEY_COUNT - 1); },
  slotToMidi,
  midiToNoteName,
  bindingForMidi: midi => {
    const slot = midi - slotToMidi(0);
    return slot >= 0 && slot < KEY_COUNT ? mapping[slot]?.label : null;
  },
  setOctaveShift: shift => setPitch(shift, transpose),
  revealNotes,
  playChord,
  stopDemoNotes,
  releaseAll,
  demoNotes: demoPracticeNotes,
});
practice.updateHighlights();
updateChordHint();
revealNotes([60, 67]);
document.getElementById('practiceToggle').addEventListener('click', event => {
  if (event.currentTarget.getAttribute('aria-pressed') !== 'true') return;
  if (!audioReady) prepareSound();
  elements.pianoScroll.scrollIntoView({ block: 'nearest' });
});
