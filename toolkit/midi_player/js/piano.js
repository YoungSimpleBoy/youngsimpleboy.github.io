const STORAGE_KEY = 'midi-player-piano-keymap-v2';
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

let mappingState = loadMapping();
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
  sustainKeyboardPressed = false;
  setSustain(false);
  updateInstrumentAvailability();
  return prepareSound();
}

function cloneDefaultMapping() {
  return DEFAULT_MAPPING.map(item => ({ ...item }));
}

function loadMapping() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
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
  localStorage.setItem(STORAGE_KEY, JSON.stringify({
    notes: mapping,
    sustain: sustainMapping,
  }));
  elements.mappingSaveStatus.textContent = message;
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
  return BASE_MIDI + slot + octaveShift * 12;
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
}

async function ensureAudio() {
  return audioReady || await prepareSound();
}

function renderPiano() {
  const whiteLayer = document.createElement('div');
  whiteLayer.className = 'white-keys';
  const blackKeys = [];
  const whiteKeyCount = Array.from({ length: KEY_COUNT }, (_, slot) =>
    slotToMidi(slot)
  ).filter(midi => !BLACK_PITCH_CLASSES.has(((midi % 12) + 12) % 12)).length;
  elements.piano.style.setProperty('--white-count', String(whiteKeyCount));
  let whiteCount = 0;

  for (let slot = 0; slot < KEY_COUNT; slot++) {
    const midi = slotToMidi(slot);
    const pitchClass = ((midi % 12) + 12) % 12;
    const isBlack = BLACK_PITCH_CLASSES.has(pitchClass);
    const key = createPianoKey(slot, midi, isBlack);

    if (isBlack) {
      key.style.setProperty('--black-left', `${whiteCount / whiteKeyCount * 100}%`);
      blackKeys.push(key);
    } else {
      whiteLayer.appendChild(key);
      whiteCount++;
    }
  }

  elements.piano.innerHTML = '';
  elements.piano.appendChild(whiteLayer);
  for (const key of blackKeys) elements.piano.appendChild(key);
  updatePianoActiveStates();
  practice?.updateHighlights();
}

function createPianoKey(slot, midi, isBlack) {
  const key = document.createElement('button');
  key.type = 'button';
  key.className = `piano-key ${isBlack ? 'black' : 'white'}`;
  key.dataset.slot = String(slot);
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
  elements.sustainMappingKey.textContent = sustainMapping?.label || '未映射';
  elements.sustainShortcut.textContent = sustainMapping?.label || '未映射';
  elements.sustainMappingKey.classList.toggle('is-empty', !sustainMapping);
  elements.sustainMappingKey.classList.toggle(
    'is-capturing',
    captureTarget?.type === 'sustain'
  );
}

function renderRange() {
  elements.octaveRange.textContent =
    `${midiToNoteName(slotToMidi(0))} – ${midiToNoteName(slotToMidi(KEY_COUNT - 1))}`;
  elements.octaveDown.disabled = octaveShift <= MIN_OCTAVE_SHIFT;
  elements.octaveUp.disabled = octaveShift >= MAX_OCTAVE_SHIFT;
}

function refreshNoteLabels() {
  renderRange();
  renderPiano();
  renderMapping();
}

function sourceForPointer(event) {
  return `pointer:${event.pointerId}`;
}

async function pressSlot(slot, source, velocity = 0.86) {
  if (sourceNotes.has(source)) return;

  const midi = slotToMidi(slot);
  sourceNotes.set(source, midi);
  if (!noteSources.has(midi)) noteSources.set(midi, new Set());
  const sources = noteSources.get(midi);
  const isFirstSource = sources.size === 0;
  sources.add(source);
  sustainedNotes.delete(midi);
  updatePianoActiveStates();
  updateNowPlaying();
  practice?.onNoteOn(midi);

  if (!isFirstSource) return;
  const session = {};
  noteSessions.set(midi, session);
  try {
    if (!await ensureAudio()) return;
    // A release, octave shift or engine switch invalidates this attack, even
    // when the same input has already pressed the same note again.
    if (noteSessions.get(midi) !== session || !noteSources.has(midi)) return;
    if (soundingNotes.has(midi)) audioEngine.noteOff(midi);
    if (audioEngine.noteOn(midi, velocity) !== false) soundingNotes.add(midi);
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
      noteSessions.delete(midi);
      if (sustainEnabled && soundingNotes.has(midi)) {
        sustainedNotes.add(midi);
      } else {
        releaseMidi(midi);
      }
    }
  }
  updatePianoActiveStates();
  updateNowPlaying();
  practice?.onNoteOff(midi);
}

function releaseMidi(midi) {
  if (soundingNotes.has(midi)) audioEngine.noteOff(midi);
  soundingNotes.delete(midi);
  sustainedNotes.delete(midi);
}

function releaseAll() {
  sourceNotes.clear();
  noteSources.clear();
  noteSessions.clear();
  sustainedNotes.clear();
  pressedCodes.clear();
  audioEngine.allNotesOff();
  soundingNotes.clear();
  updatePianoActiveStates();
  updateNowPlaying();
}

function updatePianoActiveStates() {
  document.querySelectorAll('.piano-key').forEach(key => {
    const midi = slotToMidi(Number(key.dataset.slot));
    key.classList.toggle(
      'active',
      noteSources.has(midi) || sustainedNotes.has(midi)
    );
  });
}

function updateNowPlaying() {
  const activeMidis = [...new Set([
    ...noteSources.keys(),
    ...sustainedNotes,
  ])].sort((a, b) => a - b);
  elements.nowPlaying.textContent = activeMidis.length
    ? activeMidis.map(midiToNoteName).join(' · ')
    : '—';
}

