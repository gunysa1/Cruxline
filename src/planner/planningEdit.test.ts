import { describe, expect, it } from 'vitest';
import {
  addRule, addSlot, defaultPlanning, hasRule, normalizePlanning, planningIssues, removeRule, removeSlot,
  toggleRule, updateRule, updateSlot, MAX_SLOTS,
} from './planningEdit';

const base = () => defaultPlanning('a1');

describe('defaultPlanning', () => {
  it('uses the brief defaults', () => {
    expect(base()).toMatchObject({ athleteId: 'a1', slots: [], rules: [{ type: 'maxConsecutive', days: 3 }], maxGroupsPerSession: 2, googleCalendarId: '' });
  });
  it('returns fresh arrays', () => {
    expect(base().rules).not.toBe(base().rules);
  });
});

describe('slot helpers', () => {
  it('adds, updates, removes', () => {
    let p = addSlot(base(), 2);
    expect(p.slots).toEqual([{ dayIndex: 2, startTime: '', endTime: '', place: '', label: '' }]);
    p = updateSlot(p, 0, { startTime: '18:00' });
    expect(p.slots[0].startTime).toBe('18:00');
    expect(removeSlot(p, 0).slots).toEqual([]);
  });
  it('caps at MAX_SLOTS', () => {
    let p = base();
    for (let i = 0; i < MAX_SLOTS + 3; i++) p = addSlot(p);
    expect(p.slots).toHaveLength(MAX_SLOTS);
  });
});

describe('rule helpers', () => {
  it('toggles unique rules', () => {
    let p = toggleRule(base(), 'maxConsecutive');
    expect(hasRule(p, 'maxConsecutive')).toBe(false);
    p = toggleRule(p, 'taperBeforeCompetition');
    expect(p.rules).toEqual([{ type: 'taperBeforeCompetition', days: 2 }]);
  });
  it('adds, updates, removes', () => {
    let p = addRule(base(), 'beforeRest', 'intervals');
    p = updateRule(p, 1, { type: 'beforeRest', group: 'x' });
    expect(p.rules[1]).toEqual({ type: 'beforeRest', group: 'x' });
    expect(removeRule(p, 1).rules).toHaveLength(1);
  });
});

describe('normalizePlanning', () => {
  it('clamps, trims and drops invalid parts', () => {
    const p = normalizePlanning({
      ...base(),
      maxGroupsPerSession: 99,
      slots: [{ dayIndex: 9, startTime: '7:00', endTime: '19:00', place: '  gym ', label: '' }],
      rules: [
        { type: 'maxConsecutive', days: 0 },
        { type: 'maxConsecutive', days: 5 },
        { type: 'notDayAfter', group: 'campus', afterGroup: '' },
        { type: 'notDayAfter', group: ' campus ', afterGroup: 'endurance' },
        { type: 'beforeRest', group: '  ' },
        { type: 'taperBeforeCompetition', days: 40 },
      ],
    });
    expect(p.maxGroupsPerSession).toBe(10);
    expect(p.slots).toEqual([{ dayIndex: 6, startTime: '', endTime: '', place: 'gym', label: '' }]);
    expect(p.rules).toEqual([
      { type: 'maxConsecutive', days: 1 },
      { type: 'notDayAfter', group: 'campus', afterGroup: 'endurance' },
      { type: 'taperBeforeCompetition', days: 14 },
    ]);
  });
  it('drops end <= start but keeps valid times', () => {
    const s = (a: string, b: string) => normalizePlanning({ ...base(), slots: [{ dayIndex: 1, startTime: a, endTime: b, place: '', label: '' }] }).slots[0];
    expect(s('18:00', '17:00')).toMatchObject({ startTime: '18:00', endTime: '' });
    expect(s('', '17:00')).toMatchObject({ startTime: '', endTime: '' });
    expect(s('18:00', '19:30')).toMatchObject({ startTime: '18:00', endTime: '19:30' });
  });
  it('preserves googleCalendarId and identity', () => {
    const p = normalizePlanning({ ...base(), teamId: 't', coachId: 'c', googleCalendarId: 'cal@group' });
    expect(p).toMatchObject({ teamId: 't', coachId: 'c', googleCalendarId: 'cal@group' });
  });
});

describe('planningIssues', () => {
  it('flags time and rule problems', () => {
    const p = {
      ...base(),
      slots: [
        { dayIndex: 1, startTime: '18:00', endTime: '17:00', place: '', label: '' },
        { dayIndex: 1, startTime: '', endTime: '17:00', place: '', label: '' },
      ],
      rules: [{ type: 'beforeRest' as const, group: '' }],
    };
    expect(planningIssues(p).sort()).toEqual(['ruleIncomplete', 'slotEndBeforeStart', 'slotEndWithoutStart']);
    expect(planningIssues(base())).toEqual([]);
  });
});
