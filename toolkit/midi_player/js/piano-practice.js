(function createPianoPractice(global) {
  'use strict';

  function create(host) {
    const $ = id => document.getElementById(id);
    const ui = {
      file: $('practiceFile'), upload: $('practiceUpload'), example: $('practiceExample'),
      track: $('practiceTrack'), autoOctave: $('practiceAutoOctave'), stage: $('practiceStage'),
      transport: $('practiceTransport'), notes: $('practiceNotes'), keys: $('practiceKeys'),
      feedback: $('practiceFeedback'), upcoming: $('practiceUpcoming'), progress: $('practiceProgress'),
      previous: $('practicePrevious'), toggle: $('practiceToggle'), next: $('practiceNext'),
      demo: $('practiceDemo'), restart: $('practiceRestart'), autoAdvance: $('practiceAutoAdvance'),
      loop: $('practiceLoop'), status: $('practiceStatus'), range: $('practiceRange'),
      rangeLabel: $('practiceRangeLabel'), rangeAll: $('practiceRangeAll'),
      ruler: $('practiceRuler'), rulerScroll: $('practiceRulerScroll'),
      demoRate: $('practiceDemoRate'), demoRateValue: $('practiceDemoRateValue'),
      clear: $('practiceClear'), chordMode: $('chordMode'), playChord: $('playChordButton'),
      targetStrip: $('targetStrip'), chordName: $('chordName'),
    };

    let midi = null;
    let raw = null;
    let groups = [];
    let index = 0;
    let running = false;
    let held = new Set();
    let matched = false;
    let finished = false;
    const attacked = new Set();
    const collected = new Set();
    const carried = new Set();
    let completionKind = '';
    let lastResult = '';
    let lastWrong = null;
    let stats = { manual: 0, step: 0, assist: 0 };
    let loadToken = 0;
    let loading = false;
    let demoActive = false;
    const CHORD_MODE_KEY = 'midi-player-piano-chord-mode-v1';
    let chordMode = 'step';
    try {
      const saved = localStorage.getItem(CHORD_MODE_KEY);
      if (['strict', 'step', 'assist'].includes(saved)) chordMode = saved;
    } catch (_) {}
    ui.chordMode.value = chordMode;
    let demoToken = 0;
    let demoResetTimer = null;
    let demoHighlightTimer = null;
    let demoTimers = new Set();
    let demoMidis = new Set();
    let demoTime = null;
    let bars = [];
    let rangeStart = 0;
    let rangeEnd = 0;
    let dragAnchor = null;
    let boundsCache = null;

    function current() {
      return groups[index] || null;
    }

    function targets() {
      return current()?.midis || [];
    }

    function selectedTrack() {
      return Number(ui.track.value);
    }

    function groupTrack(trackIndex) {
      const notes = [...(midi?.tracks[trackIndex]?.notes || [])]
        .filter(note => Number.isInteger(note.midi) && note.midi >= 0 && note.midi <= 127)
        .sort((a, b) => a.time - b.time || a.midi - b.midi);
      const result = [];
      for (const note of notes) {
        let group = result[result.length - 1];
        if (!group || Math.abs(group.time - note.time) > 0.001) {
          group = { time: note.time, notes: [], midis: [] };
          result.push(group);
        }
        if (!group.midis.includes(note.midi)) {
          group.notes.push(note);
          group.midis.push(note.midi);
        }
        group.duration = Math.max(group.duration || 0, note.time + note.duration - group.time);
      }
      return result;
    }

    function rangeBounds() {
      if (boundsCache?.groups === groups && boundsCache.bars === bars &&
          boundsCache.start === rangeStart && boundsCache.end === rangeEnd) return boundsCache.bounds;
      const cache = bounds => {
        boundsCache = { groups, bars, start: rangeStart, end: rangeEnd, bounds };
        return bounds;
      };
      if (!groups.length) return cache({ first: -1, last: -1 });
      const startTime = bars[rangeStart]?.time || 0;
      const endTime = bars[rangeEnd + 1]?.time ?? Infinity;
      const first = groups.findIndex(group =>
        group.time >= startTime - 0.002 && group.time < endTime - 0.002);
      if (first < 0) return cache({ first: -1, last: -1 });
      let after = groups.findIndex((group, position) => position >= first && group.time >= endTime - 0.002);
      if (after < 0) after = groups.length;
      return cache({ first, last: after - 1 });
    }

    function renderRulerState() {
      const isFull = rangeStart === 0 && rangeEnd === bars.length - 1;
      ui.rangeLabel.textContent = isFull ? `全曲 · ${bars.length} 小节` :
        rangeStart === rangeEnd ? `第 ${rangeStart + 1} 小节` :
          `第 ${rangeStart + 1}–${rangeEnd + 1} 小节`;
      ui.rangeAll.disabled = isFull;
      let currentBar = -1;
      if (current()) {
        currentBar = bars.reduce((found, bar, barIndex) =>
          bar.time <= current().time + 0.002 ? barIndex : found, -1);
      }
      Array.from(ui.ruler.children).forEach((button, barIndex) => {
        const selected = barIndex >= rangeStart && barIndex <= rangeEnd;
        button.classList.toggle('is-selected', selected && !isFull);
        button.classList.toggle('is-current', barIndex === currentBar);
        button.setAttribute('aria-pressed', String(selected));
      });
    }

    function buildRuler() {
      const duration = midi?.duration || 0;
      bars = global.MidiPlayerCore.parseMidiGrid(midi)
        .filter(line => line.isMeasure && line.time < duration - 0.002);
      if (!bars.length) bars = [{ time: 0 }];
      rangeStart = 0;
      rangeEnd = bars.length - 1;
      ui.ruler.innerHTML = '';
      bars.forEach((bar, barIndex) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.bar = String(barIndex);
        button.textContent = String(barIndex + 1);
        button.setAttribute('aria-label', `第 ${barIndex + 1} 小节`);
        ui.ruler.appendChild(button);
      });
      ui.range.hidden = false;
      renderRulerState();
    }

    function clearStep() {
      attacked.clear();
      collected.clear();
      lastWrong = null;
      matched = false;
      completionKind = '';
    }

    function resetHeld() {
      held.clear();
      carried.clear();
      clearStep();
      updateFeedback();
    }

    function selectRange(first, last = first) {
      stopDemo(false);
      rangeStart = Math.max(0, Math.min(first, last, bars.length - 1));
      rangeEnd = Math.max(rangeStart, Math.min(Math.max(first, last), bars.length - 1));
      running = false;
      finished = false;
      index = rangeBounds().first;
      carried.clear();
      clearStep();
      lastResult = '';
      stats = { manual: 0, step: 0, assist: 0 };
      prepareGroup();
      render();
      ui.status.textContent = index < 0 ? '所选小节没有此音轨的音符，请改选小节或音轨。' :
        '已选择' + ui.rangeLabel.textContent + '，点「开始跟弹」练习这一段。';
    }

    function stopDemo(shouldRender = true) {
      const wasActive = demoActive;
      if (!wasActive && shouldRender) return;
      demoToken++;
      clearTimeout(demoResetTimer);
      clearTimeout(demoHighlightTimer);
      for (const timer of demoTimers) clearTimeout(timer);
      demoTimers.clear();
      demoResetTimer = null;
      demoHighlightTimer = null;
      demoMidis.clear();
      demoTime = null;
      demoActive = false;
      if (wasActive) host.stopDemoNotes?.();
      if (wasActive && shouldRender) ui.status.textContent = '已停止试听。';
      ui.demo.classList.remove('is-playing');
      ui.demo.disabled = false;
      ui.demo.textContent = '试听小节';
      ui.demoRate.disabled = false;
      if (shouldRender && wasActive) render();
    }

    function showDemoGroup(group, duration, token) {
      clearTimeout(demoHighlightTimer);
      demoMidis = new Set(group.midis);
      demoTime = group.time;
      renderWaterfall();
      showTarget(group.midis);
      ui.keys.textContent = group.midis.map(note =>
        describeNote(note)).join('　');
      ui.feedback.textContent = '试听中 · 蓝色琴键与声音同步';
      updateHighlights();
      demoHighlightTimer = window.setTimeout(() => {
        if (token !== demoToken) return;
        demoMidis.clear();
        demoTime = null;
        renderWaterfall();
        updateHighlights();
      }, Math.max(0.35, duration) * 1000);
    }

    function currentDemoSequence() {
      const isFull = rangeStart === 0 && rangeEnd === bars.length - 1;
      let firstBar = rangeStart;
      let lastBar = rangeEnd;
      if (isFull && current()) {
        firstBar = bars.reduce((found, bar, barIndex) =>
          bar.time <= current().time + 0.002 ? barIndex : found, 0);
        lastBar = firstBar;
      }
      const startTime = bars[firstBar]?.time || 0;
      const endTime = bars[lastBar + 1]?.time ?? Infinity;
      const sequence = groups.filter(group =>
        group.time >= startTime - 0.002 && group.time < endTime - 0.002);
      const label = isFull ? `第 ${firstBar + 1} 小节` :
        firstBar === lastBar ? `第 ${firstBar + 1} 小节` : `第 ${firstBar + 1}–${lastBar + 1} 小节`;
      return { sequence, label, startTime: sequence[0]?.time || startTime };
    }

    function fittingShifts() {
      if (!current()) return [];
      const min = Math.min(...targets());
      const max = Math.max(...targets());
      const width = host.maxMidi - host.minMidi;
      const shifts = [];
      for (let shift = host.minShift; shift <= host.maxShift; shift++) {
        const low = host.baseMidi + shift * 12;
        if (low <= min && low + width >= max) shifts.push(shift);
      }
      return shifts;
    }

    function fitOctave() {
      if (!ui.autoOctave.checked || !current()) return;
      const currentShift = Math.round((host.minMidi - host.baseMidi) / 12);
      const shifts = fittingShifts().sort((a, b) => Math.abs(a - currentShift) - Math.abs(b - currentShift));
      if (shifts.length && shifts[0] !== currentShift) host.setOctaveShift(shifts[0]);
    }

    function prepareGroup() {
      fitOctave();
      if (current()) host.revealNotes?.(targets());
    }

    function describeNote(note) {
      const name = host.midiToNoteName(note);
      if (note < host.minMidi || note > host.maxMidi) return `${name}（音域外）`;
      const binding = host.bindingForMidi(note);
      return binding ? `${name}［${binding}］` : `${name}（未映射，可点琴键）`;
    }

    function bindingHint() {
      const outside = targets().filter(note => note < host.minMidi || note > host.maxMidi);
      const unmapped = targets().filter(note => note >= host.minMidi && note <= host.maxMidi && !host.bindingForMidi(note));
      const messages = [];
      if (outside.length) {
        messages.push(fittingShifts().length
          ? `音域外：${outside.map(host.midiToNoteName).join('、')}，请调音域或启用自动音域。`
          : '当前键盘范围无法同时覆盖目标；可用分步模式逐音切换音域，或调整移调、选择其他音轨。');
      }
      if (unmapped.length) messages.push(`未映射：${unmapped.map(host.midiToNoteName).join('、')}，可点击琴键或设置键位。`);
      return messages.join(' ');
    }

    function extraNotes() {
      const expected = new Set(targets());
      return [...held].filter(note => !expected.has(note) && !carried.has(note));
    }

    function isStepChord() {
      return chordMode === 'step' && targets().length > 1;
    }

    function updateHighlights() {
      const expected = new Set(demoActive ? [] : targets());
      const wrong = new Set(running && !demoActive ? extraNotes() : []);
      if (running && lastWrong !== null && !matched) wrong.add(lastWrong);
      document.querySelectorAll('.piano-key').forEach(key => {
        const midiValue = host.slotToMidi(Number(key.dataset.slot));
        key.classList.toggle('practice-target', expected.has(midiValue));
        key.classList.toggle('practice-hit', expected.has(midiValue) &&
          (matched || (isStepChord() ? collected.has(midiValue) : held.has(midiValue) && attacked.has(midiValue))));
        key.classList.toggle('practice-wrong', wrong.has(midiValue));
        key.classList.toggle('practice-preview', demoMidis.has(midiValue));
      });
    }

    function renderWaterfall(bounds = rangeBounds()) {
      const svg = ui.upcoming;
      const ns = 'http://www.w3.org/2000/svg';
      svg.innerHTML = '';
      if (!current()) return;
      const viewTime = demoTime ?? current().time;
      if (!boundsCache.geometry) {
        const rangeGroups = groups.slice(bounds.first, bounds.last + 1);
        let min = 127;
        let max = 0;
        for (const group of rangeGroups) {
          for (const note of group.midis) {
            min = Math.min(min, note);
            max = Math.max(max, note);
          }
        }
        boundsCache.geometry = { rangeGroups, min, max };
      }
      const { rangeGroups, min, max } = boundsCache.geometry;
      const visible = rangeGroups.filter(group =>
        group.time <= viewTime + 2.8 && group.time + (group.duration || 0.2) >= viewTime - 0.35);
      // Pitch geometry belongs to the whole selected range, never the visible
      // time window, so playback cannot resize or shift the horizontal axis.
      if (!rangeGroups.length) return;
      const { width: pixelWidth, height: pixelHeight } = svg.getBoundingClientRect();
      const width = pixelHeight > 0 ? Math.max(320, 190 * pixelWidth / pixelHeight) : 720;
      svg.setAttribute('viewBox', `0 0 ${width} 190`);
      const minMidi = Math.max(0, min - 2);
      const maxMidi = Math.min(127, max + 2);
      const laneWidth = (width - 24) / (maxMidi - minMidi + 1);
      const baseline = 158;
      const pixelsPerSecond = 58;
      const make = (tag, attributes = {}) => {
        const node = document.createElementNS(ns, tag);
        Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, String(value)));
        return node;
      };

      svg.appendChild(make('rect', { x: 0, y: 0, width, height: 190, class: 'waterfall-background' }));
      for (let midiValue = minMidi; midiValue <= maxMidi; midiValue++) {
        const x = 12 + (midiValue - minMidi) * laneWidth;
        const isBlack = [1, 3, 6, 8, 10].includes(midiValue % 12);
        svg.appendChild(make('rect', {
          x, y: 0, width: laneWidth, height: baseline,
          class: isBlack ? 'waterfall-black-lane' : 'waterfall-white-lane',
        }));
        svg.appendChild(make('line', {
          x1: x, x2: x, y1: 0, y2: baseline,
          class: midiValue % 12 === 0 ? 'waterfall-octave-grid' : 'waterfall-pitch-grid',
        }));
        if (midiValue % 12 === 0) {
          const label = make('text', { x: x + laneWidth / 2, y: baseline + 18, class: 'waterfall-key-label' });
          label.textContent = host.midiToNoteName(midiValue);
          svg.appendChild(label);
        }
      }

      bars.forEach((bar, barIndex) => {
        const y = baseline - (bar.time - viewTime) * pixelsPerSecond;
        if (y < 0 || y > baseline) return;
        svg.appendChild(make('line', { x1: 12, x2: width - 12, y1: y, y2: y, class: 'waterfall-measure-line' }));
        const label = make('text', { x: 18, y: Math.max(11, y - 5), class: 'waterfall-measure-label' });
        label.textContent = `第 ${barIndex + 1} 小节`;
        svg.appendChild(label);
      });

      for (const item of visible) {
        const duration = Math.max(0.08, item.duration || 0.2);
        const height = Math.max(9, duration * pixelsPerSecond);
        const y = baseline - (item.time - viewTime) * pixelsPerSecond - height;
        const fade = Math.max(0.2, Math.min(1, (y + height) / 42));
        for (const midiValue of item.midis) {
          const noteWidth = Math.max(7, Math.min(18, laneWidth * 0.68));
          const center = 12 + (midiValue - minMidi + 0.5) * laneWidth;
          const isPreview = demoMidis.has(midiValue) && Math.abs((demoTime ?? -1) - item.time) < 0.002;
          const isCurrent = !ui.demo.classList.contains('is-playing') && item.time === current().time;
          const isBlack = [1, 3, 6, 8, 10].includes(midiValue % 12);
          const rect = make('rect', {
            x: center - noteWidth / 2, y, width: noteWidth, height, rx: Math.min(5, height / 3),
            opacity: fade,
            class: `waterfall-note ${isBlack ? 'is-black-key' : 'is-white-key'} ${isCurrent ? 'is-current' : ''} ${isPreview ? 'is-preview' : ''}`,
          });
          rect.appendChild(make('title')).textContent =
            `${host.midiToNoteName(midiValue)} · ${item.time.toFixed(2)} 秒`;
          svg.appendChild(rect);
          if ((isCurrent || isPreview) && height >= 13) {
            const label = make('text', { x: center, y: y + height / 2 + 3, class: 'waterfall-note-label' });
            label.textContent = host.midiToNoteName(midiValue);
            svg.appendChild(label);
          }
        }
      }
      svg.appendChild(make('line', { x1: 8, x2: width - 8, y1: baseline + 1, y2: baseline + 1, class: 'waterfall-now-glow' }));
      svg.appendChild(make('line', { x1: 8, x2: width - 8, y1: baseline + 1, y2: baseline + 1, class: 'waterfall-now-line' }));
    }

    // Only name unambiguous major/minor triads, including octave doublings.
    function showTarget(midis) {
      ui.notes.textContent = midis.map(host.midiToNoteName).join(' · ');
      ui.chordName.textContent = '';
      const pitches = new Set(midis.map(note => note % 12));
      if (pitches.size !== 3) return;
      for (const root of pitches) {
        const major = pitches.has((root + 4) % 12);
        if (!pitches.has((root + 7) % 12) || (!major && !pitches.has((root + 3) % 12))) continue;
        const name = host.midiToNoteName(root + 60).slice(0, -1);
        const bass = Math.min(...midis) % 12;
        const inversion = bass !== root ? '/' + host.midiToNoteName(bass + 60).slice(0, -1) : '';
        ui.chordName.textContent = name + (major ? '' : 'm') + inversion + (major ? ' · 大三和弦' : ' · 小三和弦');
        break;
      }
    }

    function feedbackText() {
      if (finished) return `本段完成。${statsText()} 可重新开始。`;
      if (matched) return `${completionKind}，点击「下一组」继续。`;
      if (!running) return '可自由试弹，点「开始跟弹」后检测。';
      const extra = extraNotes();
      const missing = targets().filter(note => isStepChord()
        ? !collected.has(note) : !held.has(note) || !attacked.has(note));
      const parts = [];
      if (lastResult) parts.push(lastResult);
      if (extra.length) parts.push(`松开错音：${extra.map(describeNote).join('、')}。`);
      else if (lastWrong !== null) parts.push(`刚才弹了 ${describeNote(lastWrong)}。`);
      if (missing.length && (extra.length || lastWrong !== null || missing.length < targets().length)) {
        parts.push(`还差：${missing.map(describeNote).join('、')}。`);
      }
      if (isStepChord()) parts.push(`分步 ${collected.size}/${targets().length}`);
      else if (chordMode === 'assist' && targets().length > 1) {
        const shortcut = $('chordShortcut')?.textContent?.trim();
        parts.push(`辅助和弦${shortcut ? `［${shortcut}］` : ''}`);
      }
      const repeat = missing.filter(note => held.has(note));
      if (repeat.length) parts.push(`重复音请重按：${repeat.map(host.midiToNoteName).join('、')}。`);
      if (!parts.length) parts.push(targets().length > 1 ? '请同时按住金色琴键。' : '请弹金色琴键。');
      return parts.join(' ');
    }

    function statsText() {
      return `手动 ${stats.manual} 组 · 分步 ${stats.step} 组 · 辅助 ${stats.assist} 组。`;
    }

    function updateFeedback() {
      const group = current();
      ui.clear.disabled = !midi && !loading;
      ui.playChord.hidden = chordMode !== 'assist' || !group || targets().length < 2;
      ui.playChord.disabled = !running || matched || demoActive;
      ui.toggle.textContent = running ? '暂停跟弹' : finished ? '重新开始' : '开始跟弹';
      ui.toggle.setAttribute('aria-pressed', String(running));
      if (group) {
        ui.feedback.textContent = demoActive ? '试听中，点击「停止试听」或手动弹琴可停止。'
          : `${feedbackText()} ${bindingHint()}`.trim();
        ui.feedback.classList.toggle('is-correct', matched || finished);
        ui.feedback.classList.toggle('is-wrong', running && !matched && (lastWrong !== null || extraNotes().length > 0));
        const bounds = rangeBounds();
        ui.previous.disabled = index <= bounds.first;
        ui.next.disabled = index >= bounds.last && !ui.loop.checked;
      }
      updateHighlights();
    }

    function render() {
      const group = current();
      ui.stage.hidden = !group;
      ui.targetStrip.hidden = !group;
      ui.transport.hidden = !group;
      updateFeedback();
      if (!group) {
        ui.progress.textContent = midi ? '所选范围没有可练习音符' : '尚未加载 MIDI';
        ui.notes.textContent = '';
        ui.keys.textContent = '';
        ui.feedback.textContent = '';
        ui.upcoming.innerHTML = '';
        if (bars.length) renderRulerState();
        return;
      }

      ui.progress.textContent = `第 ${index + 1} / ${groups.length} 组 · ${group.time.toFixed(2)} 秒`;
      showTarget(group.midis);
      ui.keys.textContent = group.midis.map(describeNote).join('　');
      const bounds = rangeBounds();
      renderWaterfall(bounds);
      renderRulerState();
    }

    function refreshBindings() {
      // Manual range/transposition changes must never snap back to auto range.
      const midis = demoActive && demoTime !== null ? [...demoMidis] : targets();
      showTarget(midis);
      ui.keys.textContent = midis.map(describeNote).join('　');
      updateFeedback();
    }

    function goTo(nextIndex, carryPrevious = false) {
      const bounds = rangeBounds();
      if (bounds.first < 0) return;
      if (carryPrevious) {
        for (const note of targets()) if (held.has(note)) carried.add(note);
      } else carried.clear();
      stopDemo(false);
      if (nextIndex > bounds.last) {
        if (ui.loop.checked) nextIndex = bounds.first;
        else {
          index = bounds.last;
          running = false;
          finished = true;
          ui.status.textContent = `当前练习范围完成。${statsText()}`;
          render();
          return;
        }
      }
      index = Math.max(bounds.first, Math.min(bounds.last, nextIndex));
      finished = false;
      clearStep();
      prepareGroup();
      render();
    }

    function loadTrack() {
      stopDemo(false);
      running = false;
      finished = false;
      groups = groupTrack(selectedTrack());
      index = rangeBounds().first;
      carried.clear();
      clearStep();
      lastResult = '';
      stats = { manual: 0, step: 0, assist: 0 };
      const count = groups.reduce((sum, group) => sum + group.midis.length, 0);
      ui.status.textContent = index >= 0
        ? `已提取 ${groups.length} 组、${count} 个音。请选择和弦练法，然后开始跟弹。`
        : '此范围没有音符，请选择其他小节或音轨。';
      prepareGroup();
      render();
    }

    async function loadBuffer(buffer, name) {
      loading = false;
      try {
        if (!global.Midi) throw new Error('MIDI 解析器未加载，请检查网络后刷新');
        midi = new global.Midi(buffer);
        raw = buffer.slice(0);
        const tracks = global.MidiPlayerCore.getOrderedPlayableTracks(midi,
          global.MidiPlayerCore.createMidiTrackOrder(midi, raw));
        ui.track.innerHTML = '';
        tracks.forEach(({ track, index: trackIndex }) => {
          const option = document.createElement('option');
          option.value = String(trackIndex);
          const instrument = global.MidiPlayerCore.getInstrumentNameFromTrack(track, midi);
          option.textContent = `音轨 ${trackIndex + 1} · ${track.name || instrument || '未命名'} · ${track.notes.length} 音`;
          ui.track.appendChild(option);
        });
        ui.track.disabled = tracks.length === 0;
        ui.status.textContent = `${name} · ${midi.header.tempos[0]?.bpm?.toFixed(0) || 120} BPM · 请选择要练的音轨`;
        buildRuler();
        loadTrack();
      } catch (error) {
        midi = null;
        groups = [];
        index = -1;
        bars = [];
        ui.range.hidden = true;
        ui.ruler.innerHTML = '';
        ui.track.innerHTML = '';
        ui.track.disabled = true;
        ui.status.textContent = `读取失败：${error.message}`;
        render();
      }
    }

    function soundChord(midis) {
      try {
        Promise.resolve(host.playChord(midis)).catch(error => {
          ui.status.textContent = `和弦发声失败：${error.message}`;
        });
      } catch (error) {
        ui.status.textContent = `和弦发声失败：${error.message}`;
      }
    }

    function complete(kind) {
      if (matched || !running) return;
      matched = true;
      stats[kind]++;
      completionKind = kind === 'step' ? '分步完成'
        : kind === 'assist' ? '辅助完成' : '手动弹对';
      lastResult = `上一组${completionKind}。`;
      ui.status.textContent = statsText();
      if (ui.autoAdvance.checked || (index === rangeBounds().last && !ui.loop.checked)) goTo(index + 1, true);
      else updateFeedback();
    }

    function evaluate() {
      if (!running || matched || !current()) {
        updateFeedback();
        return;
      }
      const expected = targets();
      const exact = extraNotes().length === 0;
      const done = isStepChord()
        ? expected.every(note => collected.has(note))
        : expected.every(note => held.has(note) && attacked.has(note));
      if (exact && done) {
        if (isStepChord()) {
          soundChord([...expected]);
          complete('step');
        } else complete('manual');
      } else updateFeedback();
    }

    function onNoteOn(note) {
      if (held.has(note)) return;
      if (demoActive) stopDemo();
      held.add(note);
      carried.delete(note);
      if (running && !matched) {
        attacked.add(note);
        lastWrong = targets().includes(note) ? null : note;
        if (isStepChord() && targets().includes(note)) collected.add(note);
      }
      lastResult = '';
      evaluate();
    }

    function onNoteOff(note) {
      held.delete(note);
      carried.delete(note);
      evaluate();
    }

    function playTargetChord() {
      if (chordMode !== 'assist' || !running || matched || targets().length < 2) return false;
      if (host.isAudioReady && !host.isAudioReady()) {
        ui.feedback.textContent = '正在准备音色，请就绪后再弹和弦。';
        host.prepareSound();
        return true;
      }
      stopDemo(false);
      soundChord([...targets()]);
      complete('assist');
      return true;
    }

    function clearPractice() {
      loadToken++;
      loading = false;
      stopDemo(false);
      running = false;
      finished = false;
      midi = null;
      raw = null;
      groups = [];
      index = -1;
      bars = [];
      rangeStart = rangeEnd = 0;
      dragAnchor = null;
      held.clear();
      carried.clear();
      clearStep();
      lastResult = '';
      stats = { manual: 0, step: 0, assist: 0 };
      host.releaseAll();
      ui.file.value = '';
      ui.example.value = '';
      ui.track.innerHTML = '';
      ui.track.disabled = true;
      ui.ruler.innerHTML = '';
      ui.range.hidden = true;
      ui.status.textContent = '已退出练习，可以自由演奏或加载另一首 MIDI。';
      render();
    }

    ui.upload.addEventListener('click', () => ui.file.click());
    ui.file.addEventListener('change', async () => {
      const file = ui.file.files[0];
      if (!file) return;
      const token = ++loadToken;
      stopDemo(false);
      running = false;
      loading = true;
      render();
      ui.status.textContent = `正在读取 ${file.name}…`;
      try {
        const buffer = await file.arrayBuffer();
        if (token !== loadToken) return;
        await loadBuffer(buffer, file.name);
        ui.example.value = '';
      } catch (error) {
        if (token === loadToken) {
          loading = false;
          render();
          ui.status.textContent = `读取失败：${error.message}`;
        }
      }
    });
    ui.example.addEventListener('change', async () => {
      if (!ui.example.value) return;
      const token = ++loadToken;
      const url = ui.example.value;
      const name = ui.example.selectedOptions[0].textContent;
      stopDemo(false);
      running = false;
      loading = true;
      render();
      ui.status.textContent = '正在读取示例…';
      try {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const buffer = await response.arrayBuffer();
        if (token === loadToken) await loadBuffer(buffer, name);
      } catch (error) {
        if (token === loadToken) {
          loading = false;
          render();
          ui.status.textContent = `示例读取失败：${error.message}`;
        }
      }
    });
    ui.track.addEventListener('change', loadTrack);
    ui.autoOctave.addEventListener('change', () => {
      prepareGroup();
      render();
    });
    ui.autoAdvance.addEventListener('change', () => {
      if (matched && running && ui.autoAdvance.checked) goTo(index + 1, true);
      else updateFeedback();
    });
    ui.chordMode.addEventListener('change', () => {
      chordMode = ['strict', 'step', 'assist'].includes(ui.chordMode.value) ? ui.chordMode.value : 'step';
      ui.chordMode.value = chordMode;
      try { localStorage.setItem(CHORD_MODE_KEY, chordMode); } catch (_) {}
      const wasDemoActive = demoActive;
      stopDemo(false);
      carried.clear();
      clearStep();
      lastResult = '';
      if (wasDemoActive) render();
      else updateFeedback();
    });
    ui.playChord.addEventListener('click', playTargetChord);
    ui.clear.addEventListener('click', clearPractice);
    ui.loop.addEventListener('change', updateFeedback);
    ui.toggle.addEventListener('click', () => {
      if (!current()) return;
      stopDemo(false);
      if (finished) {
        index = rangeBounds().first;
        stats = { manual: 0, step: 0, assist: 0 };
        finished = false;
      }
      running = !running;
      held.clear();
      carried.clear();
      clearStep();
      lastResult = '';
      host.releaseAll();
      if (running) {
        prepareGroup();
        ui.status.textContent = statsText();
      }
      render();
    });
    ui.previous.addEventListener('click', () => goTo(index - 1));
    ui.next.addEventListener('click', () => goTo(index + 1, matched));
    ui.restart.addEventListener('click', () => {
      stats = { manual: 0, step: 0, assist: 0 };
      lastResult = '';
      host.releaseAll();
      ui.status.textContent = statsText();
      goTo(rangeBounds().first);
    });
    ui.rangeAll.addEventListener('click', () => selectRange(0, bars.length - 1));
    ui.ruler.addEventListener('pointerdown', event => {
      const button = event.target.closest('button[data-bar]');
      if (!button) return;
      event.preventDefault();
      dragAnchor = Number(button.dataset.bar);
      selectRange(dragAnchor);
      ui.ruler.setPointerCapture(event.pointerId);
    });
    ui.ruler.addEventListener('pointermove', event => {
      if (dragAnchor === null) return;
      const button = document.elementFromPoint(event.clientX, event.clientY)?.closest('button[data-bar]');
      if (button && ui.ruler.contains(button)) {
        const end = Number(button.dataset.bar);
        if (rangeStart !== Math.min(dragAnchor, end) || rangeEnd !== Math.max(dragAnchor, end)) {
          selectRange(dragAnchor, end);
        }
      }
    });
    for (const eventName of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      ui.ruler.addEventListener(eventName, () => { dragAnchor = null; });
    }
    ui.ruler.addEventListener('keydown', event => {
      const button = event.target.closest('button[data-bar]');
      if (!button || !['Enter', ' '].includes(event.key)) return;
      event.preventDefault();
      selectRange(Number(button.dataset.bar));
    });
    ui.demoRate.addEventListener('input', () => {
      const rate = Number(ui.demoRate.value) || 1;
      ui.demoRateValue.textContent = `×${Number.isInteger(rate) ? rate.toFixed(1) : rate}`;
    });
    ui.demo.addEventListener('click', async () => {
      if (demoActive) {
        stopDemo();
        ui.status.textContent = '已停止试听。';
        return;
      }
      if (!current()) return;
      stopDemo(false);
      running = false;
      held.clear();
      carried.clear();
      clearStep();
      host.releaseAll();
      const token = demoToken;
      const rate = Math.max(0.1, Number(ui.demoRate.value) || 1);
      const { sequence, label, startTime } = currentDemoSequence();
      if (!sequence.length) return;
      const durationFor = group =>
        Math.min(3, Math.max(sequence.length === 1 ? 0.8 : 0.15, group.duration || 0.8)) / rate;
      const totalDuration = Math.max(0.8 / rate, ...sequence.map(group =>
        (group.time - startTime) / rate + durationFor(group)));
      demoActive = true;
      ui.demo.disabled = false;
      ui.demoRate.disabled = true;
      ui.demo.classList.add('is-playing');
      ui.demo.textContent = '停止试听';
      render();
      ui.status.textContent = '正在准备试听音色，随时可点击停止。';
      const failed = error => {
        if (token !== demoToken) return;
        stopDemo();
        ui.status.textContent = `试听失败：${error.message}`;
      };
      try {
        const played = await host.demoNotes(sequence[0].notes, durationFor(sequence[0]));
        if (token !== demoToken) return;
        if (!played) throw new Error('未能发声，请检查音量或重新选择音色');
        showDemoGroup(sequence[0], durationFor(sequence[0]), token);
        for (const group of sequence.slice(1)) {
          const timer = window.setTimeout(async () => {
            demoTimers.delete(timer);
            if (token !== demoToken) return;
            try {
              const groupPlayed = await host.demoNotes(group.notes, durationFor(group));
              if (token === demoToken && groupPlayed) showDemoGroup(group, durationFor(group), token);
            } catch (error) { failed(error); }
          }, Math.max(0, (group.time - startTime) * 1000 / rate));
          demoTimers.add(timer);
        }
        ui.status.textContent = `正在试听${label} · ×${rate} · 共 ${sequence.length} 组音符。`;
        demoResetTimer = window.setTimeout(() => {
          if (token !== demoToken) return;
          stopDemo();
          ui.status.textContent = `试听完成：${label} · ×${rate}。`;
        }, totalDuration * 1000);
      } catch (error) { failed(error); }
    });

    render();
    return { onNoteOn, onNoteOff, updateHighlights, stopDemo, resetHeld, refreshBindings, playTargetChord };
  }

  global.PianoPractice = Object.freeze({ create });
})(window);
