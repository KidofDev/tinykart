import { formatDelta, formatLap } from '../src';

describe('formatLap', () => {
  it('contract examples', () => {
    expect(formatLap(83456)).toBe('1:23.46');
    expect(formatLap(83456, 3)).toBe('1:23.456');
    expect(formatLap(59999, 3)).toBe('59.999');
  });
  it('edge cases', () => {
    expect(formatLap(null)).toBe('–');
    expect(formatLap(undefined)).toBe('–');
    expect(formatLap(NaN)).toBe('–');
    expect(formatLap(Infinity)).toBe('–');
    expect(formatLap(0)).toBe('0.00');
    expect(formatLap(59995)).toBe('1:00.00');
    expect(formatLap(59994)).toBe('59.99');
    expect(formatLap(59999.5, 3)).toBe('1:00.000');
    expect(formatLap(3723450)).toBe('1:02:03.45');
    expect(formatLap(3600000, 3)).toBe('1:00:00.000');
    expect(formatLap(-1234)).toBe('−1.23');
    expect(formatLap(-4)).toBe('0.00');
    expect(formatLap(65432)).toBe('1:05.43');
  });
});

describe('formatDelta', () => {
  it('contract examples', () => {
    expect(formatDelta(-1234)).toBe('−1.23');
    expect(formatDelta(560)).toBe('+0.56');
    expect(formatDelta(0)).toBe('+0.00');
  });
  it('edge cases', () => {
    expect(formatDelta(null)).toBe('–');
    expect(formatDelta(undefined)).toBe('–');
    expect(formatDelta(NaN)).toBe('–');
    expect(formatDelta(-4)).toBe('+0.00');
    expect(formatDelta(-5)).toBe('−0.01');
    expect(formatDelta(1995)).toBe('+2.00');
    expect(formatDelta(61234)).toBe('+61.23');
    expect(formatDelta(-1234, 3)).toBe('−1.234');
    expect(formatDelta(7, 3)).toBe('+0.007');
  });
});
