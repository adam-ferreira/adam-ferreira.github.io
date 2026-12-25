// "Stage" mode (computer with a mouse, window at least 1000 x 540): the page no longer scrolls. Each screen (.slide) is
// a fixed scene, and moving from one to the next is done in CSS, on the GPU (transform, opacity). One gesture = one
// screen; a screen taller than the window scrolls inside first, one that tells a story (story.js) goes through it
// first. The html.stage class is set from the <head>
// (src/components/BaseHead.astro) so nothing jumps on the first paint.
import { slides, bar, setCurrent, setNavigator } from './pager.js';
import { STAGE, REDUCED_MOTION, matches } from '../media.js';
import * as story from './story.js';

const root = document.documentElement;
const reduced = matches(REDUCED_MOTION);
const stage = root.classList.contains('stage');
// the move lasts what the stylesheet says (--stage-duration in stage.css), so the two never drift apart
const cssMs = (name, fallback) => {
  const v = getComputedStyle(root).getPropertyValue(name).trim();
  return v.endsWith('ms') ? parseFloat(v) : v.endsWith('s') ? parseFloat(v) * 1000 : fallback;
};
const DURATION = reduced ? 0 : cssMs('--stage-duration', 1000);
let cur = 0, moving = false, locked = false, lastWheel = 0, lastDelta = 0, moveTimer = 0;
let movedAt = 0, calmUntil = 0, pending = 0;   // the start of the move, when a notch counts again, the gesture kept for the end of the move

const RESUME = 'cv:resume';
/** The screen to resume on after a change of mode, once. */
function resumeAt() {
  try { const n = +(sessionStorage.getItem(RESUME) ?? 0); sessionStorage.removeItem(RESUME); return n || 0; } catch (e) { return 0; }
}

// keepScroll: navigation triggered by focus (Tab key) — leave the screen's inner scroll alone, the browser has just set
// it to show the focused element
function goTo(n, keepScroll) {
  n = Math.max(0, Math.min(slides.length - 1, n));
  if (n === cur) return;
  const prev = cur, back = n < prev;
  cur = n; moving = true; movedAt = performance.now(); pending = 0;
  window.dispatchEvent(new CustomEvent('cv:sound', { detail: { name: 'whoosh', back } }));   // sound.js, if the sound is on
  root.classList.add('is-moving');
  // 1. Without transition: screens that are not part of the move (a jump with Home, End or the indicator) go straight to
  //    their off-screen place — they must not be seen crossing the window. The target screen, if it was parked above,
  //    first takes back its "receded" pose, which it returns from.
  const quiet = slides.filter((_, k) => k !== n && k !== prev);
  if (slides[n].classList.contains('is-parked')) quiet.push(slides[n]);
  quiet.forEach((s) => s.classList.add('no-trans'));
  slides.forEach((s, k) => {
    if (k === n) { s.classList.remove('is-parked'); return; }
    if (k === prev) return;
    s.classList.remove('is-current', 'is-active', 'is-leaving');
    s.classList.toggle('is-before', k < n); s.classList.toggle('is-parked', k < n); s.classList.toggle('is-after', k > n);
  });
  void document.body.offsetWidth;   // these positions are applied before transitions resume
  quiet.forEach((s) => s.classList.remove('no-trans'));
  // 2. The animated move: the current screen leaves (going back, it slides down over the other), the new one arrives.
  const from = slides[prev], to = slides[n];
  from.classList.remove('is-current', 'is-active');
  from.classList.toggle('is-before', !back); from.classList.toggle('is-after', back); from.classList.toggle('is-leaving', back);
  to.classList.remove('is-before', 'is-after'); to.classList.add('is-current', 'is-active');
  if (!keepScroll) to.scrollTop = back ? to.scrollHeight : 0;
  story.enter(to, back);   // before data-slide: the phones read the story's step when they reach the screen
  root.dataset.slide = String(n);
  document.body.classList.toggle('name-away', n > 0);
  document.body.classList.toggle('is-scrolled', n > 0);
  if (bar) bar.classList.toggle('is-scrolled', n > 0);
  setCurrent(n);
  clearTimeout(moveTimer);
  moveTimer = setTimeout(() => {
    moving = false; locked = true;
    root.classList.remove('is-moving');
    // the screen that left through the top (already invisible) is parked off-screen: nothing left to draw
    slides.forEach((s, k) => { s.classList.remove('is-leaving'); if (k < cur) s.classList.add('is-parked'); });
    if (pending) { const dir = pending; pending = 0; advance(dir); }
  }, DURATION + 30);
}

/** One gesture: the next achievement of the story, or the next screen. */
function advance(dir) {
  if (!story.step(slides[cur], dir)) goTo(cur + dir);
  locked = true; calmUntil = performance.now() + 320;
}
/** A gesture made while the screens move is not lost if it comes in the second half: it plays when they have arrived. */
const keep = (dir) => { if (performance.now() - movedAt > DURATION * 0.55) pending = dir; };
/** A wheel with notches (a mouse), as opposed to the stream of a trackpad: whole steps of 120, or lines (Firefox). */
const isNotch = (e) => e.deltaMode === 1 || (Math.abs(e.deltaY) >= 50 && !!e.wheelDeltaY && e.wheelDeltaY % 120 === 0);

