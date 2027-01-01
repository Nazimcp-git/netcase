import {
  isSensitiveHeader,
  isSensitiveKey,
  maskCookieHeader,
  maskHeaderValue,
  maskJsonValue,
  maskQueryParamsInUrl,
} from '../services/secretMasker';

describe('secretMasker', () => {
  it('identifies sensitive headers case-insensitively', () => {
    expect(isSensitiveHeader('Authorization')).toBe(true);
    expect(isSensitiveHeader('cookie')).toBe(true);
    expect(isSensitiveHeader('X-API-Key')).toBe(true);
    expect(isSensitiveHeader('Content-Type')).toBe(false);
  });

  it('masks Bearer Authorization tokens while keeping scheme', () => {
    const res = maskHeaderValue('Authorization', 'Bearer eyJhbGciOiJIUzI1NiJ9.abcdef123456.sig99');
    expect(res.isSensitive).toBe(true);
    expect(res.maskedValue.startsWith('Bearer ')).toBe(true);
    expect(res.maskedValue).toContain('••••');
    expect(res.maskedValue).not.toContain('abcdef123456');
  });

  it('masks every cookie value individually', () => {
    const masked = maskCookieHeader('session_id=ns_9f8a7b6c5d4e3f2a; csrf_token=77ab91cd22ef');
    expect(masked).toContain('session_id=');
    expect(masked).toContain('csrf_token=');
    expect(masked).not.toContain('9f8a7b6c5d4e3f2a');
    expect(masked).not.toContain('77ab91cd22ef');
  });

  it('masks sensitive JSON keys and leaves non-sensitive intact', () => {
    expect(isSensitiveKey('password')).toBe(true);
    expect(isSensitiveKey('access_token')).toBe(true);
    expect(isSensitiveKey('order_id')).toBe(false);

    const secret = maskJsonValue('password', 'SuperSecret123!');
    expect(secret.isSensitive).toBe(true);
    expect(secret.display).not.toContain('SuperSecret');

    const safe = maskJsonValue('status', 'ok');
    expect(safe.isSensitive).toBe(false);
    expect(safe.display).toBe('ok');
  });

  it('masks token query params in URLs', () => {
    const masked = maskQueryParamsInUrl(
      'https://api.example.com/v1/me?page=2&access_token=tok_1234567890abcdef#top',
    );
    expect(masked).toContain('page=2');
    expect(masked).toContain('#top');
    expect(masked).not.toContain('tok_1234567890abcdef');
  });
});
