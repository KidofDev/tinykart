import { createItowClock } from '../src';
import { GPS_WEEK_MS } from '../src/clock';

describe('createItowClock', () => {
  it('starts at 0 and follows iTOW', () => {
    const c = createItowClock();
    expect(c.toSession(100000)).toBe(0);
    expect(c.toSession(100040)).toBe(40);
    expect(c.toSession(101000)).toBe(1000);
  });
  it('handles the GPS week rollover', () => {
    const c = createItowClock();
    const end = GPS_WEEK_MS - 80;
    expect(c.toSession(end)).toBe(0);
    expect(c.toSession(end + 40)).toBe(40);
    expect(c.toSession(0)).toBe(80);
    expect(c.toSession(40)).toBe(120);
    // a late packet from before the rollover keeps its place on the clock
    expect(c.toSession(end + 40)).toBe(40);
    expect(c.toSession(80)).toBe(160);
  });
  it('does not move backwards on a repeated or older iTOW', () => {
    const c = createItowClock();
    c.toSession(5000);
    c.toSession(6000);
    expect(c.toSession(5500)).toBe(500);
    expect(c.toSession(6040)).toBe(1040);
  });
  it('reset re-anchors', () => {
    const c = createItowClock();
    c.toSession(5000);
    c.toSession(GPS_WEEK_MS - 1);
    c.reset();
    expect(c.toSession(123)).toBe(0);
    expect(c.toSession(163)).toBe(40);
  });
});
