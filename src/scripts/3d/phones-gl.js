// The phones drawn by WebGL (hero.js moves them). One of the two views of the scene: phones-css.js draws the same pose
// without WebGL. A view knows how to change its app (setScenario), show an instant of the test (show) and draw a pose.
import { accent as accentColor, createRenderer, onDprChange, watchContextLoss, loadEnv, accentMaterial, adaptiveRatio, nextTask } from './common.js';
import { SW, SH, drawBase, drawAtlas, screenList } from './hero-screen.js';   // the app mock-up drawn on the screens
import { createOverlay } from './screen-overlay.js';   // the test playing over it

/** The lens: 28 degrees seen from 5.5 units, hence VIEW units over the height of the reference square. */
export const VIEW = 2 * 5.5 * Math.tan(14 * Math.PI / 180);
/** Side of the overlay's canvas, in anchor sides: enough for the phones in any pose. A canvas the size of the window
 *  spent most of its pixels on nothing. */
export const ROOM = 1.12;

// ---------- the phones ----------
function roundedRect(THREE, w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
function flat(THREE, w, h, r, mat) {
  const geo = new THREE.ShapeGeometry(roundedRect(THREE, w, h, r), 12);
  const uv = geo.attributes.uv, pos = geo.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) + w / 2) / w, (pos.getY(i) + h / 2) / h);
  return new THREE.Mesh(geo, mat);
}
function slab(THREE, w, h, r, d, bev, mat) {
  const geo = new THREE.ExtrudeGeometry(roundedRect(THREE, w - 2 * bev, h - 2 * bev, Math.max(0.001, r - bev)),
    { depth: d - 2 * bev, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 5, curveSegments: 20 });
  geo.translate(0, 0, -(d - 2 * bev) / 2);
  return new THREE.Mesh(geo, mat);
}
function buildPhone(THREE, { body, glass, black, screenMat, notch }) {
  const sw = 0.725, sh = sw * SH / SW, W = sw + 0.075, H = sh + 0.075, D = 0.085;
  const g = new THREE.Group();
  g.userData.screen = { w: sw, h: sh, z: D / 2 + 0.002 };   // where the test is drawn (screen-overlay.js)
  g.add(slab(THREE, W, H, 0.125, D, 0.02, body));
  const front = flat(THREE, W - 0.028, H - 0.028, 0.11, glass); front.position.z = D / 2 + 0.001; g.add(front);
  const screen = flat(THREE, sw, sh, 0.085, screenMat); screen.position.z = D / 2 + 0.002; g.add(screen);
  const cut = notch === 'island'
    ? flat(THREE, 0.2, 0.056, 0.028, black)
    : new THREE.Mesh(new THREE.CircleGeometry(0.022, 24), black);
  cut.position.set(0, sh / 2 - (notch === 'island' ? 0.058 : 0.05), D / 2 + 0.003); g.add(cut);
  // side buttons
  const btn = (x, y, h) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.014, h, 0.03), body); m.position.set(x, y, 0); g.add(m); };
  btn(W / 2 + 0.004, 0.3, 0.2); btn(-W / 2 - 0.004, 0.44, 0.12); btn(-W / 2 - 0.004, 0.27, 0.12);
  // camera bump on the back
  const bump = slab(THREE, 0.3, notch === 'island' ? 0.3 : 0.42, 0.08, 0.024, 0.008, body);
  bump.position.set(-W / 2 + 0.22, H / 2 - (notch === 'island' ? 0.22 : 0.28), -D / 2 - 0.01); g.add(bump);
  const lens = (x, y) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.026, 32), glass); m.rotation.x = Math.PI / 2; m.position.set(x, y, -D / 2 - 0.022); g.add(m); };
  const bx = bump.position.x, by = bump.position.y;
  if (notch === 'island') { lens(bx - 0.06, by + 0.06); lens(bx + 0.06, by - 0.06); }
  else { lens(bx, by + 0.11); lens(bx, by); lens(bx, by - 0.11); }
  return g;
}

