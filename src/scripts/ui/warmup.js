// The browser compiles the drawing of a new kind of shape (a gradient of many stops, a glass blur) the first time it
// appears, and the frame waits. Without a graphics card, at 1920x945, the first move of the cursor froze 400 to 650 ms: drawn
// once beforehand, all but transparent, while the page arrives, it takes 117 (measured three times). The availability dot,
// which arrives in the middle of the first screen change, only gains a little (520 -> 430 ms). With a graphics card nothing changes.
// Computers with a mouse only: a phone shows neither.
import { DESKTOP, REDUCED_MOTION, matches } from '../media.js';

if (matches(DESKTOP) && !matches(REDUCED_MOTION)) {
  const box = document.createElement('div');
  box.className = 'warmup'; box.setAttribute('aria-hidden', 'true');
  box.innerHTML = '<span class="status-dot"></span><span class="cursor"><span class="cursor-ball"></span></span><span class="cursor is-hot"><span class="cursor-ball"></span></span>';
  document.body.append(box);
  setTimeout(() => box.remove(), 1200);
}
