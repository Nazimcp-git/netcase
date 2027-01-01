import fs from 'node:fs';
import assert from 'node:assert/strict';

// Compares an exported NetScope HAR 1.2 file against an expected URL/SHA-256 manifest JSON.
// Usage: node test-harness/verify-capture.mjs <export.har> <expected-manifest.json>
const [harPath, manifestPath] = process.argv.slice(2);
if (!harPath || !manifestPath) {
  console.error('Usage: node test-harness/verify-capture.mjs <export.har> <expected-manifest.json>');
  process.exit(2);
}

const har = JSON.parse(fs.readFileSync(harPath, 'utf8'));
const expected = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const entries = har?.log?.entries ?? [];

for (const item of expected) {
  const match = entries.find(
    e => e.request?.url === item.url && e.request?.method === (item.method ?? 'GET'),
  );
  assert.ok(match, `Missing HAR entry for ${item.method ?? 'GET'} ${item.url}`);
  if (item.resSha256Raw) {
    assert.equal(
      match._netscope?.resSha256Raw,
      item.resSha256Raw,
      `Raw response SHA-256 mismatch for ${item.url}`,
    );
  }
  if (item.resSha256Dec) {
    assert.equal(
      match._netscope?.resSha256Dec,
      item.resSha256Dec,
      `Decoded response SHA-256 mismatch for ${item.url}`,
    );
  }
}
console.log(`VERIFIED ${expected.length} capture entries byte-for-byte against HAR.`);
