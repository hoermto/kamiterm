import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sessionCloseAsOf } from '../lib/fn/rsl-weekclose.js';

const dates = ['2026-11-20', '2026-11-23', '2026-11-24', '2026-11-25'];

test('GSW EOD: heutiger Tageskurs zählt erst ab Schluss 16:00 New York + 30 min', () => {
  // Mi 25.11.2026, 15:00 New York (EST = UTC−5) → heute noch offen, Stichtag Di 24.11.
  const open = sessionCloseAsOf(dates, new Date('2026-11-25T20:00:00Z'));
  assert.equal(open.asOf, '2026-11-24');
  assert.equal(open.last, '2026-11-25');
  assert.equal(open.partial, true);
  assert.equal(open.settleAt, '2026-11-25T21:30:00.000Z');
  // 16:29 noch offen, 16:30 abgeschlossen
  assert.equal(sessionCloseAsOf(dates, new Date('2026-11-25T21:29:00Z')).asOf, '2026-11-24');
  const done = sessionCloseAsOf(dates, new Date('2026-11-25T21:30:00Z'));
  assert.equal(done.asOf, '2026-11-25');
  assert.equal(done.partial, false);
});

test('GSW EOD: vor Handelsbeginn, Wochenende, Sommerzeit', () => {
  // Mo 23.11. 08:00 New York, Kurs für heute noch nicht da → Freitag
  assert.equal(sessionCloseAsOf(dates.slice(0, 1), new Date('2026-11-23T13:00:00Z')).asOf, '2026-11-20');
  // Sa 21.11. → Freitag, nichts offen
  const sat = sessionCloseAsOf(dates.slice(0, 1), new Date('2026-11-21T15:00:00Z'));
  assert.equal(sat.asOf, '2026-11-20'); assert.equal(sat.partial, false);
  // Sommerzeit (EDT = UTC−4): 16:30 New York = 20:30 UTC
  const summer = ['2026-07-14', '2026-07-15'];
  assert.equal(sessionCloseAsOf(summer, new Date('2026-07-15T20:29:00Z')).asOf, '2026-07-14');
  assert.equal(sessionCloseAsOf(summer, new Date('2026-07-15T20:30:00Z')).asOf, '2026-07-15');
  assert.equal(sessionCloseAsOf([], new Date()), null);
});
