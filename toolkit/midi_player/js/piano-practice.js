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
    };

    let midi = null;
    let raw = null;
    let groups = [];
    let index = 0;
    let running = false;
    let held = new Set();
    let matched = false;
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
      const notes = midi.tracks[trackIndex]?.notes || [];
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
      if (!groups.length || !bars.length) return { first: 0, last: Math.max(0, groups.length - 1) };
      const startTime = bars[rangeStart]?.time || 0;
      const endTime = bars[rangeEnd + 1]?.time ?? Infinity;
      let first = groups.findIndex(group => group.time >= startTime - 0.002);
      if (first < 0) first = groups.length - 1;
      let after = groups.findIndex(group => group.time >= endTime - 0.002);
      if (after < 0) after = groups.length;
      return { first, last: Math.max(first, after - 1) };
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
        .filter(line => line.isMeasure && line.time <= duration + 0.01);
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

    function selectRange(first, last = first) {
      rangeStart = Math.min(first, last);
      rangeEnd = Math.max(first, last);
      running = false;
      const bounds = rangeBounds();
      index = bounds.first;
      held.clear();
      matched = false;
      render();
    }

    function clearDemoTimers() {
      clearTimeout(demoResetTimer);
      clearTimeout(demoHighlightTimer);
      for (const timer of demoTimers) clearTimeout(timer);
      demoTimers.clear();
      demoMidis.clear();
      demoTime = null;
      ui.demo.classList.remove('is-playing');
      ui.demoRate.disabled = false;
      renderWaterfall();
      updateHighlights();
    }

    function showDemoGroup(group, duration, token) {
      clearTimeout(demoHighlightTimer);
      demoMidis = new Set(group.midis);
      demoTime = group.time;
      renderWaterfall();
      ui.notes.textContent = group.midis.map(host.midiToNoteName).join(' · ');
      ui.keys.textContent = group.midis.map(note =>
        `${host.midiToNoteName(note)}＝${host.bindingForMidi(note) || '当前音域外'}`).join('　');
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

    function fitOctave() {
      if (!ui.autoOctave.checked || !current()) return;
      const midis = targets();
      const min = Math.min(...midis);
      const max = Math.max(...midis);
      if (min >= host.minMidi && max <= host.maxMidi) return;
      const center = Math.round((min + max) / 2);
      const desired = Math.max(host.minShift, Math.min(host.maxShift,
        Math.floor((center - host.baseMidi - 18) / 12)));
      host.setOctaveShift(desired);
    }

    function updateHighlights() {
      const expected = new Set(ui.demo.classList.contains('is-playing') ? [] : targets());
      document.querySelectorAll('.piano-key').forEach(key => {
        const midiValue = host.slotToMidi(Number(key.dataset.slot));
        key.classList.toggle('practice-target', expected.has(midiValue));
        key.classList.toggle('practice-hit', matched && expected.has(midiValue));
        key.classList.toggle('practice-preview', demoMidis.has(midiValue));
      });
    }

    function renderWaterfall(bounds = rangeBounds()) {
      const svg = ui.upcoming;
      const ns = 'http://www.w3.org/2000/svg';
      svg.innerHTML = '';
      if (!current()) return;
      const viewTime = demoTime ?? current().time;
      const rangeGroups = groups.slice(bounds.first, bounds.last + 1);
      const visible = rangeGroups.filter(group =>
        group.time <= viewTime + 2.8 && group.time + (group.duration || 0.2) >= viewTime - 0.35);
      // Pitch geometry belongs to the whole selected range, never the visible
      // time window, so playback cannot resize or shift the horizontal axis.
      const rangeMidis = rangeGroups.flatMap(group => group.midis);
      if (!rangeMidis.length) return;
      const { width: pixelWidth, height: pixelHeight } = svg.getBoundingClientRect();
      const width = pixelHeight > 0 ? Math.max(320, 190 * pixelWidth / pixelHeight) : 720;
      svg.setAttribute('viewBox', `0 0 ${width} 190`);
      const minMidi = Math.max(0, Math.min(...rangeMidis) - 2);
      const maxMidi = Math.min(127, Math.max(...rangeMidis) + 2);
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

    function render() {
      const group = current();
      ui.stage.hidden = !group;
      ui.transport.hidden = !group;
      if (!group) {
        ui.progress.textContent = midi ? '此音轨没有可练习音符' : '尚未加载 MIDI';
        updateHighlights();
        return;
      }

      fitOctave();
      ui.progress.textContent = `第 ${index + 1} / ${groups.length} 组 · ${group.time.toFixed(2)} 秒`;
      ui.notes.textContent = group.midis.map(host.midiToNoteName).join(' · ');
      ui.keys.textContent = group.midis.map(note => {
        const binding = host.bindingForMidi(note);
        return `${host.midiToNoteName(note)}＝${binding || '当前音域外'}`;
      }).join('　');
      ui.feedback.textContent = matched ? '弹对了！松开按键后继续。' :
        running ? '同时按下这些音；先后顺序不限。' : '可自由试弹，点开始跟弹后检测。';
      ui.feedback.classList.toggle('is-correct', matched);
      const bounds = rangeBounds();
      ui.previous.disabled = index <= bounds.first;
      ui.next.disabled = index >= bounds.last && !ui.loop.checked;
      ui.toggle.textContent = running ? '暂停跟弹' : '开始跟弹';
      ui.toggle.setAttribute('aria-pressed', String(running));

      renderWaterfall(bounds);
      updateHighlights();
      renderRulerState();
    }

    function goTo(nextIndex) {
      if (!groups.length) return;
      demoToken++;
      clearDemoTimers();
      ui.demo.disabled = false;
      ui.demo.textContent = '试听小节';
      ui.demo.classList.remove('is-playing');
      held.clear();
      matched = false;
      const bounds = rangeBounds();
      if (nextIndex > bounds.last) {
        if (ui.loop.checked) nextIndex = bounds.first;
        else {
          index = bounds.last;
          running = false;
          ui.status.textContent = '当前练习范围完成了。可回到起点，或开启循环练习。';
          render();
          return;
        }
      }
      index = Math.max(bounds.first, nextIndex);
      render();
    }

    function loadTrack() {
      running = false;
      groups = groupTrack(selectedTrack());
      index = 0;
      held.clear();
      matched = false;
      const count = groups.reduce((sum, group) => sum + group.midis.length, 0);
      ui.status.textContent = groups.length ?
        `已提取 ${groups.length} 组、${count} 个音。同时发声的音已合并为和弦。` : '这条音轨没有音符，请选择其他音轨。';
      render();
    }

    async function loadBuffer(buffer, name) {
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
        ui.track.disabled = true;
        ui.status.textContent = `读取失败：${error.message}`;
        render();
      }
    }

    function onNoteOn(note) {
      held.add(note);
      if (!running || matched || !current()) return;
      const expected = targets();
      if (expected.every(midiValue => held.has(midiValue))) {
        matched = true;
        render();
        if (ui.autoAdvance.checked) {
          const matchedIndex = index;
          window.setTimeout(() => {
            if (running && index === matchedIndex) goTo(matchedIndex + 1);
          }, 180);
        }
      }
    }

    function onNoteOff(note) {
      held.delete(note);
      if (matched && !targets().some(target => held.has(target))) {
        matched = false;
        render();
      }
    }

    ui.upload.addEventListener('click', () => ui.file.click());
    ui.file.addEventListener('change', async () => {
      const file = ui.file.files[0];
      if (!file) return;
      ui.status.textContent = `正在读取 ${file.name}…`;
      await loadBuffer(await file.arrayBuffer(), file.name);
      ui.example.value = '';
    });
    ui.example.addEventListener('change', async () => {
      if (!ui.example.value) return;
      ui.status.textContent = '正在读取示例…';
      try {
        const response = await fetch(ui.example.value);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        await loadBuffer(await response.arrayBuffer(), ui.example.selectedOptions[0].textContent);
      } catch (error) {
        ui.status.textContent = `示例读取失败：${error.message}`;
      }
    });
    ui.track.addEventListener('change', loadTrack);
    ui.autoOctave.addEventListener('change', render);
    ui.autoAdvance.addEventListener('change', () => {
      matched = false;
      held.clear();
      render();
    });
    ui.loop.addEventListener('change', render);
    ui.toggle.addEventListener('click', () => {
      running = !running;
      held.clear();
      matched = false;
      host.releaseAll();
      render();
    });
    ui.previous.addEventListener('click', () => goTo(index - 1));
    ui.next.addEventListener('click', () => goTo(index + 1));
    ui.restart.addEventListener('click', () => goTo(rangeBounds().first));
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
      if (button && ui.ruler.contains(button)) selectRange(dragAnchor, Number(button.dataset.bar));
    });
    for (const eventName of ['pointerup', 'pointercancel']) {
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
      if (!current()) return;
      const token = ++demoToken;
      const rate = Number(ui.demoRate.value) || 1;
      const { sequence, label, startTime } = currentDemoSequence();
      if (!sequence.length) return;
      const durationFor = group =>
        Math.min(3, Math.max(sequence.length === 1 ? 0.8 : 0.15, group.duration || 0.8)) / rate;
      const totalDuration = Math.max(0.8 / rate, ...sequence.map(group =>
        (group.time - startTime) / rate + durationFor(group)));
      clearDemoTimers();
      ui.demo.disabled = true;
      ui.demoRate.disabled = true;
      ui.demo.classList.add('is-playing');
      renderWaterfall();
      updateHighlights();
      ui.demo.textContent = '准备音色…';
      ui.status.textContent = '首次试听需要加载音色，请稍候。';
      try {
        const played = await host.demoNotes(sequence[0].notes, durationFor(sequence[0]));
        if (token !== demoToken) return;
        if (!played) {
          ui.demo.classList.remove('is-playing');
          ui.demoRate.disabled = false;
          render();
          ui.status.textContent = '试听未能发声，请展开演奏设置检查音量，或重新选择音色。';
          return;
        }
        showDemoGroup(sequence[0], durationFor(sequence[0]), token);
        for (const group of sequence.slice(1)) {
          const timer = window.setTimeout(async () => {
            demoTimers.delete(timer);
            if (token !== demoToken) return;
            const groupPlayed = await host.demoNotes(group.notes, durationFor(group));
            if (token === demoToken && groupPlayed) showDemoGroup(group, durationFor(group), token);
          }, Math.max(0, (group.time - startTime) * 1000 / rate));
          demoTimers.add(timer);
        }
        ui.demo.textContent = '正在试听…';
        ui.status.textContent = `正在试听${label} · ×${rate} · 共 ${sequence.length} 组音符。`;
        demoResetTimer = window.setTimeout(() => {
          if (token !== demoToken) return;
          ui.demo.textContent = '试听小节';
          ui.demo.classList.remove('is-playing');
          ui.demoRate.disabled = false;
          demoMidis.clear();
          render();
          ui.status.textContent = `试听完成：${label} · ×${rate}。黄色目标已恢复。`;
        }, totalDuration * 1000);
      } catch (error) {
        ui.demo.classList.remove('is-playing');
        ui.demoRate.disabled = false;
        render();
        ui.status.textContent = `试听失败：${error.message}`;
      } finally {
        if (token === demoToken) ui.demo.disabled = false;
        if (!ui.demo.classList.contains('is-playing')) ui.demo.textContent = '试听小节';
      }
    });

    render();
    return { onNoteOn, onNoteOff, updateHighlights, stopDemo: () => { demoToken++; } };
  }

  global.PianoPractice = Object.freeze({ create });
})(window);
