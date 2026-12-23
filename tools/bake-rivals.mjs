// Records the three rivals by riding the course with the test rider. Run again after changing the course or physics: node tools/bake-rivals.mjs
import fs from 'fs'; import { Course } from '../src/course.js'; import { Rider, autopilot } from '../src/physics.js'; import { wrapPi } from '../src/util.js';
const c = new Course(), out = [];
for (const [name, skill, lag, jit, slow] of [['Nico', 0.0, 0.2, 0.5, 0.86], ['Vale', 0.35, 0.12, 0.25, 0.97], ['El Rayo', 0.85, 0.06, 0, 1]]) {
  const r = new Rider(c), g = []; let t = 0, crashes = 0; while (r.s < c.length - 20 && t < 200) { if (g.length / 15 <= t) g.push([r.s, r.u, r.y - c.lineY(r.s), wrapPi(r.yaw - c.heading(r.s)), r.pitch, r.lean].map((x) => Math.round(x * 100) / 100)); const a = autopilot(r, skill, jit, lag); if (slow < 1) { a.pedal *= r.speed > 15 * slow ? 0 : 1; if (r.speed > 17 * slow) a.brake = Math.max(a.brake, 0.3); } r.update(1 / 60, a); t += 1 / 60; for (const [e, d] of r.ev.splice(0)) if (e === 'crash') { crashes++; console.log('  crash', d, r.s.toFixed(0)); } if (r.crash) break; }
  const i = g.findIndex((q) => q[0] >= c.finishS); console.log(name, 'finish', (i / 15).toFixed(1), 's, crashes', crashes); out.push({ name, t: i / 15, g });
}
fs.writeFileSync(new URL('../public/assets/rivals.json', import.meta.url), JSON.stringify(out));