if (stage && slides.length) {
  setNavigator(goTo);   // a click on a tick of the indicator moves the stage instead of scrolling
  // initial state, without animation: the home screen, or the one on display when a resize changed the mode (below)
  root.classList.add('stage-init');
  cur = Math.min(resumeAt(), slides.length - 1);
  slides.forEach((s, k) => {
    s.classList.toggle('is-current', k === cur); s.classList.toggle('is-active', k === cur);
    s.classList.toggle('is-before', k < cur); s.classList.toggle('is-parked', k < cur); s.classList.toggle('is-after', k > cur); s.setAttribute('tabindex', '-1');
  });
  root.dataset.slide = String(cur);
  if (cur) { document.body.classList.add('name-away', 'is-scrolled'); bar?.classList.add('is-scrolled'); setCurrent(cur); }
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('stage-init')));
  // (the home screen never does: its glow alone overflows, and a notch of the wheel must not be spent on it)
  const scrolls = (s) => !s.classList.contains('header');
  // a screen taller than the window scrolls: it joins the Tab order, so the keyboard can reach and scroll it
  // (measured with the blocks at rest: a block waiting for its entrance sits lower and would inflate the height)
  const tabbable = () => {
    root.classList.add('is-measuring');
    slides.forEach((s) => s.setAttribute('tabindex', scrolls(s) && s.scrollHeight > s.clientHeight + 2 ? '0' : '-1'));
    root.classList.remove('is-measuring');
  };
  tabbable();
  window.addEventListener('resize', tabbable);

  const canScroll = (s, dir) => scrolls(s) && (dir > 0 ? s.scrollTop + s.clientHeight < s.scrollHeight - 2 : s.scrollTop > 2);
  window.addEventListener('wheel', (e) => {
    if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;   // pinch zoom, horizontal gesture: let the browser handle it
    const d = e.deltaY, dir = d > 0 ? 1 : -1, now = performance.now();
    const fresh = now - lastWheel > 180 || Math.abs(d) > Math.abs(lastDelta) * 1.5 + 6;   // a new gesture, not the momentum of the previous one
    lastWheel = now; lastDelta = d;
    const s = slides[cur], notch = isNotch(e);
    if (!moving && !story.canStep(s, dir) && canScroll(s, dir)) { locked = true; calmUntil = now + 320; return; }   // the screen scrolls inside first
    e.preventDefault();
    if (Math.abs(d) < 3) return;
    if (moving) { if (notch) keep(dir); return; }
    // a mouse: a flick of several notches is one gesture, but turning the wheel steadily goes on, screen after screen.
    // a trackpad: the momentum of the gesture is ignored until a new one starts
    if (notch ? now < calmUntil : locked && !fresh) return;
    advance(dir);
  }, { passive: false });
  window.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const tag = document.activeElement?.tagName ?? '';
    if (/INPUT|TEXTAREA|SELECT|BUTTON/.test(tag) && e.key === ' ') return;
    const k = e.key;
    let dir = 0;
    if (k === 'ArrowDown' || k === 'PageDown' || (k === ' ' && !e.shiftKey)) dir = 1;
    else if (k === 'ArrowUp' || k === 'PageUp' || (k === ' ' && e.shiftKey)) dir = -1;
    else if (k === 'Home') { e.preventDefault(); return goTo(0); }
    else if (k === 'End') { e.preventDefault(); return goTo(slides.length - 1); }
    if (!dir) return;
    e.preventDefault();
    if (moving) { if (!e.repeat) keep(dir); return; }
    const s = slides[cur];
    if (story.step(s, dir)) return;
    if (canScroll(s, dir)) s.scrollBy({ top: dir * s.clientHeight * 0.8, behavior: reduced ? 'auto' : 'smooth' });
    else goTo(cur + dir);
  });
  // "Skip to content": the first experience, whose screen receives focus (the next Tab starts from there)
  document.querySelector('.skip-link')?.addEventListener('click', (e) => { e.preventDefault(); goTo(1); slides[1].focus({ preventScroll: true }); });
  // keyboard: Tab to a link on another screen (the footer, for instance) takes the stage there
  document.addEventListener('focusin', (e) => {
    const s = e.target instanceof Element ? e.target.closest('.slide') : null;
    const i = s ? slides.indexOf(s) : -1;
    if (i >= 0 && i !== cur) goTo(i, true);
  });
}

// a window made too small for the stage (or large enough again) changes mode: once the resize has settled, the page
// reloads on the same screen. Dragging the edge back and forth reloads nothing.
let modeTimer = 0;
window.matchMedia(STAGE).addEventListener('change', () => {
  clearTimeout(modeTimer);
  modeTimer = setTimeout(() => {
    if (matches(STAGE) === stage || !slides.length) return;
    const at = stage ? cur : Math.max(0, slides.findIndex((s) => s.getBoundingClientRect().bottom > window.innerHeight * 0.4));
    try { sessionStorage.setItem(RESUME, String(at)); } catch (e) { /* private window: back to the home screen */ }
    history.scrollRestoration = 'manual';   // the browser would put the page back at the top, over the screen resumed below
    location.reload();
  }, 350);
});
if (!stage) {
  const at = resumeAt();
  if (at) window.addEventListener('load', () => { slides[at]?.scrollIntoView({ block: 'start' }); setTimeout(() => { history.scrollRestoration = 'auto'; }, 1000); }, { once: true });
}
