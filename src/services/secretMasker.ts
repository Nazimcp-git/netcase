const SENSITIVE_HEADERS = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'x-auth-token',
  'x-access-token',
  'x-refresh-token',
  'x-csrf-token',
  'x-xsrf-token',
  'api-key',
  'apikey',
  'x-session-token',
  'x-secret',
]);

const SENSITIVE_KEY_PATTERN =
  /^(pass(word|phrase|wd)?|secret|client_secret|token|access_token|refresh_token|id_token|api_?key|session_?id|auth_?token|private_?key|pin|otp|cvv|card_?number)$/i;

const JWT_PATTERN = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{6,}\b/g;
const BEARER_PATTERN = /^(Bearer|Basic|Digest|Token)\s+(.+)$/i;

export function isSensitiveHeader(name: string): boolean {
  return SENSITIVE_HEADERS.has(name.trim().toLowerCase());
}

export function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY_PATTERN.test(key.trim());
}

export function maskSecretString(value: string): string {
  if (!value) return value;
  const trimmed = value.trim();
  const bearerMatch = trimmed.match(BEARER_PATTERN);
  if (bearerMatch && bearerMatch[1] && bearerMatch[2]) {
    const scheme = bearerMatch[1];
    const token = bearerMatch[2];
    return `${scheme} ${maskOpaqueToken(token)}`;
  }
  return maskOpaqueToken(trimmed);
}

function maskOpaqueToken(token: string): string {
  if (token.length <= 4) return '••••';
  if (token.length <= 10) return `${token.slice(0, 2)}••••`;
  return `${token.slice(0, 4)}••••••••${token.slice(-2)}`;
}

export function maskCookieHeader(value: string): string {
  return value
    .split(';')
    .map(part => {
      const idx = part.indexOf('=');
      if (idx === -1) return part;
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      return `${k}=${maskOpaqueToken(v)}`;
    })
    .join('; ');
}

export function maskHeaderValue(headerName: string, headerValue: string): {
  isSensitive: boolean;
  maskedValue: string;
} {
  const lower = headerName.trim().toLowerCase();
  if (lower === 'cookie' || lower === 'set-cookie') {
    return {isSensitive: true, maskedValue: maskCookieHeader(headerValue)};
  }
  if (isSensitiveHeader(lower)) {
    return {isSensitive: true, maskedValue: maskSecretString(headerValue)};
  }
  if (JWT_PATTERN.test(headerValue)) {
    JWT_PATTERN.lastIndex = 0;
    return {
      isSensitive: true,
      maskedValue: headerValue.replace(JWT_PATTERN, m => maskOpaqueToken(m)),
    };
  }
  return {isSensitive: false, maskedValue: headerValue};
}

export function maskJsonValue(
  key: string,
  value: unknown,
): {isSensitive: boolean; display: string} {
  if (typeof value === 'string') {
    if (isSensitiveKey(key)) {
      return {isSensitive: true, display: maskSecretString(value)};
    }
    if (JWT_PATTERN.test(value)) {
      JWT_PATTERN.lastIndex = 0;
      return {
        isSensitive: true,
        display: value.replace(JWT_PATTERN, m => maskOpaqueToken(m)),
      };
    }
    return {isSensitive: false, display: value};
  }
  if (isSensitiveKey(key) && (typeof value === 'number' || value !== null)) {
    return {isSensitive: true, display: '••••••'};
  }
  return {isSensitive: false, display: String(value)};
}

export function maskQueryParamsInUrl(url: string): string {
  const qIdx = url.indexOf('?');
  if (qIdx === -1) return url;
  const base = url.slice(0, qIdx);
  const hashIdx = url.indexOf('#', qIdx);
  const query = hashIdx === -1 ? url.slice(qIdx + 1) : url.slice(qIdx + 1, hashIdx);
  const hash = hashIdx === -1 ? '' : url.slice(hashIdx);
  const maskedQuery = query
    .split('&')
    .map(pair => {
      const eqIdx = pair.indexOf('=');
      if (eqIdx === -1) return pair;
      const key = pair.slice(0, eqIdx);
      const val = pair.slice(eqIdx + 1);
      if (isSensitiveKey(decodeSafe(key))) {
        return `${key}=${maskOpaqueToken(val)}`;
      }
      return pair;
    })
    .join('&');
  return `${base}?${maskedQuery}${hash}`;
}

function decodeSafe(input: string): string {
  try {
    return decodeURIComponent(input);
  } catch {
    return input;
  }
}
