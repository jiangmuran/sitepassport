// Watchlist rules: when a watched site is due, and what a recheck should alert about.
// Pure module: no chrome.* and no DOM, so it runs under node --test.
//
// Entry: { host, port, added, grade, score, level, notAfter, checkedAt, triedAt, fails, expiryWarned, lastError }

export const WATCH_EVERY = 23 * 3600000;   // "about once a day" (the hourly alarm absorbs drift)
export const RETRY_AFTER = 3600000;        // after a server/network error, try again in an hour
export const EXPIRY_WARN_DAYS = 14;
export const WATCH_MAX = 100;

const GRADE_RANK = { "A+": 6, A: 5, B: 4, C: 3, D: 2, F: 1 };
export const gradeRank = (g) => GRADE_RANK[g] || 0;

export function isDue(e, now) {
  if (e.triedAt && now - e.triedAt < RETRY_AFTER) return false;
  return !e.checkedAt || now - e.checkedAt >= WATCH_EVERY;
}

const daysLeft = (cert, now) => Math.floor((new Date(cert.notAfter) - now) / 86400000);

/** The server reached us but couldn't reach the site. */
export const siteUnreachable = (audit) => !!(audit && audit.tls && audit.tls.status === "failed");

/**
 * Apply one recheck to an entry.
 * @param {object} e        previous entry
 * @param {{audit?:object, error?:{code:string}, changes?:Array}} r
 * @param {number} now
 * @returns {{entry:object, alerts:Array<{kind:string, params:object}>}}
 */
export function applyCheck(e, r, now) {
  const entry = { ...e, triedAt: now };
  const alerts = [];
  if (r.error) {
    // Our own server failed (offline, rate-limited, bad token…). That says nothing about the site.
    entry.lastError = r.error.code || "network";
    return { entry, alerts };
  }
  const a = r.audit;
  entry.checkedAt = now;
  delete entry.lastError;

  if (siteUnreachable(a)) {
    entry.fails = (e.fails || 0) + 1;
    if (entry.fails === 2) alerts.push({ kind: "down", params: { error: a.tls.error || a.tls.alert || "" } });
    return { entry, alerts: [...alerts, ...changeAlerts(r.changes)] };
  }
  entry.fails = 0;

  if (a && a.grade) {
    if (e.grade && gradeRank(a.grade) < gradeRank(e.grade)) alerts.push({ kind: "grade", params: { from: e.grade, to: a.grade } });
    entry.grade = a.grade;
    entry.score = a.score;
  }
  const c = a && a.certificate;
  if (c && c.notAfter) {
    entry.notAfter = c.notAfter;
    const days = daysLeft(c, now);
    if (days < EXPIRY_WARN_DAYS && e.expiryWarned !== c.notAfter) {
      alerts.push({ kind: days < 0 ? "expired" : "expiring", params: { days: Math.max(days, 0), notAfter: c.notAfter } });
      entry.expiryWarned = c.notAfter;
    }
  }
  return { entry, alerts: [...alerts, ...changeAlerts(r.changes)] };
}

function changeAlerts(changes) {
  const notable = (changes || []).filter((c) => c.notable);
  return notable.length ? [{ kind: "changed", params: { items: notable } }] : [];
}

/** Entry for a newly watched site, optionally seeded from a result the user already has. */
export function newEntry(host, port, now, audit) {
  const e = { host, port: port || 443, added: now, fails: 0 };
  if (audit && !audit.error) {
    e.grade = audit.grade; e.score = audit.score; e.checkedAt = now;
    if (audit.certificate) e.notAfter = audit.certificate.notAfter;
  }
  return e;
}
