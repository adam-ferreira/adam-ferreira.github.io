// The phones without WebGL: the same scene in CSS 3D. Each phone is a stack of rounded plates (its thickness), its glass
// and its screen, a 2D canvas on which the same test plays (hero-screen.js); the pose, the lens and the moves are those of
// the WebGL view (phones-gl.js). Loaded only when WebGL is refused, or while a lost graphics context has not come back.
import { accent } from './common.js';
import { SW, SH, drawBase, drawAtlas, screenList } from './hero-screen.js';
import { VIEW, ROOM } from './phones-gl.js';

const W = 0.8, SCREEN_W = 0.725, SCREEN_H = SCREEN_W * SH / SW, H = SCREEN_H + 0.075, D = 0.085, LAYERS = 9;
const FRAME_MS = 45;   // the screen is repainted by the processor: about 20 times a second is enough for the test

const css = (el, style) => { Object.assign(el.style, style); return el; };
const div = (cls, style = {}) => { const d = document.createElement('div'); d.className = cls; return css(d, style); };
const rgba = ([r, g, b, a]) => `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${a})`;

// sizes in em: one em is one unit of the scene, so a new size is one font-size
function buildPhone({ x, y, z, ry, rz, island }) {
  const g = div('p3d', { transform: `translate3d(${x}em,${-y}em,${z}em) rotateY(${ry}rad) rotateZ(${-rz}rad)` });
  const plate = (w, h, r, depth, cls) => {
    const d = div(cls, { width: `${w}em`, height: `${h}em`, marginLeft: `${-w / 2}em`, marginTop: `${-h / 2}em`, borderRadius: `${r}em`, transform: `translateZ(${depth}em)` });
    g.append(d); return d;
  };
  for (let i = 0; i < LAYERS; i++) {
    const u = i / (LAYERS - 1), inset = 0.014 * Math.abs(2 * u - 1) ** 3;   // rounded edges
    plate(W - 2 * inset, H - 2 * inset, 0.125 - inset, (u - 0.5) * D, `p3d-body${i === 0 ? ' p3d-back' : ''}`);
  }
  plate(W - 0.028, H - 0.028, 0.11, D / 2 + 0.002, 'p3d-glass');
  const face = plate(SCREEN_W, SCREEN_H, 0.085, D / 2 + 0.004, 'p3d-screen');
  const canvas = document.createElement('canvas'); canvas.width = SW; canvas.height = SH;
  face.append(canvas, div(island ? 'p3d-island' : 'p3d-hole'));
  const bumpH = island ? 0.3 : 0.42, bump = div('p3d-bump', { width: '.3em', height: `${bumpH}em`, left: `${-W / 2 + 0.07}em`, top: `${-H / 2 + 0.07}em`, transform: `translateZ(${-D / 2 - 0.02}em) rotateY(180deg)` });
  for (const [l, t] of island ? [[0.04, 0.04], [0.16, 0.16]] : [[0.1, 0.02], [0.1, 0.155], [0.1, 0.29]]) bump.append(div('p3d-lens', { left: `${l}em`, top: `${t}em` }));
  g.append(bump);
  return { g, ctx: canvas.getContext('2d') };
}

export function createCssView(canvas, { overlay, sc: first, instant }) {
  const box = div(`phones-css${overlay ? ' is-overlay' : ''}`); box.setAttribute('aria-hidden', 'true');
  const spin = div('p3d'), phones = div('p3d'), scene = div('p3d-scene');
  const android = buildPhone({ x: 0.46, y: 0.14, z: -0.34, ry: -0.05, rz: 0.035, island: false });
  const ios = buildPhone({ x: -0.36, y: -0.07, z: 0.32, ry: 0.06, rz: -0.02, island: true });
  phones.append(android.g, ios.g); spin.append(phones); scene.append(spin); box.append(scene);
  canvas.after(box);

  let sc, base, atlas, ratio, painted = -1e9, side = 0;
  const tinted = document.createElement('canvas');
  const setScenario = (next) => {
    sc = next; base = drawBase(sc); atlas = drawAtlas(sc); ratio = atlas.canvas.width / atlas.w; painted = -1e9;
    box.style.setProperty('--phone', sc.body || accent());
  };
  function cellImage(p) {   // a tinted cell: the white drawing takes its colour
    const { x, y, w, h } = p.cell;
    if (!p.tint) return [atlas.canvas, x * ratio, y * ratio, w * ratio, h * ratio];
    tinted.width = w; tinted.height = h;
    const g = tinted.getContext('2d');
    g.drawImage(atlas.canvas, x * ratio, y * ratio, w * ratio, h * ratio, 0, 0, w, h);
    g.globalCompositeOperation = 'source-in'; g.fillStyle = rgba(p.tint); g.fillRect(0, 0, w, h);
    return [tinted, 0, 0, w, h];
  }
  function show(t) {
    const now = performance.now();
    if (now - painted < FRAME_MS) return;
    painted = now;
    const g = ios.ctx;
    g.globalAlpha = 1; g.drawImage(base, 0, 0, SW, SH);
    for (const p of screenList(t, sc, atlas.cells)) {
      if (!(p.alpha > 0)) continue;
      g.globalAlpha = p.alpha;
      if (p.box) {
        const { x, y, w, h, r } = p.box;
        g.beginPath(); g.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
        g.fillStyle = rgba(p.fill); g.fill();
        if (p.line) { g.strokeStyle = rgba(p.line); g.lineWidth = p.lineW; g.stroke(); }
      } else g.drawImage(...cellImage(p), p.x, p.y, p.cell.w, p.cell.h);
    }
    android.ctx.drawImage(ios.ctx.canvas, 0, 0);
  }
  setScenario(first); show(instant);

  return {
    lost: () => false, frame() {}, async prepare() {}, setScenario, show,
    fit(size) {
      side = overlay ? Math.ceil(size * ROOM) : canvas.clientHeight;
      css(box, overlay ? { width: `${side}px`, height: `${side}px` } : {});
      const unit = side / (overlay ? ROOM : 1) / VIEW;
      scene.style.fontSize = `${unit.toFixed(3)}px`; box.style.perspective = `${(5.5 * unit).toFixed(1)}px`;
    },
    draw(p) {
      let scale = p.spinScale;
      if (overlay && p.at) {
        box.style.transform = `translate3d(${(p.at.x - side / 2).toFixed(2)}px,${(p.at.y - side / 2 - p.spinY * p.at.s / VIEW).toFixed(2)}px,0)`;
        scale *= p.at.s * ROOM / side;
      }
      spin.style.transform = `translateY(${overlay ? 0 : (-p.spinY).toFixed(4)}em) scale3d(${scale.toFixed(4)},${scale.toFixed(4)},${scale.toFixed(4)}) rotateY(${p.spin.toFixed(4)}rad)`;
      phones.style.transform = `translateY(${(-p.y).toFixed(4)}em) rotateX(${(-p.rx).toFixed(4)}rad) rotateY(${p.ry.toFixed(4)}rad)`;
      box.style.visibility = p.shown ? '' : 'hidden';
    },
    ready(on) { box.classList.toggle('is-ready', on); },
    remove() { box.remove(); },
  };
}
