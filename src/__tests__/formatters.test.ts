import {
  formatBytes,
  formatCount,
  formatDuration,
  formatHexLine,
  shortHash,
} from '../services/formatters';

describe('formatters', () => {
  it('formats byte units cleanly', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(104_857_600)).toBe('100 MB');
  });

  it('formats durations across µs, ms, s, and m', () => {
    expect(formatDuration(0.42)).toBe('420 µs');
    expect(formatDuration(45)).toBe('45 ms');
    expect(formatDuration(2450)).toBe('2.45 s');
    expect(formatDuration(125_000)).toBe('2m 5s');
  });

  it('formats compact counts and hashes', () => {
    expect(formatCount(100_000)).toBe('100.0k');
    expect(formatCount(1_500_000)).toBe('1.50M');
    expect(shortHash('abcdef1234567890fedcba0987654321')).toBe('abcdef12…87654321');
  });

  it('formats hex + ASCII dump lines properly', () => {
    const line = formatHexLine(0, [72, 101, 108, 108, 111, 0, 255]);
    expect(line).toContain('00000000');
    expect(line).toContain('48 65 6c 6c 6f 00 ff');
    expect(line).toContain('|Hello..');
  });
});
