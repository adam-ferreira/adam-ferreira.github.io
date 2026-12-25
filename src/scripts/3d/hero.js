// The hero scene: two phones, an iOS one in front and an Android one behind, running the same automated test at the
// same moment. A selection frame moves from one element to the next as in an Appium inspector, taps, asserts, and each
// passed step is appended to the test log at the bottom of the screen.
// Everywhere, after load (on a phone: the first gesture). You can grab the scene and spin it (on a touch
// screen, a sideways drag: an upward one still scrolls the page); once released, it goes back to swaying. Under "reduce motion": the final frame of the test, without a loop.
// Stage mode: the phones live in a fixed canvas over the screens (.devices3d) and travel with them from one anchor to the
// next (.hero-stage, .device-anchor): the hero, then each experience with a demo, where they play that job's test (one
// per achievement of its story, src/scripts/ui/story.js: a quick turn at each); a full turn when the app changes.
// Elsewhere, and in the LinkedIn banner, they stay in the hero's own canvas.
import { reduced, webglOk, norm, watchVisible, shouldRender, makeGrabbable, bootLazily, afterHero, heroDone, desktop, whenNear, whenLoaded, nextTask } from './common.js';
import { CYCLE, scenarioFor, loadLogos, rippleAt } from './hero-screen.js';   // the app mock-up drawn on the screens
import { createGlView } from './phones-gl.js';   // the phones in WebGL; phones-css.js draws them when there is none
const doc = document.documentElement;
const overlay = doc.classList.contains('stage') ? document.querySelector('canvas.devices3d') : null;
// elsewhere: each canvas.hero3d is its own scene (the hero; each experience with a demo outside stage mode; the stills
// of tools/device-posters), data-scenario naming the test it plays
const scenes = overlay ? [overlay] : [...document.querySelectorAll('canvas.hero3d')];
const easeIO = (u) => (u < 0.5 ? 8 * u ** 4 : 1 - (-2 * u + 2) ** 4 / 2);   // close to the screens' cubic-bezier(.76, 0, .24, 1)
const stageMs = () => {
  const v = getComputedStyle(doc).getPropertyValue('--stage-duration').trim();
  return reduced() ? 0 : (v.endsWith('ms') ? parseFloat(v) : parseFloat(v) * 1000) || 1000;
};

