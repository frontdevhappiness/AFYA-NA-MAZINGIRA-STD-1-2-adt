const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { test } = require('node:test');
const source = fs.readFileSync(require('node:path').join(__dirname, '../assets/base.bundle.local.js'), 'utf8');

// Execute the shipped hook and video session effect with deterministic media
// and hook scheduling, including re-renders after manual player changes.
function reader({ mapped = true, enabled = true, count = 2 } = {}) {
  const values = {};
  for (const name of source.matchAll(/\b(\w+Atom)\b/g)) values[name[1]] = false;
  Object.assign(values, {
    appConfigAtom: { features: { signLanguage: enabled } },
    currentPageSignLanguageVideoAtom: mapped ? 'page.mp4' : null,
    narrationSessionAtom: 0, currentAudioIndexAtom: 0,
    currentLanguageAtom: 'sw-TZ', audioSpeedAtom: 1, audioVolumeAtom: 1,
    timecodeMapAtom: {}, readAloudModeAtom: true
  });
  const video = { currentTime: 12, paused: true, starts: 0,
    play() { this.paused = false; this.starts++; return Promise.resolve(); },
    pause() { this.paused = true; }
  };
  let audio;
  class Audio {
    constructor() { audio = this; this.paused = true; this.currentTime = 0; this.duration = 20; }
    play() { this.paused = false; return Promise.resolve(); }
    pause() { this.paused = true; }
    removeAttribute() { this.src = ''; }
    load() { this.currentTime = 0; }
  }
  function hooks() {
    let cursor = 0;
    const slots = [], effects = [];
    return {
      reset() { cursor = 0; },
      flush() { effects.splice(0).forEach(fn => fn()); },
      useRef(value) { const i = cursor++; return slots[i] ||= { current: value }; },
      useState(value) { cursor++; return [value, () => {}]; },
      useMemo(fn) { cursor++; return fn(); },
      useCallback(fn) { cursor++; return fn; },
      useEffect(fn, deps) {
        const i = cursor++, old = slots[i];
        if (!old || deps.some((v, n) => v !== old[n])) effects.push(fn);
        slots[i] = deps;
      }
    };
  }
  const audioHooks = hooks(), videoHooks = hooks();
  const setter = key => value => { values[key] = typeof value === 'function' ? value(values[key]) : value; };
  const context = {
    ...Object.fromEntries(Object.keys(values).map(key => [key, key])),
    Audio, console, window: {},
    import_react21: audioHooks, import_react14: videoHooks,
    useAtomValue: key => values[key], useSetAtom: setter,
    useAtom: key => [values[key], setter(key)],
    useIsMobile: () => false, useTranslation: () => ({ t: x => x }),
    gatherPlayableItems: () => Array.from({ length: count }, (_, i) => ({
      id: `text${i}`, filename: `${i}.mp3`, el: { tagName: 'SPAN', textContent: 'text' }
    })),
    setBlockHighlight() {}, clearBlockHighlight() {},
    video
  };
  vm.createContext(context);
  const hook = source.slice(source.indexOf('  function useAudioPlayer()'), source.indexOf('  // src/features/audio/hooks/AudioPlayerContext', source.indexOf('  function useAudioPlayer()')));
  const sl = source.slice(source.indexOf('  function SLVideo()'), source.indexOf('    const positioned = position !== null;'));
  vm.runInContext(hook + '\n' + sl + '\nvideoRef.current = video; }', context);
  function render() {
    audioHooks.reset(); videoHooks.reset();
    const player = context.useAudioPlayer();
    context.SLVideo();
    videoHooks.flush();
    return player;
  }
  return { values, video, get audio() { return audio; }, render, setter };
}
const tick = () => new Promise(resolve => setImmediate(resolve));

test('new sessions open/play video; pause, resume and segments preserve manual controls', async () => {
  const r = reader();
  let p = r.render();
  p.play(); await tick(); p = r.render();
  assert.equal(r.values.signLanguageModeAtom, true);
  assert.equal(r.video.paused, false);
  assert.equal(r.video.currentTime, 0);
  const starts = r.video.starts;
  p.pause(); p = r.render();
  assert.equal(r.video.paused, false);
  r.video.pause();
  r.audio.currentTime = 3;
  p.play(); await tick(); p = r.render();
  assert.equal(r.audio.paused, false);
  assert.equal(r.video.paused, true);
  r.audio.onended(); await tick(); p = r.render();
  assert.equal(r.video.starts, starts);
  r.values.signLanguageModeAtom = false;
  p = r.render();
  assert.equal(r.audio.paused, false);
  p.playPrevious(); await tick(); p = r.render();
  assert.equal(r.values.signLanguageModeAtom, false);
  p.pause(); p.play(); await tick(); p = r.render();
  assert.equal(r.values.signLanguageModeAtom, false);
  p.stop(); p = r.render();
  p.play(); await tick(); r.render();
  assert.equal(r.values.signLanguageModeAtom, true);
  assert.equal(r.video.starts, starts + 1);
});

test('stop and completion leave video running and allow a fresh session', async () => {
  const r = reader({ count: 1 });
  let p = r.render(); p.play(); await tick(); p = r.render();
  p.stop(); p = r.render();
  assert.equal(r.video.paused, false);
  p.play(); await tick(); p = r.render();
  r.audio.currentTime = r.audio.duration;
  r.audio.onended(); p = r.render();
  assert.equal(r.video.paused, false);
  const session = r.values.narrationSessionAtom;
  p.play(); await tick(); r.render();
  assert.equal(r.values.narrationSessionAtom, session + 1);
});

for (const options of [{ mapped: false }, { enabled: false }, { count: 0 }]) {
  test(`does not open unavailable video: ${JSON.stringify(options)}`, async () => {
    const r = reader(options); r.render().play(); await tick(); r.render();
    assert.equal(r.values.signLanguageModeAtom, false);
    assert.equal(r.video.starts, 0);
  });
}
