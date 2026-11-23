import { describe, expect, it } from 'vitest';
import { CODE_ALPHABET, formatCode, generateCode, hashCode, normalizeCode } from '@/lib/auth/access-code';

describe('access code helpers', () => {
  it('codes use an unambiguous alphabet and the configured length', () => {
    expect(CODE_ALPHABET).toHaveLength(31);
    for (const bad of ['0', 'O', '1', 'I', 'L']) expect(CODE_ALPHABET).not.toContain(bad);
    for (let i = 0; i < 200; i++) expect(generateCode()).toMatch(/^[2-9A-HJKMNP-Z]{10}$/);
    expect(generateCode(6)).toHaveLength(6);
  });
  it('codes do not repeat (about 50 bits each)', () => {
    expect(new Set(Array.from({ length: 2000 }, () => generateCode())).size).toBe(2000);
  });
  it('typed codes are forgiving about case, spaces and dashes', () => {
    expect(normalizeCode(' abcde-fghjk ')).toBe('ABCDEFGHJK');
    expect(formatCode('ABCDEFGHJK')).toBe('ABCDE-FGHJK');
  });
  it('the hash depends on the secret, so a copy of the table alone is not enough to check guesses', () => {
    expect(hashCode('ABCDEFGHJK', 'p1')).toBe(hashCode('ABCDEFGHJK', 'p1'));
    expect(hashCode('ABCDEFGHJK', 'p1')).not.toBe(hashCode('ABCDEFGHJK', 'p2'));
    expect(hashCode('ABCDEFGHJK', 'p1')).toMatch(/^[0-9a-f]{64}$/);
  });
});
