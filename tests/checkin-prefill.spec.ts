// tests/checkin-prefill.spec.ts
// /checkin?name=&date=&venue=&city=&attendees= prefills the New event dialog
// (CueQuote planner handoff). Every value is untrusted: this pins the
// trimming, caps and validation, and the stash that carries the values
// through sign-up and email confirmation.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { parsePrefill, venueLine, stashPrefill, takePrefill, clearPrefill } from '../checkin-prefill.js';

const qs = (o: Record<string, string>) => new URLSearchParams(o);
const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m }; };

describe('parsePrefill', () => {
  it('keeps valid values, trimmed', () => {
    expect(parsePrefill(qs({ name: '  Annual Gala ', date: '2027-03-14', venue: 'Hilton', city: 'Warsaw', attendees: '250' })))
      .toEqual({ name: 'Annual Gala', date: '2027-03-14', venue: 'Hilton', city: 'Warsaw', attendees: 250 });
  });
  it('returns null when nothing is valid', () => {
    expect(parsePrefill(qs({}))).toBeNull();
    expect(parsePrefill(qs({ name: '   ', date: 'tomorrow', attendees: 'lots' }))).toBeNull();
  });
  it('caps text at 120 characters', () => {
    const p = parsePrefill(qs({ name: 'a'.repeat(500), venue: 'b'.repeat(121), city: 'c'.repeat(120) }))!;
    expect(p.name).toHaveLength(120); expect(p.venue).toHaveLength(120); expect(p.city).toHaveLength(120);
  });
  it('keeps markup as plain text and strips control characters', () => {
    expect(parsePrefill(qs({ name: '<img src=x onerror=alert(1)>\n\tGala' }))!.name).toBe('<img src=x onerror=alert(1)>  Gala');
  });
  it.each(['2026-02-31', '2026-13-01', '26-10-2026', '2026-1-05', '2026-10-05T00:00', ''])('drops date %s', (d) => {
    expect(parsePrefill(qs({ name: 'X', date: d }))).toEqual({ name: 'X' });
  });
  it.each(['0', '-5', '100001', '1.5', '1e3', '12abc', ' ', '9999999'])('drops attendees %s', (a) => {
    expect(parsePrefill(qs({ name: 'X', attendees: a }))).toEqual({ name: 'X' });
  });
  it('accepts attendees at both ends of the range', () => {
    expect(parsePrefill(qs({ attendees: '1' }))).toEqual({ attendees: 1 });
    expect(parsePrefill(qs({ attendees: '100000' }))).toEqual({ attendees: 100000 });
  });
  it('re-validates a stored object the same way', () => {
    expect(parsePrefill({ name: 7, date: '2027-01-01', attendees: 0 })).toEqual({ date: '2027-01-01' });
  });
});

describe('venueLine', () => {
  it('joins venue and city for the one Venue field, capped at its maxlength', () => {
    expect(venueLine({ venue: 'Hilton', city: 'Warsaw' })).toBe('Hilton, Warsaw');
    expect(venueLine({ city: 'Warsaw' })).toBe('Warsaw');
    expect(venueLine({ venue: 'v'.repeat(120), city: 'c'.repeat(120) })).toHaveLength(160);
  });
});

describe('stash across sign-up', () => {
  it('round-trips, then clears', () => {
    const s = mem();
    stashPrefill({ name: 'Gala', attendees: 40 }, s, 1000);
    expect(takePrefill(s, 2000)).toEqual({ name: 'Gala', attendees: 40 });
    clearPrefill(s);
    expect(takePrefill(s, 2000)).toBeNull();
  });
  it('expires after 24 hours', () => {
    const s = mem();
    stashPrefill({ name: 'Gala' }, s, 0);
    expect(takePrefill(s, 24 * 3600e3 + 1)).toBeNull();
    expect(s.m.size).toBe(0);
  });
  it('treats a tampered or broken stash as nothing', () => {
    const s = mem();
    s.setItem('ck_prefill', 'not json'); expect(takePrefill(s, 0)).toBeNull();
    s.setItem('ck_prefill', JSON.stringify({ at: 0, p: { name: '', date: 'x' } })); expect(takePrefill(s, 1)).toBeNull();
  });
  it('survives storage that throws', () => {
    const bad = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };
    expect(() => stashPrefill({ name: 'X' }, bad as any)).not.toThrow();
    expect(takePrefill(bad as any)).toBeNull();
    expect(() => clearPrefill(bad as any)).not.toThrow();
  });
});

describe('the check-in home page', () => {
  const html = readFileSync('cuedeck-checkin-home.html', 'utf8');
  it('never writes prefill values as HTML', () => {
    expect(html).not.toMatch(/innerHTML|insertAdjacentHTML|outerHTML/);
  });
  it('leaves the next allow-list alone', () => {
    expect(html).toContain("/^\\/checkin\\/(report|dashboard|setup|desk)\\?event=[0-9a-f-]{36}$/i");
  });
});
