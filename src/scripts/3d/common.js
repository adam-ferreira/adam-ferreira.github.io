// Helpers shared by the three 3D scenes: the phones (hero.js), the AF logo (logo.js) and the marks (marks.js).
import { DESKTOP, REDUCED_MOTION, matches } from '../media.js';
import { CUBEMAP } from './env.js';

/** A computer with a mouse and a wide enough window: where the 3D starts without waiting for a gesture. */
export const desktop = () => matches(DESKTOP);
export const reduced = () => matches(REDUCED_MOTION);

/** Can the browser draw WebGL 2 (the only one Three.js speaks)? Tested once per page, with a context let go at once:
 *  creating one is costly on an iPhone (~40 ms, measured on the first touch), and every 3D script asks. A software
 *  renderer counts (no failIfMajorPerformanceCaveat): the scenes then draw fewer pixels, see softwareGL. */
let webgl = null, software = false;
export function webglOk() {
  if (webgl === null) try {
    const gl = document.createElement('canvas').getContext('webgl2');
    webgl = !!gl;
    if (gl) {
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      software = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)));
    }
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch (e) { webgl = false; }
  return webgl;
}
/** Is WebGL drawn by the processor (no usable graphics card: virtual machine, remote desktop, blocked driver)? */
export const softwareGL = () => webglOk() && software;

/** A renderer, whatever the machine accepts: as asked, then without its preferences, then without antialiasing. Null when
 *  the browser refuses them all: the caller falls back to the CSS version of its object. */
export function createRenderer(THREE, options) {
  if (!webglOk()) return null;
  const wanted = softwareGL() ? { ...options, antialias: false } : options;
  for (const o of [wanted, { ...wanted, powerPreference: 'default' }, { ...wanted, powerPreference: 'default', antialias: false }]) {
    try { const r = new THREE.WebGLRenderer(o); r.outputColorSpace = THREE.SRGBColorSpace; return r; } catch (e) { /* the next, more modest one */ }
  }
  return null;
}

/** The site's accent colour (--accent in the stylesheet): the page, the phones, the AF logo and the cursor share it. */
export const accent = () => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#ffb627';

/** The environment reflected by the phones and by the AF logo. */
export function loadEnv(THREE) {
  const env = new THREE.CubeTextureLoader().load(CUBEMAP);
  env.colorSpace = THREE.SRGBColorSpace;
  return env;
}

/** The accent material: the body of the Android phone, the AF logo. */
export const accentMaterial = (THREE, env) =>
  new THREE.MeshStandardMaterial({ color: new THREE.Color(accent()), metalness: 0.55, roughness: 0.32, envMap: env, envMapIntensity: 1.1 });

/** Drawn above the screen density then scaled down by the browser: edges as fine as a flat image. */
export const setPixelRatio = (renderer, factor = 2, max = 4) => renderer.setPixelRatio(Math.min(window.devicePixelRatio * factor, max));

/** Follows pixel density changes (window dragged from a Retina screen to a standard one, browser zoom). */
export const onDprChange = (cb) => {
  const q = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
  q.addEventListener('change', () => { cb(); onDprChange(cb); }, { once: true });
};

/** Hands the main thread back to the browser (input, painting) before going on: a long start split into short tasks. */
export const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0));

export const whenLoaded = (fn) => { if (document.readyState === 'complete') fn(); else window.addEventListener('load', fn); };

/** Deferred start, so the 3D costs nothing on arrival: on a computer, once the browser is idle after load; on a
 *  phone, on the first gesture (touch, scroll) or `phoneDelay` ms after the page (0: the gesture only, for a page whose
 *  posters already show the first frame, the Lab). */
export function bootLazily(start, idleTimeout, fallbackDelay, phoneDelay = 5000) {
  whenLoaded(() => {
    if (desktop()) return ('requestIdleCallback' in window) ? requestIdleCallback(start, { timeout: idleTimeout }) : setTimeout(start, fallbackDelay);
    let done = false;
    const EVENTS = ['touchstart', 'pointerdown', 'scroll'];
    const go = () => { if (done) return; done = true; EVENTS.forEach((e) => window.removeEventListener(e, go)); start(); };
    EVENTS.forEach((e) => window.addEventListener(e, go, { passive: true }));
    if (phoneDelay) setTimeout(go, phoneDelay);
  });
}

/** On a phone, the other scenes (AF logo, marks, the experiences' phones) wait until the hero's phones have finished
 *  rising: started on the same frames, their shader compiles and texture uploads made the entrance stutter. */