async function start(canvas) {
  const initial = canvas.dataset.scenario;   // a scene frozen on one client's test (still images)
  const [THREE] = await Promise.all([webglOk() ? import('./three-lite.js') : null, overlay || initial ? loadLogos() : null]);   // Three.js trimmed to what the site uses, loaded on demand; the clients' logos for their screens
  // the start runs as short tasks (nextTask between the steps): on a phone it happens on the first touch, and one long
  // task froze the page for that long (~420 ms with a 4x slower CPU, measured)
  await nextTask();
  const heroStage = document.querySelector('.hero-stage');
  // data-freeze="seconds": a still frame of the test at that moment, without a loop (LinkedIn banner export)
  const freeze = canvas.dataset.freeze !== undefined ? parseFloat(canvas.dataset.freeze) : null;
  const still = () => (freeze !== null ? freeze : reduced() ? CYCLE - 0.01 : 0);   // the instant shown when the test does not play

  // ---------- placement (overlay mode): the phones sit on the anchor of the current screen ----------
  // The view centres its canvas on the anchor, so the phones are seen head-on wherever they are, exactly as in the hero's
  // own canvas; their size follows the anchor's square.
  const slides = [...document.querySelectorAll('.slide')];
  const anchorOf = (i) => slides[i]?.querySelector('.hero-stage, .device-anchor') || null;
  const stepOf = (a) => (a?.dataset.step === undefined ? null : +a.dataset.step);
  const rectOf = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, s: Math.min(r.width, r.height) * (+el.dataset.zoom || 1) }; };
  const largest = () => Math.max(...slides.map((_, i) => anchorOf(i)).filter(Boolean).map((a) => Math.min(a.offsetWidth, a.offsetHeight) * (+a.dataset.zoom || 1)));
  let slideIdx = +(doc.dataset.slide || 0), tw = null, nd = null;
  const NUDGE_MS = 650;

  // ---------- the app on the screens ----------
  const isHero = !!overlay || !canvas.closest('.job'), anchor0 = overlay ? anchorOf(slideIdx) : null;
  let demo = initial || anchor0?.dataset.demo || 'hero', shownStep = stepOf(anchor0);   // the app on screen (a new one: a full turn) and the step of its story
  let sc = scenarioFor(demo, shownStep), t0 = performance.now();
  const m0 = t0;   // the clock of the sway, which never restarts
  const instant = () => (looping && !intro ? Math.max(0, (performance.now() - t0) / 1000) % CYCLE : still());
  const setScenario = (name, stepNo = null) => {
    const next = scenarioFor(name, stepNo);
    demo = name; shownStep = stepNo;
    if (next === sc) return;
    sc = next; t0 = performance.now();
    view.setScenario(sc); view.show(still());
  };

  // ---------- the pose, drawn by the view: WebGL, or CSS 3D when there is none ----------
  const REST_X = 0.1, REST_Y = -0.38, INTRO_MS = 1600;
  const pose = { at: null, shown: !overlay || !!anchor0, rx: REST_X, ry: REST_Y, y: 0, spin: 0, spinY: 0, spinScale: 1 };
  let looping = false, view = null, spare = null, backup = 0;
  const draw = () => view.draw(pose);
  const lit = (on) => heroStage?.classList.toggle('is-lit', on);
  // the CSS version of the scene, in the same pose
  const cssView = async () => (await import('./phones-css.js')).createCssView(canvas, { overlay: !!overlay, sc, instant: instant() });
  const useSpare = async () => {
    spare = await cssView();
    if (!view.lost()) { spare.remove(); spare = null; return; }   // the context came back meanwhile
    const gl = view; spare.gl = gl; view = spare;
    refit(); view.ready(true); lit(true);
  };
  // entrance: the phones rise from below while turning into place, the first time the hero shows them; the screen
  // holds its first frame meanwhile (a repaint is a texture upload, which made the entrance stutter on an iPhone)
  let intro = !reduced() && freeze === null && (!overlay || slideIdx === 0) ? { start: 0 } : null;
  const easeOut = (u) => 1 - (1 - u) ** 3;
  const introPose = (e) => { pose.spinY = (1 - e) * -1.5; pose.spin = (1 - e) * -2.4; pose.spinScale = 0.7 + 0.3 * e; };
  if (intro) introPose(0);

  view = THREE && await createGlView(canvas, {
    THREE, overlay: !!overlay, sc, instant: still(),
    // the graphics card is taken away: the browser usually gives it back at once; if not, the CSS version takes over
    onLost: () => { lit(false); clearTimeout(backup); backup = setTimeout(() => { if (view?.lost()) useSpare(); }, 900); },
    onRestored: () => {
      clearTimeout(backup);
      if (spare) { view = spare.gl; spare.remove(); spare = null; }
      if (!view) return;
      view.setScenario(sc); view.show(instant()); refit(); lit(true);
    },
  });
  if (!view) view = await cssView();
  function fit() {
    view.fit(overlay ? largest() : 0);
    if (overlay && !tw) { const a = anchorOf(slideIdx); if (a) pose.at = rectOf(a); }
  }
  const refit = () => { fit(); draw(); };
  fit();
  await view.prepare();
  if (!view.lost()) { draw(); view.ready(true); lit(true); }
  if (!intro && isHero) heroDone();

  // a screen change: the phones leave their anchor and reach the next one while the screens move
  function toSlide(n) {
    if (intro) { intro = null; introPose(1); t0 = performance.now(); heroDone(); }   // a screen change during the entrance: the move takes over
    const forward = n > slideIdx, H = window.innerHeight; slideIdx = n; nd = null; pose.spin = 0;
    const a = anchorOf(n), name = a ? (a.dataset.demo || 'hero') : null;
    const dur = stageMs();
    if (!a && !pose.shown) return;
    if (a && !pose.shown) {   // coming back into view: from below when moving forward, from above when going back
      const t = restOf(a, n);
      pose.at = { x: t.x, y: forward ? H * 1.5 : -H * 0.5, s: t.s };
      setScenario(name, stepOf(a)); pose.shown = true;
    }
    const flip = !!name && name !== demo;
    // the destination is the anchor at rest: read once, not at every frame of the move
    tw = { from: { ...pose.at }, to: a ? restOf(a, n) : { x: pose.at.x, y: forward ? -H * 0.5 : H * 1.5, s: pose.at.s }, start: performance.now(), dur, a, flip, name, switched: !flip };
    if (!dur) { step(performance.now()); draw(); }
  }
  // where the anchor of a screen sits once the screen has arrived: read in the layout, which ignores the curtain
  function restOf(a, i) {
    let x = a.offsetWidth / 2, y = a.offsetHeight / 2 - slides[i].scrollTop;
    for (let el = a; el; el = el === slides[i] ? null : el.offsetParent) { x += el.offsetLeft; y += el.offsetTop; }
    return { x, y, s: Math.min(a.offsetWidth, a.offsetHeight) * (+a.dataset.zoom || 1) };
  }
  function step(now) {
    if (tw) {
      const u = tw.dur ? Math.min(1, (now - tw.start) / tw.dur) : 1, e = easeIO(u), { from, to } = tw;
      pose.at = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, s: from.s + (to.s - from.s) * e };
      pose.spin = tw.flip ? e * Math.PI * 2 : 0;
      if (!tw.switched && e >= 0.5) { tw.switched = true; setScenario(tw.name, stepOf(tw.a)); }
      if (u >= 1) { if (tw.a) setScenario(tw.name, stepOf(tw.a)); else pose.shown = false; tw = null; pose.spin = 0; }   // the story may have moved during the trip
    } else if (pose.shown) {
      const a = anchorOf(slideIdx); if (a) pose.at = rectOf(a);   // follows the anchor (window resized, screen scrolled)
      if (nd) {   // the story's next achievement: a quick turn, the new test starting while the phones face away
        const u = Math.min(1, (now - nd.start) / NUDGE_MS);
        pose.spin = nd.dir * 0.75 * Math.sin(Math.PI * u);
        if (!nd.switched && u >= 0.5) { nd.switched = true; setScenario(demo, nd.step); }
        if (u >= 1) { nd = null; pose.spin = 0; }
      }
    }
  }
  if (overlay) new MutationObserver(() => { const n = +(doc.dataset.slide || 0); if (n !== slideIdx) toSlide(n); })
    .observe(doc, { attributes: true, attributeFilter: ['data-slide'] });
  // a story moves on (story.js writes data-step on the anchor of the screen on display)
  if (overlay) {
    const stepIO = new MutationObserver((recs) => {
      const a = anchorOf(slideIdx), n = stepOf(a);
      if (tw || !a || !recs.some((r) => r.target === a) || n === null) return;
      if (reduced()) { setScenario(demo, n); draw(); return; }
      nd = { start: performance.now(), step: n, dir: n > shownStep ? 1 : -1, switched: false };
    });
    slides.forEach((_, i) => { const a = anchorOf(i); if (a?.dataset.step !== undefined) stepIO.observe(a, { attributes: true, attributeFilter: ['data-step'] }); });
  }

  // interaction: grab the scene, throw it, it spins on its momentum, then goes back to swaying
  const target = { x: 0, y: 0 }, vel = { x: 0, y: 0 };
  const clampX = (a) => Math.max(-0.9, Math.min(0.9, a));
  const grabbable = overlay ? [...new Set(slides.map((_, i) => anchorOf(i)).filter(Boolean))] : [canvas];
  const grabs = grabbable.map((el) => makeGrabbable(el, {
    cls: 'is-dragging',
    onGrab: () => { vel.x = vel.y = 0; },
    onDrag: (dx, dy) => {
      vel.x = dx * 0.008; vel.y = dy * 0.006;
      pose.ry += vel.x; pose.rx = clampX(pose.rx + vel.y);
      if (reduced()) draw();
    },
  }));
  const dragging = () => grabs.some((g) => g.dragging);
  const releasedAt = () => Math.max(...grabs.map((g) => g.releasedAt));
  window.addEventListener('pointermove', (e) => { target.x = (e.clientX / window.innerWidth - 0.5) * 2; target.y = (e.clientY / window.innerHeight - 0.5) * 2; }, { passive: true });
  if (overlay) window.addEventListener('resize', refit);
  else if ('ResizeObserver' in window) new ResizeObserver(refit).observe(canvas); else window.addEventListener('resize', refit);
  const visible = watchVisible(overlay ? doc : canvas);   // the overlay is hidden by its pose, not by its place

  if (reduced() || freeze !== null) return;
  looping = true;
  let lastDraw = 0, lastRipple = -1, lastFrame = 0;
  (function loop(now) {
    requestAnimationFrame(loop);
    const dt = now - lastFrame; lastFrame = now;
    if (view.lost() || !visible() || document.hidden) return;
    if (overlay) { const wasShown = pose.shown; step(now); if (!pose.shown) { if (wasShown) draw(); return; } }
    else if (doc.classList.contains('stage') && doc.dataset.slide !== '0') return;
    view.frame(dt);
    if (!shouldRender(now, lastDraw, !!tw)) return;   // during a screen change the phones travel with it: every frame
    lastDraw = now;
    const t = intro ? 0 : Math.max(0, (now - t0) / 1000), tm = (now - m0) / 1000;   // the test starts once the phones are in place
    const ripple = rippleAt(t % CYCLE, sc);
    if (ripple >= 0 && lastRipple < 0) window.dispatchEvent(new CustomEvent('cv:sound', { detail: { name: 'tap' } }));   // sound.js, if the sound is on
    lastRipple = ripple;
    view.show(t % CYCLE);   // the test on screen: a few uniforms, no upload
    if (!dragging()) {
      if (Math.abs(vel.x) > 0.002 || Math.abs(vel.y) > 0.002 || now - releasedAt() < 600) {
        pose.ry += vel.x; pose.rx = clampX(pose.rx + vel.y); vel.x *= 0.95; vel.y *= 0.95;
      } else {
        const ry = REST_Y + Math.sin(tm * 0.45) * 0.2 + target.x * 0.22, rx = REST_X + Math.sin(tm * 0.33) * 0.05 + target.y * 0.1;
        pose.ry = norm(pose.ry) + (ry - norm(pose.ry)) * 0.035;
        pose.rx += (rx - pose.rx) * 0.035;
      }
    }
    pose.y = Math.sin(tm * 0.9) * 0.035;
    if (intro) {
      if (!intro.start) intro.start = now;
      const u = Math.min(1, (now - intro.start) / INTRO_MS);
      introPose(easeOut(u));
      if (u >= 1) { intro = null; t0 = now; if (isHero) heroDone(); }
    }
    draw();
  })(performance.now());
}

// the hero's scene (and the stills) start after load; an experience's only when it comes near the window (a screen
// away on a computer, half of one on a phone: setting a scene up freezes a frame, so not while the hero is in view)
const near = () => (desktop() ? '100% 0px' : '50% 0px');
// on a phone the 3D waits for the first gesture, but Three.js is fetched and read beforehand, once the page and its
// entrance animations are done: the first touch waits neither for its ~170 kB nor for their parsing
if (webglOk() && !desktop()) whenLoaded(() => setTimeout(() => import('./three-lite.js'), 2000));
scenes.forEach((c) => bootLazily(() => (c.closest('.job') ? afterHero(() => whenNear(c, () => start(c), near()), 500) : start(c)), 1200, 300));