/** `overlay`: the canvas travels over the page (stage mode) instead of filling its own box. Null when no renderer starts. */
export async function createGlView(canvas, { THREE, overlay, sc: first, instant, onLost, onRestored }) {
  const renderer = createRenderer(THREE, { canvas, antialias: true, alpha: true, powerPreference: overlay ? 'high-performance' : 'default' });
  if (!renderer) return null;
  const lost = watchContextLoss(canvas, () => { canvas.classList.remove('is-ready'); onLost(); }, () => { canvas.classList.add('is-ready'); onRestored(); });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
  camera.position.set(0, 0, 5.5);
  scene.add(new THREE.AmbientLight(0xffffff, 0.9));
  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(3, 4, 5); scene.add(key);
  const rim = new THREE.DirectionalLight(0xffd9cc, 1.0); rim.position.set(-4, -1, 2); scene.add(rim);
  const env = loadEnv(THREE);

  // a single screen for both phones: it is the same test, on iOS and Android, at the same moment. The app mock-up is a
  // texture uploaded once per test; the test is drawn over it by the GPU (screen-overlay.js)
  let sc = first, atlas = drawAtlas(sc);
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const tex = new THREE.CanvasTexture(drawBase(sc));
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = aniso;
  await nextTask();
  const graphite = new THREE.MeshStandardMaterial({ color: 0x2b3038, metalness: 0.8, roughness: 0.28, envMap: env, envMapIntensity: 1.2 });
  const androidBody = accentMaterial(THREE, env);   // the Android phone in the client's colour
  androidBody.color.set(sc.body || accentColor());
  const glass = new THREE.MeshStandardMaterial({ color: 0x07080a, metalness: 0.3, roughness: 0.15, envMap: env, envMapIntensity: 0.8 });
  const black = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const screenMat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  const ios = buildPhone(THREE, { body: graphite, glass, black, screenMat, notch: 'island' });
  const android = buildPhone(THREE, { body: androidBody, glass, black, screenMat, notch: 'hole' });
  ios.position.set(-0.36, -0.07, 0.32); ios.rotation.set(0, 0.06, -0.02);
  android.position.set(0.46, 0.14, -0.34); android.rotation.set(0, -0.05, 0.035);
  await nextTask();
  const screen = createOverlay(THREE, [ios, android], aniso); screen.setAtlas(atlas); screen.show(screenList(instant, sc, atlas.cells));
  const phones = new THREE.Group(); phones.add(android, ios);
  const spin = new THREE.Group(); spin.add(phones);   // the full turn when the app changes, the entrance
  scene.add(spin);

  let side = 0, last = null, moved = '';
  const best = () => Math.min(window.devicePixelRatio * 1.5, 2);   // 1.5x on a standard screen, 2x on Retina
  const quality = adaptiveRatio(best, () => { applyRatio(); if (last && !lost()) draw(last); });
  const applyRatio = () => { renderer.setPixelRatio(quality.ratio()); canvas.dataset.ratio = quality.ratio().toFixed(2); };
  function draw(p) {
    last = p;
    if (lost()) return;
    if (overlay && p.at) {   // the canvas follows the anchor; the entrance rises with it, so nothing is cut at its edge
      const k = p.at.s / VIEW, x = p.at.x - side / 2, y = p.at.y - side / 2 - p.spinY * k, next = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0)`;
      if (next !== moved) canvas.style.transform = moved = next;
      spin.scale.setScalar(p.spinScale * p.at.s / side);
    } else { spin.position.y = p.spinY; spin.scale.setScalar(p.spinScale); }
    spin.rotation.y = p.spin; phones.rotation.set(p.rx, p.ry, 0); phones.position.y = p.y;
    spin.visible = p.shown;
    renderer.render(scene, camera);
  }
  const view = {
    lost, draw,
    frame: (dt) => quality.frame(dt),
    /** `size`: the overlay's largest anchor, in pixels. */
    fit(size) {
      const w = overlay ? Math.ceil(size * ROOM) : canvas.clientWidth, h = overlay ? w : canvas.clientHeight;
      if (!w || !h) return;
      applyRatio();
      if (overlay) { side = w; canvas.style.width = canvas.style.height = `${w}px`; }
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    },
    setScenario(next) {
      sc = next; atlas = drawAtlas(sc);
      tex.image = drawBase(sc); tex.needsUpdate = true; screen.setAtlas(atlas);
      androidBody.color.set(sc.body || accentColor());
    },
    show: (t) => screen.show(screenList(t, sc, atlas.cells)),
    async prepare() {
      await renderer.compileAsync(scene, camera);   // shaders compiled off the main thread where the browser allows it: no frozen frame
      renderer.initTexture(tex); await nextTask();   // the screen's upload on its own, before the first frame
    },
    ready(on) { canvas.classList.toggle('is-ready', on); },
  };
  onDprChange(() => { applyRatio(); if (last) draw(last); });
  return view;
}
