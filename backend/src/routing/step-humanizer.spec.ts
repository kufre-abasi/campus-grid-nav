import { humanizeStep, haversine } from './step-humanizer';

describe('humanizeStep', () => {
  it('labels depart steps', () => {
    const s = humanizeStep({ maneuver: { type: 'depart', modifier: 'north' }, name: 'Main St' });
    expect(s.icon).toBe('depart');
    expect(s.instruction).toBe('Head north on Main St');
  });

  it('labels left turns', () => {
    const s = humanizeStep({ maneuver: { type: 'turn', modifier: 'left' }, name: 'Library Rd' });
    expect(s.icon).toBe('left');
    expect(s.instruction).toBe('Turn left onto Library Rd');
  });

  it('labels arrive', () => {
    const s = humanizeStep({ maneuver: { type: 'arrive' } });
    expect(s.icon).toBe('arrive');
    expect(s.instruction).toBe('Arrive at destination');
  });

  it('falls back to continue', () => {
    const s = humanizeStep({ name: 'Path A' });
    expect(s.icon).toBe('straight');
    expect(s.instruction).toBe('Continue on Path A');
  });
});

describe('haversine', () => {
  it('returns 0 for identical points', () => {
    expect(haversine([0, 0], [0, 0])).toBe(0);
  });

  it('approximates 111km per degree of latitude', () => {
    const d = haversine([0, 0], [1, 0]);
    expect(d).toBeGreaterThan(110_000);
    expect(d).toBeLessThan(112_000);
  });
});
