import type {DecryptState} from '../types/capture';

export function formatBytes(bytes: number, decimals = 1): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes === 0) return '0 B';
  const k = 1024;
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), units.length - 1);
  const val = bytes / Math.pow(k, i);
  const fixed = i === 0 ? 0 : val >= 100 ? 0 : decimals;
  return `${val.toFixed(fixed)} ${units[i]}`;
}

export function formatRate(bytesPerSec: number): string {
  return `${formatBytes(Math.max(0, bytesPerSec))}/s`;
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '0 ms';
  if (ms < 1) return `${(ms * 1000).toFixed(0)} µs`;
  if (ms < 1000) return `${ms.toFixed(ms < 10 ? 1 : 0)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(2)} s`;
  const mins = Math.floor(ms / 60_000);
  const secs = Math.floor((ms % 60_000) / 1000);
  return `${mins}m ${secs}s`;
}

export function formatTimestamp(tsMs: number): string {
  const d = new Date(tsMs);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  const ms = String(d.getMilliseconds()).padStart(3, '0');
  return `${hh}:${mm}:${ss}.${ms}`;
}

export function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}k`;
  return n.toLocaleString('en-US');
}

export function shortHash(hash: string): string {
  if (!hash || hash.length <= 16) return hash;
  return `${hash.slice(0, 8)}…${hash.slice(-8)}`;
}

export function decryptStateLabel(state: DecryptState): string {
  switch (state) {
    case 'plaintext':
      return 'Plaintext';
    case 'decrypted_user_ca':
      return 'Decrypted (User CA)';
    case 'encrypted_no_ca':
      return 'Encrypted (CA off)';
    case 'encrypted_untrusted_or_pinned':
      return 'TLS Rejected / Pinned';
    case 'quic_encrypted_passthrough':
      return 'QUIC Passthrough';
    case 'not_applicable':
      return 'N/A';
  }
}

export function formatHexLine(offset: number, bytes: number[]): string {
  const addr = offset.toString(16).padStart(8, '0');
  const hexParts: string[] = [];
  let ascii = '';
  for (let i = 0; i < 16; i++) {
    const b = bytes[i];
    if (b === undefined) {
      hexParts.push('  ');
      ascii += ' ';
    } else {
      hexParts.push(b.toString(16).padStart(2, '0'));
      ascii += b >= 32 && b <= 126 ? String.fromCharCode(b) : '.';
    }
  }
  const left = hexParts.slice(0, 8).join(' ');
  const right = hexParts.slice(8, 16).join(' ');
  return `${addr}  ${left}  ${right}  |${ascii}|`;
}
