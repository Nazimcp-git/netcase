import http from 'node:http';
import crypto from 'node:crypto';
import zlib from 'node:zlib';

const PORT = Number(process.env.PORT ?? 8787);
const HOST = process.env.HOST ?? '127.0.0.1';

const HUNDRED_MB = 100 * 1024 * 1024;
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

function deterministicChunk(index, size) {
  const buf = Buffer.allocUnsafe(size);
  const seed = index & 0xff;
  for (let i = 0; i < size; i++) {
    buf[i] = (seed + i * 31) & 0xff;
  }
  return buf;
}

export function createTestServer() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? '127.0.0.1'}`);

    if (url.pathname === '/health') {
      res.writeHead(200, {'Content-Type': 'application/json'});
      res.end(JSON.stringify({ok: true, ts: Date.now()}));
      return;
    }

    if (url.pathname === '/json') {
      const payload = Buffer.from(
        JSON.stringify({
          ok: true,
          echoMethod: req.method,
          auth: {access_token: 'tok_test_99887766', password: 'demo-only-value'},
          items: Array.from({length: 8}, (_, i) => ({id: i + 1, label: `row-${i + 1}`})),
        }),
      );
      const sha = crypto.createHash('sha256').update(payload).digest('hex');
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'X-Plain-SHA256': sha,
        'X-Wire-SHA256': sha,
        'Content-Length': payload.length,
      });
      res.end(payload);
      return;
    }

    if (url.pathname === '/encoded') {
      const enc = (url.searchParams.get('type') ?? 'gzip').toLowerCase();
      const plain = Buffer.from(
        JSON.stringify({message: 'NetScope compression byte-for-byte test', repeat: 'ABCD1234'.repeat(1200)}),
      );
      const plainSha = crypto.createHash('sha256').update(plain).digest('hex');
      let wire;
      let label = enc;
      if (enc === 'gzip') wire = zlib.gzipSync(plain);
      else if (enc === 'br') wire = zlib.brotliCompressSync(plain);
      else if (enc === 'deflate') wire = zlib.deflateSync(plain);
      else if (enc === 'zstd' && typeof zlib.zstdCompressSync === 'function') {
        wire = zlib.zstdCompressSync(plain);
      } else {
        wire = plain;
        label = 'identity';
      }
      const wireSha = crypto.createHash('sha256').update(wire).digest('hex');
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Content-Encoding': label,
        'X-Plain-SHA256': plainSha,
        'X-Wire-SHA256': wireSha,
        'Content-Length': wire.length,
      });
      res.end(wire);
      return;
    }

    if (url.pathname === '/chunked') {
      res.writeHead(200, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Transfer-Encoding': 'chunked',
      });
      const parts = ['chunk-1:', 'netscope-', 'streams-', 'without-', 'truncation\n'];
      for (const p of parts) res.write(p);
      res.end();
      return;
    }

    if (url.pathname === '/sse') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      res.write('data: {"seq":1,"state":"open"}\n\n');
      res.write('data: {"seq":2,"state":"done"}\n\n');
      res.end();
      return;
    }

    if (url.pathname === '/download-100mb') {
      const chunkSz = 64 * 1024;
      const numChunks = HUNDRED_MB / chunkSz;
      const hash = crypto.createHash('sha256');
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Length': HUNDRED_MB,
      });
      let i = 0;
      const pump = () => {
        while (i < numChunks) {
          const buf = deterministicChunk(i, chunkSz);
          hash.update(buf);
          i++;
          if (!res.write(buf)) {
            res.once('drain', pump);
            return;
          }
        }
        res.end();
      };
      pump();
      return;
    }

    if (url.pathname === '/upload' && req.method === 'POST') {
      const hash = crypto.createHash('sha256');
      let size = 0;
      req.on('data', chunk => {
        size += chunk.length;
        hash.update(chunk);
      });
      req.on('end', () => {
        const sha = hash.digest('hex');
        res.writeHead(200, {'Content-Type': 'application/json'});
        res.end(JSON.stringify({bytesReceived: size, sha256: sha}));
      });
      return;
    }

    if (url.pathname.startsWith('/status/')) {
      const code = Number(url.pathname.split('/')[2] ?? 500);
      res.writeHead(Number.isFinite(code) ? code : 500, {'Content-Type': 'application/json'});
      res.end(JSON.stringify({status: code, error: code >= 400}));
      return;
    }

    if (url.pathname === '/slow') {
      const ms = Math.min(10_000, Number(url.searchParams.get('ms') ?? 2500));
      setTimeout(() => {
        res.writeHead(200, {'Content-Type': 'application/json'});
        res.end(JSON.stringify({delayedMs: ms}));
      }, ms);
      return;
    }

    res.writeHead(404, {'Content-Type': 'application/json'});
    res.end(JSON.stringify({error: 'not_found'}));
  });

  // Minimal RFC 6455 WebSocket echo upgrade (zero external dependencies)
  server.on('upgrade', (req, socket) => {
    if (req.url !== '/ws') {
      socket.destroy();
      return;
    }
    const key = req.headers['sec-websocket-key'];
    if (!key) {
      socket.destroy();
      return;
    }
    const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
    socket.write(
      `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );

    let buf = Buffer.alloc(0);
    socket.on('data', chunk => {
      buf = Buffer.concat([buf, chunk]);
      while (buf.length >= 2) {
        const opcode = buf[0] & 0x0f;
        const masked = (buf[1] & 0x80) !== 0;
        let len = buf[1] & 0x7f;
        let off = 2;
        if (len === 126) {
          if (buf.length < 4) return;
          len = buf.readUInt16BE(2);
          off = 4;
        }
        const maskLen = masked ? 4 : 0;
        if (buf.length < off + maskLen + len) return;
        const mask = masked ? buf.subarray(off, off + 4) : null;
        off += maskLen;
        const payload = Buffer.from(buf.subarray(off, off + len));
        buf = buf.subarray(off + len);
        if (mask) {
          for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
        }
        if (opcode === 0x08) {
          socket.end();
          return;
        }
        // Echo back unmasked text/binary frame
        const hdr = Buffer.alloc(2);
        hdr[0] = 0x80 | opcode;
        hdr[1] = payload.length;
        socket.write(Buffer.concat([hdr, payload]));
      }
    });
  });

  return server;
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
  const srv = createTestServer();
  srv.listen(PORT, HOST, 2048, () => {
    console.log(`NetScope test server listening on http://${HOST}:${PORT}`);
  });
}