let heroSettled = false;
export const heroDone = () => { if (!heroSettled) { heroSettled = true; window.dispatchEvent(new Event('cv:hero-settled')); } };
export function afterHero(fn, delay = 0) {   // delay: staggered, so no two scenes are set up on the same frame
  if (desktop() || !document.querySelector('.hero-stage canvas.hero3d')) return fn();
  let done = false;
  const go = () => { if (!done) { done = true; setTimeout(fn, delay); } };
  if (heroSettled) return go();
  window.addEventListener('cv:hero-settled', go, { once: true });
  setTimeout(go, 4000);   // the hero never got going (WebGL context refused): the others start all the same
}

/** Runs `fn` once `el` comes within `margin` of the window (an IntersectionObserver rootMargin). */
export function whenNear(el, fn, margin) {
  if (!('IntersectionObserver' in window)) return fn();
  const io = new IntersectionObserver((en) => { if (en[0].isIntersecting) { io.disconnect(); fn(); } }, { rootMargin: margin });
  io.observe(el);
}

/** Runs `fn` once the visitor has scrolled away from the hero (body.is-scrolled). */
export function whenScrolled(fn) {
  const is = () => document.body.classList.contains('is-scrolled');
  if (is()) return fn();
  const mo = new MutationObserver(() => { if (is()) { mo.disconnect(); fn(); } });
  mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
}

/** An angle brought back into [-π, π]: an object returns to its rest pose by the shortest path. */
export const norm = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** Is the object on screen? Off screen, its scene stops drawing. */
export function watchVisible(el) {
  let visible = true;
  if ('IntersectionObserver' in window) new IntersectionObserver((en) => { visible = en[0].isIntersecting; }).observe(el);
  return () => visible;
}

/** A frame is worth drawing: the page is not moving (a move gets every frame it can), and 60 per second is enough, even
 *  on a 120 Hz screen. An object being dragged keeps drawing: it follows the hand. */
export const FRAME_MS = 15;
const SOFT_FRAME_MS = 32;   // drawn by the processor: 30 per second at rest, the page keeps the rest of its time
export const shouldRender = (now, lastDraw, grabbed = false) =>
  (grabbed || !document.documentElement.classList.contains('is-moving')) && now - lastDraw >= (software && !grabbed ? SOFT_FRAME_MS : FRAME_MS);

/** Adaptive resolution: feed it the time of every frame, it lowers the pixel ratio while frames come late and tries a
 *  sharper one again after a long smooth stretch (waiting twice as long after each failed try, so it never flickers
 *  between two). If drawing fewer pixels changes nothing (a browser capped at 30 fps to save the battery), it gives the
 *  resolution back and stops. `ratio()`: what to give setPixelRatio; `onChange`: resize and draw at once. */
export function adaptiveRatio(best, onChange) {
  const FLOOR = 0.6, STEP = 0.72;
  let scale = softwareGL() ? 0.5 : 1, samples = [], since = 0, smooth = 0, wait = 3000, triedAt = -1e9, locked = false;
  let before = null;   // the frame time and the scale before a run of drops
  const ratio = () => Math.max(Math.min(FLOOR, best()), best() * scale);
  const set = (s) => { scale = s; samples = []; since = 0; smooth = 0; onChange(); };
  return {
    ratio,
    frame(dt) {
      if (locked || dt > 700) return;   // a tab coming back, not a slow frame
      samples.push(dt); since += dt;
      if (samples.length < 24 && since < 600) return;
      const med = samples.sort((a, b) => a - b)[Math.floor(samples.length * 0.75)], span = since;   // the slower quarter: every other frame may cost nothing
      samples = []; since = 0;
      if (med > 21) {
        if (performance.now() - triedAt < 6000) wait = Math.min(wait * 2, 60000);
        const floor = ratio() <= FLOOR;
        if (before && (floor || before.drops >= 3) && med > before.med * 0.9) { locked = true; return set(before.scale); }
        if (floor) return;
        before ??= { med, scale, drops: 0 }; before.drops++;
        return set(Math.max(FLOOR / best(), scale * (med > 40 ? STEP * STEP : STEP)));
      }
      before = null;
      if (scale >= 1 || med > 17.5) { smooth = 0; return; }
      smooth += span;
      if (smooth >= wait) { triedAt = performance.now(); set(Math.min(1, scale / STEP)); }
    },
  };
}

/** Grab an object, drag it, throw it. `accept` filters the pointer (button, state), `onGrab` and `onDrag` do the work,
 *  `cls` marks the element while it is held, and past `clickSlop` pixels the gesture is a throw, not a click.
 *  Returns the state the animation loop reads: is it held, how far it moved, when it was released. */
