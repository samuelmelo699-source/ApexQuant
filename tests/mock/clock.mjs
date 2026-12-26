// UnderEdge clock: every way ESPN writes it, including the NBA's under-a-minute "23.8" (seconds, not minutes)
import assert from 'node:assert/strict'; import { ueParseClock as f, ueClock } from '../../netlify/functions/_ue_rules.mjs';
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);
near(f('23.8'), 23.8 / 60); near(f('4.2'), 4.2 / 60); near(f('0.0'), 0); near(f(':09'), 9 / 60); near(f('0:23'), 23 / 60); near(f('12:00'), 12); near(f('7'), 7); assert.equal(f(''), null);
near(ueClock('NBA', 2, f('23.8'), 'in').el, 24 - 23.8 / 60); console.log('clock ok');
