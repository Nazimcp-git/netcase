import {generateCurl} from '../services/curlGenerator';
import {MockCaptureEngine} from '../services/mockEngine';

describe('curlGenerator', () => {
  const engine = new MockCaptureEngine(500);

  it('generates valid escaped cURL for decrypted HTTP requests', () => {
    const page = engine.queryTransactions(
      {
        search: '',
        appUid: null,
        host: null,
        method: 'POST',
        statusClass: '2xx',
        protocol: 'HTTP/2',
        decryptState: 'decrypted_user_ca',
        timeRange: 'ALL',
        onlyWarningsOrErrors: false,
      },
      null,
      5,
    );
    expect(page.items.length).toBeGreaterThan(0);
    const detail = engine.getTransactionDetail(page.items[0]!.id);
    const cmd = generateCurl(detail);
    expect(cmd).toContain('curl --http2 -X POST');
    expect(cmd).toContain(`'${detail.url}'`);
    expect(cmd).not.toContain(' -H \'Host:');
  });

  it('masks sensitive headers when requested', () => {
    const detail = engine.getTransactionDetail(100);
    if (detail.requestHeaders.some(h => h.name === 'Authorization')) {
      const masked = generateCurl(detail, {maskSecrets: true});
      expect(masked).toContain('••••');
    }
  });
});
