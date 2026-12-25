// Without WebGL, a flat logo still gets a real volume: copies of its image stacked behind it in CSS 3D, darkened like the
// sides of the WebGL version. Same manners: it tilts now and then, follows the mouse when hovered, can be grabbed and
// thrown, then straightens up. The original image stays in place, in front: at rest nothing differs from the flat logo.
import { reduced, norm, makeGrabbable, watchVisible, Hint } from './common.js';

const root = document.documentElement;

/** `el`: the mark, or an image (`wrap`: it is put in a span of its own, when its parent already has transforms).
 *  `depth` in pixels, `layers` copies, `order` in the series of hint gestures, `grab`: what the pointer takes hold of. */
export function extrude(el, { depth, layers, order, wrap = false, grab = null }) {
  if (wrap) { const s = document.createElement('span'); s.className = 'extruded-wrap'; el.replaceWith(s); s.append(el); el = s; }
  const faces = [...el.querySelectorAll('img')];
  for (let i = 1; i <= layers; i++) for (const img of faces) {
    const c = img.cloneNode();
    c.alt = ''; c.setAttribute('aria-hidden', 'true'); c.classList.add('extruded-side');
    if (i === layers) c.classList.add('extruded-back');
    c.style.transform = `translateZ(${(-depth * i / layers).toFixed(2)}px)`;
    el.append(c);
  }
  el.classList.add('is-extruded');
  el.style.transformOrigin = `50% 50% ${-depth / 2}px`;
  const cube = depth > el.offsetHeight * 0.6, lim = cube ? Infinity : 1.1;
  const rot = { x: 0, y: 0 }, vel = { x: 0, y: 0 }, aim = { x: 0, y: 0 };
  const paint = () => { el.style.transform = rot.x || rot.y ? `perspective(600px) rotateX(${(-rot.x).toFixed(4)}rad) rotateY(${rot.y.toFixed(4)}rad)` : ''; };
  const clamp = () => { rot.x = Math.max(-lim, Math.min(lim, rot.x)); rot.y = Math.max(-lim, Math.min(lim, rot.y)); };
  const hold = grab ?? el;
  const g = makeGrabbable(hold, {
    cls: 'is-grabbed', accept: (e) => e.button === 0, clickSlop: 5,
    onGrab: () => { vel.x = vel.y = 0; hint.stop(8000); },
    onDrag: (dx, dy) => { vel.x = dy * -0.02; vel.y = dx * 0.02; rot.x += vel.x; rot.y += vel.y; clamp(); paint(); },
  });
  const hint = new Hint(el, { t: { value: 0 }, w: { value: 1 }, a: { value: 0 } }, order, 1, cube ? 0.7 : 0.5);
  let hover = false;
  hold.addEventListener('pointermove', (e) => {
    const r = hold.getBoundingClientRect(); hover = true;
    aim.y = ((e.clientX - r.left) / r.width - 0.5) * 0.9; aim.x = -((e.clientY - r.top) / r.height - 0.5) * 0.6;
  });
  hold.addEventListener('pointerleave', () => { hover = false; aim.x = aim.y = 0; });
  if (reduced()) return;
  const visible = watchVisible(el), slide = el.closest('.slide');
  let last = 0, painted = '';
  (function loop(now) {
    requestAnimationFrame(loop);
    if (now - last < 15 || !visible() || document.hidden || root.classList.contains('is-moving')) return;
    if (slide && root.classList.contains('stage') && !slide.classList.contains('is-current')) return;
    last = now;
    if (!g.dragging) {
      if (Math.abs(vel.x) > 0.002 || Math.abs(vel.y) > 0.002) { rot.x += vel.x; rot.y += vel.y; clamp(); vel.x *= 0.94; vel.y *= 0.94; }
      else {
        let hx = 0, hy = 0;
        if (!hover && !hint.running && hint.due(now)) hint.begin(now);
        if (hint.running) { const h = hint.step(now); hx = h.x; hy = h.y; }
        const k = hint.running ? 0.3 : 0.08;
        rot.x = norm(rot.x); rot.y = norm(rot.y);
        rot.x += (aim.x + hx - rot.x) * k; rot.y += (aim.y + hy - rot.y) * k;
        if (Math.abs(rot.x) < 0.001 && Math.abs(rot.y) < 0.001 && !hover) rot.x = rot.y = 0;
      }
    }
    const key = `${rot.x.toFixed(3)} ${rot.y.toFixed(3)}`;
    if (key !== painted) { painted = key; paint(); }
  })(performance.now());
}
