import React, {useEffect, useMemo, useState} from 'react';
import {
  ActivityIndicator,
  Alert,
  Clipboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import type {BodyMeta, HttpTransactionDetail} from '../types/capture';
import {nativeBridge} from '../services/nativeBridge';
import {generateCurl} from '../services/curlGenerator';
import {
  decryptStateLabel,
  formatBytes,
  formatDuration,
  formatTimestamp,
  shortHash,
} from '../services/formatters';
import {maskHeaderValue, maskQueryParamsInUrl} from '../services/secretMasker';
import {useTheme} from '../theme/ThemeContext';
import {useSettingsStore} from '../store/useSettingsStore';
import {MONO_FONT, RADIUS, SPACING, TOUCH_TARGET} from '../theme/palette';
import {AppIcon} from '../components/AppIcon';
import {StatusBadge} from '../components/StatusBadge';
import {SecretValue} from '../components/SecretValue';
import {JsonTreeViewer} from '../components/JsonTreeViewer';
import {HexViewer} from '../components/HexViewer';
import {ImagePreview} from '../components/ImagePreview';
import {TimingWaterfall} from '../components/TimingWaterfall';

type Props = NativeStackScreenProps<RootStackParamList, 'RequestDetail'>;
type DetailTab = 'Overview' | 'Headers' | 'Sent' | 'Received' | 'Timing' | 'Raw';
const TABS: DetailTab[] = ['Overview', 'Headers', 'Sent', 'Received', 'Timing', 'Raw'];

export function RequestDetailScreen({route, navigation}: Props) {
  const {transactionId} = route.params;
  const {palette} = useTheme();
  const maskByDefault = useSettingsStore(s => s.maskSecretsByDefault);

  const [tab, setTab] = useState<DetailTab>('Overview');
  const [detail, setDetail] = useState<HttpTransactionDetail | null>(null);
  const [copiedCurl, setCopiedCurl] = useState(false);

  useEffect(() => {
    let active = true;
    nativeBridge.getTransactionDetail(transactionId).then(d => {
      if (active) setDetail(d);
    });
    return () => {
      active = false;
    };
  }, [transactionId]);

  const curlText = useMemo(
    () => (detail ? generateCurl(detail, {maskSecrets: false}) : ''),
    [detail],
  );

  const handleCopyCurl = () => {
    if (!detail) return;
    Clipboard.setString(curlText);
    setCopiedCurl(true);
    setTimeout(() => setCopiedCurl(false), 1800);
  };

  const handleCopyMaskedCurl = () => {
    if (!detail) return;
    const masked = generateCurl(detail, {maskSecrets: true});
    Clipboard.setString(masked);
    Alert.alert('Copied Masked cURL', 'Sensitive headers were masked before copying.');
  };

  if (!detail) {
    return (
      <SafeAreaView style={[styles.safe, {backgroundColor: palette.bg}]}>
        <View style={styles.loadingWrap}>
          <ActivityIndicator color={palette.accent} size="large" />
          <Text style={[styles.loadingText, {color: palette.textSecondary}]}>
            Loading encrypted record #{transactionId}…
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const decryptTone =
    detail.decryptState === 'encrypted_untrusted_or_pinned'
      ? 'error'
      : detail.decryptState === 'plaintext' ||
          detail.decryptState === 'encrypted_no_ca' ||
          detail.decryptState === 'quic_encrypted_passthrough'
        ? 'warning'
        : 'accent';

  return (
    <SafeAreaView edges={['top']} style={[styles.safe, {backgroundColor: palette.bg}]}>
      <View style={[styles.header, {borderBottomColor: palette.border, backgroundColor: palette.bgElevated}]}>
        <Pressable
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Back to live list"
          style={styles.backBtn}>
          <AppIcon name="back" color={palette.textPrimary} size={22} />
        </Pressable>

        <View style={styles.headerMid}>
          <View style={styles.headerTopRow}>
            <Text style={[styles.method, {color: palette.accentStrong}]}>{detail.method}</Text>
            <Text numberOfLines={1} style={[styles.host, {color: palette.textPrimary}]}>
              {detail.host}
            </Text>
          </View>
          <Text numberOfLines={1} style={[styles.subUrl, {color: palette.textMuted}]}>
            {maskByDefault ? maskQueryParamsInUrl(detail.url) : detail.url}
          </Text>
        </View>

        <Pressable
          onPress={handleCopyCurl}
          onLongPress={handleCopyMaskedCurl}
          accessibilityRole="button"
          accessibilityLabel="Copy as cURL. Long press to copy with secrets masked"
          style={[styles.curlBtn, {backgroundColor: palette.surface, borderColor: palette.border}]}>
          <AppIcon name={copiedCurl ? 'check' : 'copy'} color={copiedCurl ? palette.accentStrong : palette.textPrimary} size={15} />
          <Text style={[styles.curlText, {color: copiedCurl ? palette.accentStrong : palette.textPrimary}]}>
            {copiedCurl ? 'Copied' : 'cURL'}
          </Text>
        </Pressable>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={[styles.tabStrip, {borderBottomColor: palette.border, backgroundColor: palette.bgElevated}]}
        contentContainerStyle={styles.tabStripContent}>
        {TABS.map(t => {
          const active = tab === t;
          return (
            <Pressable
              key={t}
              onPress={() => setTab(t)}
              accessibilityRole="tab"
              accessibilityState={{selected: active}}
              style={[
                styles.tabBtn,
                {borderBottomColor: active ? palette.accent : 'transparent'},
              ]}>
              <Text
                style={[
                  styles.tabText,
                  {color: active ? palette.accentStrong : palette.textSecondary},
                ]}>
                {t}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <ScrollView contentContainerStyle={styles.body}>
        {tab === 'Overview' ? (
          <>
            <View style={styles.badgeRow}>
              <StatusBadge label={detail.protocol} tone="accent" mono />
              <StatusBadge
                label={detail.statusCode !== null ? `HTTP ${detail.statusCode} ${detail.reasonPhrase}` : detail.flowStatus.toUpperCase()}
                tone={detail.hasError ? 'error' : detail.statusCode && detail.statusCode >= 400 ? 'warning' : 'neutral'}
                mono
              />
              <StatusBadge label={decryptStateLabel(detail.decryptState)} tone={decryptTone} />
            </View>

            {detail.errorReason ? (
              <View style={[styles.alertBox, {backgroundColor: palette.errorSoft, borderColor: palette.error}]}>
                <AppIcon name="error" color={palette.error} size={17} />
                <Text style={[styles.alertText, {color: palette.error}]}>{detail.errorReason}</Text>
              </View>
            ) : null}

            {detail.decryptState === 'plaintext' ? (
              <View style={[styles.alertBox, {backgroundColor: palette.warningSoft, borderColor: palette.warning}]}>
                <AppIcon name="warning" color={palette.warning} size={17} />
                <Text style={[styles.alertText, {color: palette.warning}]}>
                  Unencrypted HTTP traffic. Headers and bodies travel in plaintext.
                </Text>
              </View>
            ) : null}

            <KvCard
              title="Connection & App"
              rows={[
                ['App', `${detail.appName} (UID ${detail.uid})`],
                ['Package', detail.appPackage],
                ['Flow ID', detail.flowId],
                ['IP Version', `IPv${detail.ipVersion}`],
                ['Client', `${detail.srcIp}:${detail.srcPort}`],
                ['Server', `${detail.dstIp}:${detail.dstPort}`],
                ['TLS SNI', detail.tlsSni ?? '—'],
                ['TLS / ALPN', detail.tlsVersion ? `${detail.tlsVersion} · ${detail.alpn ?? '—'}` : '—'],
                ['Cipher', detail.tlsCipher ?? '—'],
              ]}
            />

            <KvCard
              title="Completeness & Integrity"
              rows={[
                ['Bytes Sent / Recv', `${formatBytes(detail.bytesTx)} / ${formatBytes(detail.bytesRx)}`],
                ['Packets TX / RX', `${detail.packetsTx} / ${detail.packetsRx}`],
                ['Started', formatTimestamp(detail.startedAtMs)],
                ['Duration', formatDuration(detail.durationMs)],
                ['PCAP Segment', detail.pcapSegmentId],
                ['PCAP Offset', `${detail.pcapOffset} B (${detail.pcapPacketCount} pkts)`],
                ['Req SHA-256 (raw)', shortHash(detail.requestBody.rawSha256)],
                ['Res SHA-256 (raw)', shortHash(detail.responseBody.rawSha256)],
                ['Res SHA-256 (dec)', shortHash(detail.responseBody.decodedSha256)],
              ]}
            />

            {detail.dns ? (
              <KvCard
                title="DNS Record"
                rows={[
                  ['Query', detail.dns.queryName],
                  ['Type', detail.dns.qtype],
                  ['Response Code', detail.dns.rcode],
                  ['Answers', detail.dns.answers.length ? detail.dns.answers.join(', ') : '—'],
                  ['TTL', `${detail.dns.ttlSec} s`],
                  ['RTT', formatDuration(detail.dns.rttMs)],
                ]}
              />
            ) : null}

            {detail.wsFrames.length > 0 ? (
              <View style={[styles.card, {backgroundColor: palette.surface, borderColor: palette.border}]}>
                <Text style={[styles.cardTitle, {color: palette.textPrimary}]}>
                  WebSocket Frames ({detail.wsFrames.length})
                </Text>
                {detail.wsFrames.map(f => (
                  <View key={f.seq} style={[styles.wsRow, {borderTopColor: palette.border}]}>
                    <StatusBadge label={f.direction === 'tx' ? 'TX →' : '← RX'} tone={f.direction === 'tx' ? 'neutral' : 'accent'} mono />
                    <View style={{flex: 1, gap: 2}}>
                      <Text style={[styles.wsMeta, {color: palette.textMuted}]}>
                        #{f.seq} · {f.opcode.toUpperCase()} · {formatBytes(f.payloadSize, 0)} · {f.masked ? 'masked' : 'unmasked'}
                      </Text>
                      <Text selectable style={[styles.wsPreview, {color: palette.textPrimary}]}>
                        {f.preview}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            ) : null}
          </>
        ) : null}

        {tab === 'Headers' ? (
          <>
            <HeadersCard
              title={`Request Headers (${detail.requestHeaders.length})`}
              headers={detail.requestHeaders}
              maskByDefault={maskByDefault}
              emptyText="No plaintext request headers available (TLS encrypted or non-HTTP)."
            />
            <HeadersCard
              title={`Response Headers (${detail.responseHeaders.length})`}
              headers={detail.responseHeaders}
              maskByDefault={maskByDefault}
              emptyText="No plaintext response headers available."
            />
          </>
        ) : null}

        {tab === 'Sent' ? (
          <BodyInspector
            transactionId={detail.id}
            side="tx"
            body={detail.requestBody}
            maskByDefault={maskByDefault}
          />
        ) : null}

        {tab === 'Received' ? (
          <BodyInspector
            transactionId={detail.id}
            side="rx"
            body={detail.responseBody}
            maskByDefault={maskByDefault}
          />
        ) : null}

        {tab === 'Timing' ? (
          <>
            <TimingWaterfall timing={detail.timing} />
            <KvCard
              title="Timestamps"
              rows={[
                ['Request Start', formatTimestamp(detail.startedAtMs)],
                ['Request End', detail.endedAtMs ? formatTimestamp(detail.endedAtMs) : 'Streaming / Open'],
                ['Total Duration', formatDuration(detail.timing.totalMs)],
              ]}
            />
          </>
        ) : null}

        {tab === 'Raw' ? (
          <>
            <View style={[styles.card, {backgroundColor: palette.monoBg, borderColor: palette.border}]}>
              <Text style={[styles.cardTitle, {color: palette.textPrimary}]}>Raw Request Head</Text>
              <Text selectable style={[styles.monoBlock, {color: palette.textPrimary}]}>
                {detail.rawRequestHead}
              </Text>
            </View>
            <View style={[styles.card, {backgroundColor: palette.monoBg, borderColor: palette.border}]}>
              <Text style={[styles.cardTitle, {color: palette.textPrimary}]}>Raw Response Head</Text>
              <Text selectable style={[styles.monoBlock, {color: palette.textPrimary}]}>
                {detail.rawResponseHead}
              </Text>
            </View>
            <View style={[styles.card, {backgroundColor: palette.monoBg, borderColor: palette.border}]}>
              <Text style={[styles.cardTitle, {color: palette.textPrimary}]}>Copy as cURL Preview</Text>
              <Text selectable style={[styles.monoBlock, {color: palette.accentStrong}]}>
                {curlText}
              </Text>
            </View>
            <HexViewer
              transactionId={detail.id}
              side="rx"
              totalBytes={detail.responseBody.rawSizeBytes}
            />
            <Text style={[styles.note, {color: palette.textMuted}]}>{detail.rawPacketNote}</Text>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function BodyInspector({
  transactionId,
  side,
  body,
  maskByDefault,
}: {
  transactionId: number;
  side: 'tx' | 'rx';
  body: BodyMeta;
  maskByDefault: boolean;
}) {
  const {palette} = useTheme();
  const defaultMode: 'tree' | 'text' | 'hex' | 'image' = body.isImage
    ? 'image'
    : body.isJson
      ? 'tree'
      : body.isBinary
        ? 'hex'
        : 'text';
  const [viewMode, setViewMode] = useState<'tree' | 'text' | 'hex' | 'image'>(defaultMode);
  const [decoded, setDecoded] = useState(true);

  const text = decoded ? body.previewText : body.rawPreviewText;

  return (
    <View style={{gap: SPACING.md}}>
      <View style={[styles.card, {backgroundColor: palette.surface, borderColor: palette.border}]}>
        <View style={styles.bodyMetaTop}>
          <Text style={[styles.cardTitle, {color: palette.textPrimary}]}>
            {side === 'tx' ? 'Sent Payload' : 'Received Payload'}
          </Text>
          <StatusBadge label={body.contentEncoding.toUpperCase()} tone="accent" mono />
        </View>
        <Text style={[styles.wsMeta, {color: palette.textSecondary}]}>
          Raw: {formatBytes(body.rawSizeBytes)} · Decoded: {formatBytes(body.decodedSizeBytes)}
          {body.isChunked ? ' · Chunked' : ''}
          {body.isStreaming ? ' · Streaming' : ''}
        </Text>
        <Text style={[styles.wsMeta, {color: palette.textMuted, fontFamily: MONO_FONT}]}>
          SHA-256: {shortHash(decoded ? body.decodedSha256 : body.rawSha256)}
        </Text>

        <View style={styles.controlsRow}>
          {(['tree', 'text', 'hex', 'image'] as const)
            .filter(m => m !== 'image' || body.isImage)
            .map(m => (
              <Pressable
                key={m}
                onPress={() => setViewMode(m)}
                style={[
                  styles.modeBtn,
                  {
                    backgroundColor: viewMode === m ? palette.accentSoft : palette.surfaceMuted,
                    borderColor: viewMode === m ? palette.accent : palette.border,
                  },
                ]}>
                <Text
                  style={[
                    styles.modeText,
                    {color: viewMode === m ? palette.accentStrong : palette.textSecondary},
                  ]}>
                  {m.toUpperCase()}
                </Text>
              </Pressable>
            ))}

          <Pressable
            onPress={() => setDecoded(d => !d)}
            style={[
              styles.modeBtn,
              {marginLeft: 'auto', backgroundColor: palette.surfaceMuted, borderColor: palette.borderStrong},
            ]}>
            <Text style={[styles.modeText, {color: palette.textPrimary}]}>
              {decoded ? 'Decoded' : 'Raw Wire'}
            </Text>
          </Pressable>
        </View>
      </View>

      {viewMode === 'image' && body.isImage ? (
        <ImagePreview
          uri={body.imageDataUri}
          contentType={body.contentType}
          sizeBytes={body.decodedSizeBytes}
        />
      ) : viewMode === 'hex' ? (
        <HexViewer transactionId={transactionId} side={side} totalBytes={body.rawSizeBytes} />
      ) : viewMode === 'tree' && text ? (
        <JsonTreeViewer jsonText={text} maskByDefault={maskByDefault} />
      ) : text ? (
        <View style={[styles.card, {backgroundColor: palette.monoBg, borderColor: palette.border}]}>
          <Text selectable style={[styles.monoBlock, {color: palette.textPrimary}]}>
            {text}
          </Text>
        </View>
      ) : (
        <View style={[styles.card, {backgroundColor: palette.surface, borderColor: palette.border}]}>
          <Text style={[styles.wsMeta, {color: palette.textMuted}]}>
            No text body to display. Switch to Hex view to inspect raw bytes.
          </Text>
        </View>
      )}
    </View>
  );
}

function HeadersCard({
  title,
  headers,
  maskByDefault,
  emptyText,
}: {
  title: string;
  headers: Array<{name: string; value: string}>;
  maskByDefault: boolean;
  emptyText: string;
}) {
  const {palette} = useTheme();
  return (
    <View style={[styles.card, {backgroundColor: palette.surface, borderColor: palette.border}]}>
      <Text style={[styles.cardTitle, {color: palette.textPrimary}]}>{title}</Text>
      {headers.length === 0 ? (
        <Text style={[styles.wsMeta, {color: palette.textMuted}]}>{emptyText}</Text>
      ) : (
        headers.map((h, i) => {
          const m = maskHeaderValue(h.name, h.value);
          return (
            <View key={`${h.name}-${i}`} style={[styles.headerLine, {borderTopColor: palette.border}]}>
              <Text style={[styles.headerName, {color: palette.accentStrong}]}>{h.name}</Text>
              <SecretValue
                rawValue={h.value}
                maskedValue={m.maskedValue}
                isSensitive={m.isSensitive}
                maskByDefault={maskByDefault}
              />
            </View>
          );
        })
      )}
    </View>
  );
}

function KvCard({title, rows}: {title: string; rows: Array<[string, string]>}) {
  const {palette} = useTheme();
  return (
    <View style={[styles.card, {backgroundColor: palette.surface, borderColor: palette.border}]}>
      <Text style={[styles.cardTitle, {color: palette.textPrimary}]}>{title}</Text>
      {rows.map(([k, v]) => (
        <View key={k} style={[styles.kvRow, {borderTopColor: palette.border}]}>
          <Text style={[styles.kvKey, {color: palette.textMuted}]}>{k}</Text>
          <Text selectable style={[styles.kvVal, {color: palette.textPrimary}]}>
            {v}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: {flex: 1},
  loadingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.md,
  },
  loadingText: {fontSize: 13},
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
  },
  backBtn: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerMid: {flex: 1, gap: 2},
  headerTopRow: {flexDirection: 'row', alignItems: 'center', gap: 6},
  method: {fontSize: 12, fontWeight: '800', fontFamily: MONO_FONT},
  host: {fontSize: 15, fontWeight: '700', flex: 1},
  subUrl: {fontSize: 11, fontFamily: MONO_FONT},
  curlBtn: {
    minHeight: 38,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  curlText: {fontSize: 12, fontWeight: '700'},
  tabStrip: {flexGrow: 0, borderBottomWidth: 1},
  tabStripContent: {paddingHorizontal: SPACING.sm},
  tabBtn: {
    minHeight: TOUCH_TARGET - 2,
    paddingHorizontal: SPACING.md,
    justifyContent: 'center',
    borderBottomWidth: 2.5,
  },
  tabText: {fontSize: 13, fontWeight: '700'},
  body: {padding: SPACING.md, gap: SPACING.md, paddingBottom: 40},
  badgeRow: {flexDirection: 'row', flexWrap: 'wrap', gap: 6},
  alertBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: SPACING.md,
    borderWidth: 1,
    borderRadius: RADIUS.md,
  },
  alertText: {flex: 1, fontSize: 12.5, fontWeight: '600', lineHeight: 17},
  card: {
    borderWidth: 1,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    gap: 8,
  },
  cardTitle: {fontSize: 14, fontWeight: '700'},
  kvRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: SPACING.md,
    paddingTop: 7,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  kvKey: {fontSize: 12, width: 128},
  kvVal: {fontSize: 12, flex: 1, textAlign: 'right', fontFamily: MONO_FONT},
  headerLine: {
    gap: 4,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  headerName: {fontSize: 11.5, fontWeight: '700', fontFamily: MONO_FONT},
  bodyMetaTop: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
  controlsRow: {flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4},
  modeBtn: {
    borderWidth: 1,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  modeText: {fontSize: 11, fontWeight: '700'},
  monoBlock: {fontFamily: MONO_FONT, fontSize: 11.5, lineHeight: 17},
  wsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  wsMeta: {fontSize: 11.5, lineHeight: 16},
  wsPreview: {fontSize: 12, fontFamily: MONO_FONT},
  note: {fontSize: 11.5, lineHeight: 17},
});
