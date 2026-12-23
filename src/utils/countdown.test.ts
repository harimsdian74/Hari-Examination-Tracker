import test from 'node:test';
import assert from 'node:assert/strict';
import { getCountdownParts, isoToIstLocalInput, istLocalInputToIso, padTwo } from './countdown';

test('getCountdownParts accurately splits future timestamp into d/h/m/s', () => {
  const base = new Date('2027-03-01T10:00:00+05:30').getTime();
  const target = '2027-03-03T10:00:00+05:30';
  const parts = getCountdownParts(target, base);
  assert.equal(parts.days, 2);
  assert.equal(parts.hours, 0);
  assert.equal(parts.minutes, 0);
  assert.equal(parts.seconds, 0);
  assert.equal(parts.isPast, false);
});

test('getCountdownParts handles past targets cleanly', () => {
  const base = new Date('2027-03-04T10:00:00+05:30').getTime();
  const parts = getCountdownParts('2027-03-03T10:00:00+05:30', base);
  assert.equal(parts.isPast, true);
  assert.equal(parts.days, 0);
  assert.equal(parts.totalMs, 0);
});

test('IST local input round-trip preserves 10:00 AM IST', () => {
  const input = isoToIstLocalInput('2027-03-03T10:00:00+05:30');
  assert.equal(input, '2027-03-03T10:00');
  assert.equal(istLocalInputToIso(input), '2027-03-03T10:00:00+05:30');
  assert.equal(padTwo(5), '05');
});