export function makeGrabbable(el, { cls, accept, onGrab, onDrag, clickSlop }) {
  const state = { dragging: false, moved: 0, releasedAt: -1e9 };
  let last = null;
  el.addEventListener('pointerdown', (e) => {
    if (accept && !accept(e)) return;
    state.dragging = true; state.moved = 0;
    last = { x: e.clientX, y: e.clientY };
    onGrab?.();
    el.setPointerCapture(e.pointerId); el.classList.add(cls); e.preventDefault();
  });
  el.addEventListener('pointermove', (e) => {
    if (!state.dragging) return;
    const dx = e.clientX - last.x, dy = e.clientY - last.y;
    last = { x: e.clientX, y: e.clientY };
    state.moved += Math.abs(dx) + Math.abs(dy);
    onDrag(dx, dy);
  });
  const release = (e) => {
    if (!state.dragging) return;
    state.dragging = false; state.releasedAt = performance.now();
    el.classList.remove(cls);
    try { el.releasePointerCapture(e.pointerId); } catch (_) {}
  };
  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', release);
  // a throw is not a click: the link is not followed, the page is not reloaded
  if (clickSlop !== undefined) el.addEventListener('click', (e) => {
    if (state.moved > clickSlop) { e.preventDefault(); e.stopPropagation(); state.moved = 0; }
  });
  return state;
}

// ---------- hint gesture: now and then the object tilts and a shine sweeps across it, to show that it is 3D ----------
const HINT_MS = 1500;
/** First gesture: staggered from one object to the next (order = 0 LinkedIn, 1 Betclic, 2 Accor, 3 AF logo). */
const firstHint = (order) => performance.now() + 1500 + order * 1500;
/** Next gesture: every 4.5 to 6 s. */
const nextHintAt = (now) => now + 4500 + Math.random() * 1500;
const easeIO = (u) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);

/** The gesture of one object: when the next one is due, the tilt to apply while it plays, and the shine that sweeps
 *  across it. While it plays, the element carries data-hint (the tests read it). */
export class Hint {
  /** sweep: how far the band of light travels; amp: how far the object tilts. */
  constructor(el, shine, order, sweep, amp) {
    this.el = el; this.shine = shine; this.sweep = sweep; this.amp = amp;
    this.start = -1;
    this.next = firstHint(order);
  }
  get running() { return this.start >= 0; }
  due(now) { return now >= this.next; }
  begin(now) { this.start = now; this.el.dataset.hint = '1'; }
  /** Stops the gesture in progress, if any, and postpones the next one by at least `delay` ms. */
  stop(delay) {
    if (this.running) { this.start = -1; delete this.el.dataset.hint; this.shine.a.value = 0; }
    this.next = Math.max(this.next, performance.now() + delay);
  }
  /** One frame of the gesture: moves the shine and returns the tilt to apply, plus whether it has just ended. */
  step(now) {
    const u = Math.min(1, (now - this.start) / HINT_MS), sw = Math.sin(Math.PI * u);
    this.shine.t.value = -this.sweep + 2 * this.sweep * easeIO(u);
    this.shine.a.value = 0.75 * sw;
    const done = u >= 1;
    if (done) { this.start = -1; delete this.el.dataset.hint; this.shine.a.value = 0; this.next = nextHintAt(now); }
    return { y: this.amp * sw, x: -this.amp * 0.35 * sw, done };
  }
}

/** The shine: a diagonal band of light added to the material's shader (position t, width w, intensity a). */
export function withShine(material, shine) {
  material.onBeforeCompile = (sh) => {
    sh.uniforms.uShineT = shine.t; sh.uniforms.uShineW = shine.w; sh.uniforms.uShineA = shine.a;
    sh.vertexShader = 'varying vec2 vShine;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vShine = mvPosition.xy;');
    sh.fragmentShader = 'uniform float uShineT, uShineW, uShineA;\nvarying vec2 vShine;\n' + sh.fragmentShader.replace('#include <opaque_fragment>',
      '#include <opaque_fragment>\n  float sd = (vShine.x + vShine.y * 0.6) - uShineT;\n  gl_FragColor.rgb += vec3(1.0) * exp(-sd * sd / (uShineW * uShineW)) * uShineA;');
  };
  return material;
}

/** If the browser takes the GPU away from the page (tab put to sleep, driver restart), the canvas would stay blank: the
 *  flat version comes back at once (onLost). Three.js asks for the context back; when it returns, `onRestored` draws and
 *  shows the scene again. The loops keep turning meanwhile, without drawing (lost()). */
export function watchContextLoss(canvas, onLost, onRestored) {
  let lost = false;
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; onLost(); });
  canvas.addEventListener('webglcontextrestored', () => { lost = false; setTimeout(() => { if (!lost) onRestored?.(); }, 0); });   // after Three.js has set its state up again
  return () => lost;
}
