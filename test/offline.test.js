const test = require('node:test'), assert = require('node:assert/strict');
const { DAY, verified, touch, evaluate } = require('../offline');
const T0 = Date.UTC(2026, 11, 9, 12, 0, 0);
const base = () => verified(null, { uid: 'u1', name: 'Jak' }, T0);

test('online is always handled by the server check', () => assert.equal(evaluate(null, T0, true).state, 'online'));
test('no pass while offline', () => assert.equal(evaluate(null, T0, false).state, 'none'));
test('just verified, offline: 7 days left', () => { const r = evaluate(base(), T0 + 1000, false); assert.equal(r.state, 'grace'); assert.equal(r.daysLeft, 7); assert.equal(r.warn, false); });
test('day 3: 4 days left', () => assert.equal(evaluate(base(), T0 + 3 * DAY, false).daysLeft, 4));
test('day 5: warns', () => { const r = evaluate(base(), T0 + 5 * DAY + 1000, false); assert.equal(r.state, 'grace'); assert.equal(r.daysLeft, 2); assert.equal(r.warn, true); });
test('day 6.9 still allowed', () => { const r = evaluate(base(), T0 + 6.9 * DAY, false); assert.equal(r.state, 'grace'); assert.equal(r.daysLeft, 1); });
test('day 7 exactly is expired', () => assert.equal(evaluate(base(), T0 + 7 * DAY, false).state, 'expired'));
test('day 8 is expired', () => assert.equal(evaluate(base(), T0 + 8 * DAY, false).state, 'expired'));
test('clock moved back is caught', () => {
  const p = touch(base(), T0 + 6 * DAY);                    // we saw day 6
  assert.equal(evaluate(p, T0 + 1 * DAY, false).state, 'clock');   // now the clock says day 1
});
test('small clock adjustments are ignored', () => {
  const p = touch(base(), T0 + 2 * DAY);
  assert.equal(evaluate(p, T0 + 2 * DAY - 60 * 1000, false).state, 'grace');
});
test('verifying again restarts the 7 days', () => {
  const p = verified(touch(base(), T0 + 6 * DAY), { uid: 'u1', name: 'Jak' }, T0 + 6 * DAY);
  assert.equal(evaluate(p, T0 + 6 * DAY + 1000, false).daysLeft, 7);
});
test('touch never moves backwards', () => assert.equal(touch({ uid: 'u', lastVerified: T0, maxSeen: T0 + 5 }, T0).maxSeen, T0 + 5));
test('broken pass is treated as none', () => assert.equal(evaluate({ uid: '', lastVerified: NaN }, T0, false).state, 'none'));
