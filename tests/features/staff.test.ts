import { describe, expect, it } from 'vitest';
import { parseStaff } from '@/lib/staff';

describe('parseStaff', () => {
  it('groups people under headings and splits off the role', () => {
    expect(parseStaff('Asha - Director\n\nArbiters:\nBen - Chief - Hall A\nChi')).toEqual([
      { title: '', people: [{ name: 'Asha', role: 'Director' }] },
      { title: 'Arbiters', people: [{ name: 'Ben', role: 'Chief - Hall A' }, { name: 'Chi', role: '' }] },
    ]);
  });

  it('drops empty groups and missing text', () => {
    expect(parseStaff('Volunteers:')).toEqual([]);
    expect(parseStaff(undefined)).toEqual([]);
  });
});
