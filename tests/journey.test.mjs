import test from 'node:test';
import assert from 'node:assert/strict';
import { route, cityOf, kmBetween, kmTo } from '../public/journey-data.js';

test('84 different cities, each with real coordinates', () => {
  const r = route(84);
  assert.equal(r.length, 84);
  assert.equal(new Set(r.map((c) => c.name)).size, 84);
  for (const c of r) assert.ok(c.name && Math.abs(c.lat) <= 90 && Math.abs(c.lon) <= 180, JSON.stringify(c));
});

test('shorter and longer programmes keep the first and last city', () => {
  for (const n of [1, 2, 30, 83, 100]) {
    const r = route(n);
    assert.equal(r.length, n);
    assert.ok(r.every((c) => Number.isFinite(c.lat) && Number.isFinite(c.lon)), `${n} days`);
    assert.equal(r[0].name, cityOf(1).name);
    if (n > 1) assert.equal(r.at(-1).name, cityOf(84).name);
  }
});

test('days outside the programme stay on the route', () => {
  assert.equal(cityOf(0).name, cityOf(1).name);
  assert.equal(cityOf(999).name, cityOf(84).name);
});

test('distances: Mumbai to Pune is about 120 km, and the trip only grows', () => {
  assert.ok(Math.abs(kmBetween(cityOf(1), cityOf(2)) - 120) < 10);
  let last = 0;
  assert.equal(kmTo(1), 0);
  for (let d = 2; d <= 84; d++) { const k = kmTo(d); assert.ok(k > last, `day ${d}`); last = k; }
  assert.ok(last > 40075, 'at least once around the Earth');
});
