import type {HttpTransactionDetail} from '../types/capture';
import {isSensitiveHeader, maskHeaderValue} from './secretMasker';

function shellEscapeSingle(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

export interface CurlOptions {
  maskSecrets?: boolean;
  includeDecodedBody?: boolean;
}

export function generateCurl(
  tx: HttpTransactionDetail,
  options: CurlOptions = {},
): string {
  const {maskSecrets = false, includeDecodedBody = true} = options;

  if (tx.scheme === 'dns' || tx.scheme === 'tcp' || tx.scheme === 'udp') {
    return `# ${tx.protocol} ${tx.dstIp}:${tx.dstPort} (not an HTTP request)`;
  }

  const lines: string[] = [];
  const method = tx.method === 'NONE' || tx.method === 'STREAM' ? 'GET' : tx.method;
  const protoFlag = tx.protocol === 'HTTP/2' ? ' --http2' : tx.protocol === 'HTTP/3' ? ' --http3' : '';
  lines.push(`curl${protoFlag} -X ${method} ${shellEscapeSingle(tx.url)}`);

  const skipHeaders = new Set(['content-length', 'host', ':method', ':path', ':scheme', ':authority']);
  for (const h of tx.requestHeaders) {
    const lower = h.name.toLowerCase();
    if (skipHeaders.has(lower)) continue;
    const val =
      maskSecrets && isSensitiveHeader(lower)
        ? maskHeaderValue(h.name, h.value).maskedValue
        : h.value;
    lines.push(`  -H ${shellEscapeSingle(`${h.name}: ${val}`)}`);
  }

  if (tx.responseBody.contentEncoding !== 'identity') {
    lines.push('  --compressed');
  }

  if (tx.requestBody.decodedSizeBytes > 0) {
    const bodyText = includeDecodedBody
      ? tx.requestBody.previewText
      : tx.requestBody.rawPreviewText;
    if (tx.requestBody.isBinary || !bodyText) {
      lines.push(
        `  --data-binary ${shellEscapeSingle(`@./body_${tx.id}.bin`)} # ${tx.requestBody.rawSizeBytes} bytes`,
      );
    } else {
      lines.push(`  --data-raw ${shellEscapeSingle(bodyText)}`);
    }
  }

  return lines.join(' \\\n');
}
