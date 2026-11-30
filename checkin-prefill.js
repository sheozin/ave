// checkin-prefill.js
// Event details another app (CueQuote's planner handoff) passes to /checkin as
// URL parameters, used only to prefill the New event dialog. Every value is
// untrusted: trimmed, capped, validated, and dropped when invalid. The page
// writes them with .value / textContent only. Nothing is saved until the user
// presses the dialog's own Create event button.

export const PREFILL_KEYS = ['name', 'date', 'venue', 'city', 'attendees'];
const TEXT_MAX = 120;
const STORE = 'ck_prefill';
// Long enough to confirm an email and come back, short enough not to linger.
const TTL_MS = 24 * 60 * 60 * 1000;

function text(v) {
  if (typeof v !== 'string') return null;
  // Control characters have no place in a name or a venue.
  const s = v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, TEXT_MAX).trim();
  return s || null;
}

function date(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(v + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === v ? v : null;   // rejects 2026-02-31
}

function attendees(v) {
  const s = typeof v === 'number' ? String(v) : typeof v === 'string' ? v.trim() : '';
  if (!/^\d{1,6}$/.test(s)) return null;
  const n = Number(s);
  return n >= 1 && n <= 100000 ? n : null;
}

// Takes URLSearchParams or a plain object (a stored copy). Returns only the
// valid fields, or null when none are.
export function parsePrefill(src) {
  if (!src) return null;
  const get = (k) => (typeof src.get === 'function' ? src.get(k) : src[k]);
  const out = {};
  const name = text(get('name')); if (name) out.name = name;
  const d = date(get('date')); if (d) out.date = d;
  const venue = text(get('venue')); if (venue) out.venue = venue;
  const city = text(get('city')); if (city) out.city = city;
  const n = attendees(get('attendees')); if (n) out.attendees = n;
  return Object.keys(out).length ? out : null;
}

// The dialog has one Venue field: venue and city share it.
export function venueLine(p, max = 160) {
  return [p.venue, p.city].filter(Boolean).join(', ').slice(0, max);
}

// Kept in localStorage, not sessionStorage: the sign-up confirmation link
// usually opens in a new tab, which has an empty sessionStorage.
export function stashPrefill(p, store = globalThis.localStorage, now = Date.now()) {
  try { store.setItem(STORE, JSON.stringify({ at: now, p })); } catch (_) {}
}

// Reads and re-validates the stored copy; anything stale or malformed is null.
export function takePrefill(store = globalThis.localStorage, now = Date.now()) {
  try {
    const raw = store.getItem(STORE);
    if (!raw) return null;
    const { at, p } = JSON.parse(raw);
    if (typeof at !== 'number' || now - at > TTL_MS || now < at) { store.removeItem(STORE); return null; }
    return parsePrefill(p);
  } catch (_) { return null; }
}

export function clearPrefill(store = globalThis.localStorage) {
  try { store.removeItem(STORE); } catch (_) {}
}
