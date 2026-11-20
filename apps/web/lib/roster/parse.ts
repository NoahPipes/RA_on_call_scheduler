/**
 * Parses a pasted roster: one person per line, in any of these shapes
 * (copied from a spreadsheet, an email, or typed):
 *   Noah Pipes, noah@umsystem.edu
 *   Noah Pipes <noah@umsystem.edu>
 *   Noah<TAB>Pipes<TAB>noah@umsystem.edu
 *   noah@umsystem.edu            (name left blank → taken from the email)
 */
import { normalizeEmail } from '@/lib/auth/email';

export type RosterEntry = { firstName: string; lastName: string; email: string };
export type ParsedRoster = { entries: RosterEntry[]; errors: string[] };

const EMAIL_TOKEN = /[^\s<>(),;:"]+@[^\s<>(),;:"]+\.[^\s<>(),;:"]+/;

export function parseRosterText(text: string): ParsedRoster {
  const entries: RosterEntry[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const m = EMAIL_TOKEN.exec(line);
    if (!m) {
      if (i === 0 && /e-?mail/i.test(line)) return; // header row
      errors.push(`Line ${i + 1}: no email address found in "${line}".`);
      return;
    }
    const email = normalizeEmail(m[0]);
    if (!email) {
      errors.push(`Line ${i + 1}: "${m[0]}" is not a valid email.`);
      return;
    }
    if (seen.has(email)) {
      errors.push(`Line ${i + 1}: ${email} is listed twice.`);
      return;
    }
    seen.add(email);
    const rest = (line.slice(0, m.index) + ' ' + line.slice(m.index + m[0].length)).replace(/[<>"]/g, ' ');
    const fields = rest.split(/[\t,;]+/).map((f) => f.trim()).filter(Boolean);
    let firstName = '';
    let lastName = '';
    if (fields.length >= 2) {
      [firstName, lastName] = [fields[0]!, fields.slice(1).join(' ')];
    } else if (fields.length === 1) {
      const words = fields[0]!.split(/\s+/);
      firstName = words[0]!;
      lastName = words.slice(1).join(' ');
    } else {
      firstName = capitalize(email.split('@')[0]!.split(/[._-]/)[0]!);
    }
    entries.push({ firstName: firstName.slice(0, 60), lastName: lastName.slice(0, 60), email });
  });
  return { entries, errors };
}

function capitalize(s: string): string {
  return s ? s[0]!.toUpperCase() + s.slice(1) : s;
}
