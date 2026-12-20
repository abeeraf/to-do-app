import { describe, expect, it } from 'vitest';
import { parseQuickAdd } from './quickAdd';
import { formatDue, nextWeekday } from './dates';

// Fixed "now": Saturday 2026-12-19.
const NOW = '2026-12-19';

describe('parseQuickAdd', () => {
  it('returns plain titles untouched', () => {
    expect(parseQuickAdd('Buy a black hoodie', NOW)).toEqual({ title: 'Buy a black hoodie', due: null, priority: 'none', repeat: null });
  });

  it('parses today / tomorrow', () => {
    expect(parseQuickAdd('Post on LinkedIn today', NOW).due).toBe('2026-12-19');
    expect(parseQuickAdd('Post on LinkedIn tomorrow', NOW)).toMatchObject({ title: 'Post on LinkedIn', due: '2026-12-20' });
  });

  it('parses weekdays as the next occurrence', () => {
    expect(parseQuickAdd('Library visit mon', NOW).due).toBe('2026-12-21');
    expect(parseQuickAdd('Library visit saturday', NOW).due).toBe('2026-12-26');
  });

  it('parses priority tokens', () => {
    expect(parseQuickAdd('System design chapter !high', NOW)).toMatchObject({ title: 'System design chapter', priority: 'high' });
    expect(parseQuickAdd('Order sunscreen !!', NOW).priority).toBe('medium');
  });

  it('parses explicit dates and next week', () => {
    expect(parseQuickAdd('Profile photo 2027-01-10', NOW).due).toBe('2027-01-10');
    expect(parseQuickAdd('Review notes next week', NOW).due).toBe('2026-12-26');
  });

  it('does not eat words that merely contain a token', () => {
    expect(parseQuickAdd('Today show recap', NOW).title).toBe('show recap');
    expect(parseQuickAdd('Monitor setup', NOW)).toMatchObject({ title: 'Monitor setup', due: null });
  });
});

describe('dates', () => {
  it('formats relative due dates', () => {
    expect(formatDue('2026-12-19', NOW)).toBe('Today');
    expect(formatDue('2026-12-20', NOW)).toBe('Tomorrow');
    expect(formatDue('2026-12-18', NOW)).toBe('Yesterday');
  });

  it('finds the next weekday, never today', () => {
    expect(nextWeekday('sat', NOW)).toBe('2026-12-26');
    expect(nextWeekday('xyz', NOW)).toBeNull();
  });
});
