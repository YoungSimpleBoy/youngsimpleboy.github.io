(function initMetronome(global) {
    'use strict';

    const LOOKAHEAD_MS = 25;
    const SCHEDULE_AHEAD_SECONDS = 0.1;
    const START_DELAY_SECONDS = 0.03;
    const CLICK_DURATION_SECONDS = 0.055;

    function normalize(value, min, max, fallback, integer = false) {
        const number = Number(value);
        if (!Number.isFinite(number)) return fallback;
        const bounded = Math.max(min, Math.min(max, number));
        return integer ? Math.round(bounded) : bounded;
    }

    function create(options = {}) {
        let bpm = normalize(options.bpm ?? 120, 30, 240, 120, true);
        let beatsPerBar = normalize(options.beatsPerBar ?? 4, 1, 8, 4, true);
        let volume = normalize(options.volume ?? 0.5, 0, 1, 0.5);
        let context = null;
        let output = null;
        let running = false;
        let disposed = false;
        let generation = 0;
        let startPromise = null;
        let disposePromise = null;
        let schedulerTimer = null;
        let nextBeatTime = 0;
        let nextBeatIndex = 0;
        let lastBeatTime = null;
        let lastBeatIndex = -1;
        const voices = new Set();

        function notify(name, ...args) {
            try {
                options[name]?.(...args);
            } catch (error) {
                global.console?.error('节拍器回调失败:', error);
            }
        }

        function cancelVoice(voice) {
            voice.cancelled = true;
            if (voice.visualTimer !== null) global.clearTimeout(voice.visualTimer);
            try { voice.oscillator.stop(); } catch (_) { /* Already ended. */ }
            voice.oscillator.disconnect();
            voice.gain.disconnect();
            voices.delete(voice);
        }

        function stop() {
            generation++;
            startPromise = null;
            if (schedulerTimer !== null) global.clearTimeout(schedulerTimer);
            schedulerTimer = null;
            voices.forEach(cancelVoice);
            lastBeatTime = null;
            lastBeatIndex = -1;
            if (running) {
                running = false;
                notify('onStateChange', false);
            }
        }

        function fail(error, token) {
            if (token !== generation || disposed) return;
            stop();
            notify('onError', error);
        }

        function ensureContext() {
            if (context && context.state !== 'closed') return context;
            const AudioContext = global.AudioContext || global.webkitAudioContext;
            if (!AudioContext) throw new Error('当前浏览器不支持 Web Audio API');
            if (context) context.onstatechange = null;
            const created = new AudioContext();
            try {
                output = created.createGain();
                output.gain.value = volume;
                output.connect(created.destination);
            } catch (error) {
                Promise.resolve(created.close()).catch(() => {});
                throw error;
            }
            context = created;
            created.onstatechange = () => {
                if (context === created && running && created.state !== 'running') {
                    fail(new Error('节拍器音频已中断，请重新启动'), generation);
                }
            };
            return context;
        }

        function rememberBeat(voice, now) {
            if (!voice.cancelled && voice.time <= now &&
                (lastBeatTime === null || voice.time > lastBeatTime)) {
                lastBeatTime = voice.time;
                lastBeatIndex = voice.index;
            }
        }

        function notifyBeat(voice, token) {
            voice.visualTimer = null;
            if (!running || token !== generation || voice.cancelled) return;
            // Timers can fire slightly early; use the audio clock for the light.
            const delay = voice.time - context.currentTime;
            if (delay > 0.001) {
                voice.visualTimer = global.setTimeout(() => notifyBeat(voice, token), delay * 1000);
                return;
            }
            rememberBeat(voice, context.currentTime + 0.001);
            voice.notified = true;
            notify('onBeat', voice.index, voice.beatsPerBar);
            if (voice.ended) voices.delete(voice);
        }

        function scheduleClick(time, index, token) {
            const accent = beatsPerBar > 1 && index === 0;
            const oscillator = context.createOscillator();
            const gain = context.createGain();
            const voice = {
                oscillator, gain, time, index, beatsPerBar,
                visualTimer: null, cancelled: false, notified: false, ended: false,
            };
            voices.add(voice);
            oscillator.type = 'sine';
            oscillator.frequency.setValueAtTime(accent ? 1500 : 1000, time);
            gain.gain.setValueAtTime(0, time);
            gain.gain.linearRampToValueAtTime(accent ? 0.65 : 0.4, time + 0.002);
            gain.gain.exponentialRampToValueAtTime(0.001, time + 0.045);
            gain.gain.setValueAtTime(0, time + 0.05);
            oscillator.connect(gain);
            gain.connect(output);
            oscillator.onended = () => {
                voice.ended = true;
                oscillator.disconnect();
                gain.disconnect();
                if (voice.notified || voice.cancelled) voices.delete(voice);
            };
            oscillator.start(time);
            oscillator.stop(time + CLICK_DURATION_SECONDS);
            voice.visualTimer = global.setTimeout(
                () => notifyBeat(voice, token),
                Math.max(0, (time - context.currentTime) * 1000)
            );
        }

        function pump(token) {
            schedulerTimer = null;
            if (!running || token !== generation) return;
            try {
                if (context.state !== 'running') throw new Error('节拍器音频已中断，请重新启动');
                const now = context.currentTime;
                // A stalled/backgrounded event loop must never produce a burst
                // of catch-up clicks. Resume with one future beat instead.
                if (nextBeatTime < now) nextBeatTime = now + START_DELAY_SECONDS;
                while (nextBeatTime < now + SCHEDULE_AHEAD_SECONDS) {
                    scheduleClick(nextBeatTime, nextBeatIndex, token);
                    nextBeatTime += 60 / bpm;
                    nextBeatIndex = (nextBeatIndex + 1) % beatsPerBar;
                }
                schedulerTimer = global.setTimeout(() => pump(token), LOOKAHEAD_MS);
            } catch (error) {
                fail(error, token);
            }
        }

        function start() {
            if (disposed) return Promise.reject(new Error('节拍器已释放'));
            if (running) return Promise.resolve(true);
            if (startPromise) return startPromise;
            const token = ++generation;
            const pending = (async () => {
                try {
                    const audioContext = ensureContext();
                    if (audioContext.state === 'suspended') await audioContext.resume();
                    if (disposed || token !== generation) return false;
                    if (audioContext.state !== 'running') throw new Error('无法启动节拍器音频，请重试');
                    nextBeatTime = audioContext.currentTime + START_DELAY_SECONDS;
                    nextBeatIndex = 0;
                    lastBeatTime = null;
                    lastBeatIndex = -1;
                    running = true;
                    notify('onStateChange', true);
                    if (token !== generation || !running) return false;
                    pump(token);
                    return running;
                } catch (error) {
                    if (disposed || token !== generation) return false;
                    fail(error, token);
                    throw error;
                }
            })();
            startPromise = pending;
            pending.finally(() => {
                if (startPromise === pending) startPromise = null;
            }).catch(() => {});
            return pending;
        }

        function reschedule(resetBar = false) {
            if (!running) return;
            const now = context.currentTime;
            for (const voice of voices) {
                rememberBeat(voice, now);
                if (voice.time > now) cancelVoice(voice);
            }
            nextBeatIndex = resetBar || lastBeatIndex < 0 ? 0 : (lastBeatIndex + 1) % beatsPerBar;
            nextBeatTime = lastBeatTime === null ? now + START_DELAY_SECONDS : lastBeatTime + 60 / bpm;
            if (nextBeatTime <= now) nextBeatTime = now + START_DELAY_SECONDS;
            if (schedulerTimer !== null) global.clearTimeout(schedulerTimer);
            pump(generation);
        }

        return Object.freeze({
            start,
            stop,
            setBpm(value) {
                const next = normalize(value, 30, 240, bpm, true);
                if (next !== bpm) {
                    bpm = next;
                    reschedule();
                }
                return bpm;
            },
            setBeatsPerBar(value) {
                const next = normalize(value, 1, 8, beatsPerBar, true);
                if (next !== beatsPerBar) {
                    beatsPerBar = next;
                    reschedule(true);
                }
                return beatsPerBar;
            },
            setVolume(value) {
                volume = normalize(value, 0, 1, volume);
                if (output) output.gain.value = volume;
                return volume;
            },
            isRunning: () => running,
            dispose() {
                if (disposePromise) return disposePromise;
                disposed = true;
                stop();
                const previous = context;
                context = null;
                if (previous) previous.onstatechange = null;
                output?.disconnect();
                output = null;
                disposePromise = previous && previous.state !== 'closed'
                    ? Promise.resolve(previous.close()).catch(error => notify('onError', error))
                    : Promise.resolve();
                return disposePromise;
            },
        });
    }

    global.MidiPlayerMetronome = Object.freeze({ create });
})(window);