function setSustain(enabled) {
  sustainEnabled = enabled;
  elements.sustainButton.setAttribute('aria-pressed', String(enabled));
  elements.sustainState.textContent = enabled ? '开启' : '关闭';

  if (!enabled) {
    for (const midi of [...sustainedNotes]) {
      if (!noteSources.has(midi)) releaseMidi(midi);
    }
    updatePianoActiveStates();
    updateNowPlaying();
  }
}

function startCapture(target) {
  sustainKeyboardPressed = false;
  releaseAll();
  setSustain(false);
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

function changeOctave(delta) {
  const next = Math.max(
    MIN_OCTAVE_SHIFT,
    Math.min(MAX_OCTAVE_SHIFT, octaveShift + delta)
  );
  if (next === octaveShift) return;
  releaseAll();
  octaveShift = next;
  refreshNoteLabels();
}

function initializeTheme() {
  const savedTheme = localStorage.getItem(THEME_KEY);
  const prefersLight = window.matchMedia?.('(prefers-color-scheme: light)').matches;
  document.documentElement.classList.toggle('light', savedTheme ? savedTheme === 'light' : prefersLight);
}

elements.piano.addEventListener('pointerdown', event => {
  const key = event.target.closest('.piano-key');
  if (!key) return;
  event.preventDefault();
  key.blur();
  key.setPointerCapture(event.pointerId);
  pressSlot(Number(key.dataset.slot), sourceForPointer(event), 0.9);
});

for (const eventName of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  elements.piano.addEventListener(eventName, event => {
    releaseSource(sourceForPointer(event));
  });
}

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

  if (event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
  const targetTag = event.target.tagName;
  if (targetTag === 'INPUT' || targetTag === 'SELECT' || targetTag === 'TEXTAREA') return;
  // Leave native keyboard activation available for the metronome toggle.
  if (event.target === elements.metronomeToggle &&
      (event.code === 'Space' || event.code === 'Enter')) return;

  if (sustainMapping?.code === event.code) {
    event.preventDefault();
    if (event.repeat || sustainKeyboardPressed) return;
    sustainKeyboardPressed = true;
    setSustain(true);
    return;
  }

  const slot = findSlotByCode(event.code);
  if (slot < 0) return;
  event.preventDefault();
  if (event.repeat || pressedCodes.has(event.code)) return;
  pressedCodes.add(event.code);
  pressSlot(slot, `keyboard:${event.code}`);
});

document.addEventListener('keyup', event => {
  if (sustainKeyboardPressed && sustainMapping?.code === event.code) {
    event.preventDefault();
    sustainKeyboardPressed = false;
    setSustain(false);
    return;
  }
  if (!pressedCodes.has(event.code)) return;
  event.preventDefault();
  pressedCodes.delete(event.code);
  releaseSource(`keyboard:${event.code}`);
});

elements.audioEngineSelect.addEventListener('change', changeSound);
elements.instrumentSelect.addEventListener('change', changeSound);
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
  sustainKeyboardPressed = false;
  setSustain(false);
  releaseAll();
  mapping = cloneDefaultMapping();
  sustainMapping = { ...DEFAULT_SUSTAIN_MAPPING };
  saveMapping('已恢复默认键盘映射。');
  renderMapping();
  renderPiano();
});
elements.clearMappingButton.addEventListener('click', () => {
  cancelCapture();
  sustainKeyboardPressed = false;
  setSustain(false);
  releaseAll();
  mapping = new Array(KEY_COUNT).fill(null);
  sustainMapping = null;
  saveMapping('已清空全部键盘映射。');
  renderMapping();
  renderPiano();
});
elements.octaveDown.addEventListener('click', () => changeOctave(-1));
elements.octaveUp.addEventListener('click', () => changeOctave(1));
elements.sustainButton.addEventListener('click', () => setSustain(!sustainEnabled));
elements.releaseAllButton.addEventListener('click', () => {
  sustainKeyboardPressed = false;
  setSustain(false);
  releaseAll();
});
elements.volumeSlider.addEventListener('input', event => {
  const value = Number(event.target.value);
  audioEngine.setVolume(value);
  elements.volumeValue.value = `${value} dB`;
  elements.volumeValue.textContent = `${value} dB`;
});
elements.themeToggle.addEventListener('click', () => {
  const isLight = document.documentElement.classList.toggle('light');
  localStorage.setItem(THEME_KEY, isLight ? 'light' : 'dark');
});

window.addEventListener('blur', () => {
  sustainKeyboardPressed = false;
  setSustain(false);
  releaseAll();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    metronome.stop();
    sustainKeyboardPressed = false;
    setSustain(false);
    releaseAll();
  }
});
window.addEventListener('pagehide', () => metronome.stop());

async function demoPracticeNotes(notes, duration) {
  if (!await ensureAudio()) return false;
  return audioEngine.previewNotes(notes, duration);
}

initializeTheme();
initializeMetronome();
renderInstruments();
renderRange();
renderPiano();
renderMapping();
practice = window.PianoPractice.create({
  baseMidi: BASE_MIDI,
  minShift: MIN_OCTAVE_SHIFT,
  maxShift: MAX_OCTAVE_SHIFT,
  get minMidi() { return slotToMidi(0); },
  get maxMidi() { return slotToMidi(KEY_COUNT - 1); },
  slotToMidi,
  midiToNoteName,
  bindingForMidi: midi => {
    const slot = midi - BASE_MIDI - octaveShift * 12;
    return slot >= 0 && slot < KEY_COUNT ? mapping[slot]?.label : null;
  },
  setOctaveShift: shift => {
    if (shift === octaveShift) return;
    releaseAll();
    octaveShift = shift;
    refreshNoteLabels();
  },
  releaseAll,
  demoNotes: demoPracticeNotes,
});
practice.updateHighlights();
