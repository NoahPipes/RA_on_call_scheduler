import { describe, expect, it } from 'vitest';
import { normalizeEmail } from '@/lib/auth/email';
import { isSessionTooOld, signedInAt } from '@/lib/auth/session-age';
import { parseRosterText } from '@/lib/roster/parse';

describe('normalizeEmail', () => {
  it('trims and lower-cases', () => {
    expect(normalizeEmail('  Ada.Lovelace@Example.EDU ')).toBe('ada.lovelace@example.edu');
  });
  it('rejects non-emails', () => {
    for (const bad of ['', 'noah', 'noah@', '@x.edu', 'a b@x.edu', 'noah@x']) expect(normalizeEmail(bad)).toBeNull();
  });
});

describe('30-day session limit', () => {
  const day = 86_400_000;
  const signedIn = Date.UTC(2026, 8, 1) / 1000;
  const claims = { amr: [{ method: 'otp', timestamp: signedIn }] };
  it('reads the sign-in time from the amr claim', () => {
    expect(signedInAt(claims)).toBe(signedIn);
    expect(signedInAt({ amr: ['otp'] })).toBeNull();
    expect(signedInAt({})).toBeNull();
  });
  it('expires after 30 days, not before', () => {
    expect(isSessionTooOld(claims, signedIn * 1000 + 29 * day, 30)).toBe(false);
    expect(isSessionTooOld(claims, signedIn * 1000 + 31 * day, 30)).toBe(true);
    expect(isSessionTooOld({}, Date.now(), 30)).toBe(false);
  });
});

describe('parseRosterText', () => {
  it('accepts the common pasted shapes', () => {
    const { entries, errors } = parseRosterText(
      [
        'Name,Email',
        'Aaron Adams, aaron@umsystem.edu',
        'Maya Brooks <Maya@Missouri.edu>',
        'Jordan\tChen\tjordan.chen@umsystem.edu',
        'priya.patel@umsystem.edu',
        '',
        'Mary Ann Smith, mas@umsystem.edu',
      ].join('\n'),
    );
    expect(errors).toEqual([]);
    expect(entries).toEqual([
      { firstName: 'Aaron', lastName: 'Adams', email: 'aaron@umsystem.edu' },
      { firstName: 'Maya', lastName: 'Brooks', email: 'maya@missouri.edu' },
      { firstName: 'Jordan', lastName: 'Chen', email: 'jordan.chen@umsystem.edu' },
      { firstName: 'Priya', lastName: '', email: 'priya.patel@umsystem.edu' },
      { firstName: 'Mary', lastName: 'Ann Smith', email: 'mas@umsystem.edu' },
    ]);
  });
  it('reports bad lines and duplicates without dropping good ones', () => {
    const { entries, errors } = parseRosterText('Aaron, aaron@x.edu\njust a name\nAaron again, AARON@x.edu');
    expect(entries).toHaveLength(1);
    expect(errors).toEqual([
      'Line 2: no email address found in "just a name".',
      'Line 3: aaron@x.edu is listed twice.',
    ]);
  });
});
