import http from 'node:http';
import net from 'node:net';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import assert from 'node:assert/strict';
import {createTestServer} from './server.mjs';

const HUNDRED_MB = 100 * 1024 * 1024;
const CHUNK_SZ = 64 * 1024;

function deterministicChunk(index, size) {
  const buf = Buffer.allocUnsafe(size);
  const seed = index & 0xff;
  for (let i = 0; i < size; i++) buf[i] = (seed + i * 31) & 0xff;
  return buf;
}

function getRaw(port, path) {
  return new Promise((resolve, reject) => {
    const req = http.get({hostname: '127.0.0.1', port, path, agent: false}, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks)}));
    });
    req.on('error', reject);
  });
}

function downloadAndHash(port, path) {
  return new Promise((resolve, reject) => {
    const req = http.get({hostname: '127.0.0.1', port, path}, res => {
      const hash = crypto.createHash('sha256');
      let size = 0;
      res.on('data', c => {
        size += c.length;
        hash.update(c);
      });
      res.on('end', () => resolve({status: res.statusCode, size, sha256: hash.digest('hex')}));
    });
    req.on('error', reject);
  });
}

function upload100MbAndHash(port) {
  return new Promise((resolve, reject) => {
    const sendHash = crypto.createHash('sha256');
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: '/upload',
        method: 'POST',
        headers: {'Content-Type': 'application/octet-stream', 'Content-Length': HUNDRED_MB},
      },
      res => {
        const chunks = [];
        res.on('data', c => chunks.push(c));
        res.on('end', () => {
          resolve({
            status: res.statusCode,
            sentSha256: sendHash.digest('hex'),
            serverReply: JSON.parse(Buffer.concat(chunks).toString('utf8')),
          });
        });
      },
    );
    req.on('error', reject);

    const numChunks = HUNDRED_MB / CHUNK_SZ;
    let i = 0;
    const pump = () => {
      while (i < numChunks) {
        const buf = deterministicChunk(i, CHUNK_SZ);
        sendHash.update(buf);
        i++;
        if (!req.write(buf)) {
          req.once('drain', pump);
          return;
        }
      }
      req.end();
    };
    pump();
  });
}

function testWebSocketEcho(port) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({host: '127.0.0.1', port});
    const key = crypto.randomBytes(16).toString('base64');
    const payload = Buffer.from('{"hello":"netscope-ws"}');
    const mask = crypto.randomBytes(4);
    const masked = Buffer.from(payload);
    for (let i = 0; i < masked.length; i++) masked[i] ^= mask[i & 3];

    let upgraded = false;
    let rx = Buffer.alloc(0);

    socket.on('connect', () => {
      socket.write(
        `GET /ws HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`,
      );
    });
    socket.on('error', reject);
    socket.on('data', chunk => {
      rx = Buffer.concat([rx, chunk]);
      if (!upgraded) {
        const idx = rx.indexOf('\r\n\r\n');
        if (idx === -1) return;
        const head = rx.subarray(0, idx).toString('utf8');
        assert.ok(head.includes('101 Switching Protocols'), 'expected 101 upgrade');
        upgraded = true;
        rx = rx.subarray(idx + 4);
        const hdr = Buffer.from([0x81, 0x80 | payload.length]);
        socket.write(Buffer.concat([hdr, mask, masked]));
      }
      if (upgraded && rx.length >= 2 + payload.length) {
        const len = rx[1] & 0x7f;
        const echoed = rx.subarray(2, 2 + len).toString('utf8');
        socket.destroy();
        resolve(echoed);
      }
    });
  });
}

async function main() {
  const srv = createTestServer();
  await new Promise(resolve => srv.listen(0, '127.0.0.1', 2048, resolve));
  const {port} = srv.address();

  try {
    // 1. Compression byte-for-byte SHA-256 verification
    for (const enc of ['gzip', 'br', 'deflate', 'zstd']) {
      const r = await getRaw(port, `/encoded?type=${enc}`);
      assert.equal(r.status, 200);
      const wireSha = crypto.createHash('sha256').update(r.body).digest('hex');
      assert.equal(wireSha, r.headers['x-wire-sha256'], `${enc} wire SHA mismatch`);
      const actualEnc = r.headers['content-encoding'];
      let decoded = r.body;
      if (actualEnc === 'gzip') decoded = zlib.gunzipSync(r.body);
      else if (actualEnc === 'br') decoded = zlib.brotliDecompressSync(r.body);
      else if (actualEnc === 'deflate') decoded = zlib.inflateSync(r.body);
      else if (actualEnc === 'zstd' && typeof zlib.zstdDecompressSync === 'function') {
        decoded = zlib.zstdDecompressSync(r.body);
      }
      const plainSha = crypto.createHash('sha256').update(decoded).digest('hex');
      assert.equal(plainSha, r.headers['x-plain-sha256'], `${enc} decoded SHA mismatch`);
      console.log(`PASS encoding=${actualEnc} wireSha=${wireSha.slice(0, 12)}... plainSha=${plainSha.slice(0, 12)}...`);
    }

    // 2. Chunked transfer
    const ch = await getRaw(port, '/chunked');
    assert.equal(ch.body.toString('utf8'), 'chunk-1:netscope-streams-without-truncation\n');
    console.log('PASS chunked streaming body verified byte-for-byte');

    // 3. 100 MB download + upload byte-for-byte SHA-256
    const t0 = Date.now();
    const dl = await downloadAndHash(port, '/download-100mb');
    const ul = await upload100MbAndHash(port);
    assert.equal(dl.size, HUNDRED_MB);
    assert.equal(ul.serverReply.bytesReceived, HUNDRED_MB);
    assert.equal(ul.sentSha256, ul.serverReply.sha256);
    assert.equal(dl.sha256, ul.sentSha256, '100 MB download and upload deterministic SHA mismatch');
    console.log(`PASS 100 MB download + 100 MB upload SHA-256 matched (${dl.sha256.slice(0, 16)}...) in ${Date.now() - t0} ms`);

    // 4. 1,000 parallel requests (Windows loopback caps SOMAXCONN ~200, so pool 200 sockets concurrently)
    const t1 = Date.now();
    const maxSockets = process.platform === 'win32' ? 128 : 1000;
    const agent = new http.Agent({keepAlive: true, maxSockets});
    const parallel = await Promise.all(
      Array.from({length: 1000}, () =>
        new Promise((resolve, reject) => {
          const req = http.get({hostname: '127.0.0.1', port, path: '/health', agent}, res => {
            res.resume();
            res.on('end', () => resolve(res.statusCode));
          });
          req.on('error', reject);
        }),
      ),
    );
    agent.destroy();
    const okCount = parallel.filter(c => c === 200).length;
    assert.equal(okCount, 1000);
    console.log(`PASS 1,000 parallel requests (maxSockets=${maxSockets}): ${okCount}/1000 HTTP 200 in ${Date.now() - t1} ms`);

    // 5. WebSocket RFC 6455 masked echo
    const wsReply = await testWebSocketEcho(port);
    assert.equal(wsReply, '{"hello":"netscope-ws"}');
    console.log('PASS WebSocket masked frame echo verified');
  } finally {
    http.globalAgent.destroy();
    srv.closeAllConnections?.();
    srv.close();
  }
}

main().catch(err => {
  console.error('TEST HARNESS FAILED:', err);
  process.exit(1);
});
