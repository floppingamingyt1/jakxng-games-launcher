// Offline-play rules. Pure functions, no Electron, so they can be tested with plain Node.
const DAY = 24 * 60 * 60 * 1000;
const GRACE_DAYS = 7;
const GRACE_MS = GRACE_DAYS * DAY;
const CLOCK_SLACK = 5 * 60 * 1000;     // ignore tiny clock adjustments

// pass = { uid, name, lastVerified, maxSeen }  (all times in ms since 1970)

/** Called after the server confirmed the login (online). */
function verified(pass, user, now) {
  return { uid: String(user.uid), name: String(user.name || ''), lastVerified: now, maxSeen: Math.max(now, (pass && pass.maxSeen) || 0) };
}

/** Remember the latest time we have seen, so a clock moved backwards can be spotted. */
function touch(pass, now) {
  if (!pass) return pass;
  return { ...pass, maxSeen: Math.max(pass.maxSeen || 0, now) };
}

/**
 * What may the player do right now?
 *  online  -> 'online'  (the page must still ask the server to confirm the login)
 *  offline -> 'none' | 'clock' | 'expired' | 'grace' (with msLeft / daysLeft / warn)
 */
function evaluate(pass, now, online) {
  if (online) return { state: 'online' };
  if (!pass || !pass.uid || !isFinite(pass.lastVerified)) return { state: 'none' };
  if (now < (pass.maxSeen || 0) - CLOCK_SLACK || now < pass.lastVerified - CLOCK_SLACK) return { state: 'clock' };
  const msLeft = pass.lastVerified + GRACE_MS - now;
  if (msLeft <= 0) return { state: 'expired' };
  const daysLeft = Math.ceil(msLeft / DAY);
  return { state: 'grace', msLeft, daysLeft, warn: daysLeft <= 2, name: pass.name };
}

module.exports = { DAY, GRACE_DAYS, GRACE_MS, CLOCK_SLACK, verified, touch, evaluate };
