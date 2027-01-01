import React, {useState} from 'react';
import {Image, StyleSheet, Text, View} from 'react-native';
import {SvgUri} from 'react-native-svg';
import Svg, {Circle, Path, Rect, Text as SvgText} from 'react-native-svg';
import {useTheme} from '../theme/ThemeContext';
import {formatBytes} from '../services/formatters';
import {RADIUS, SPACING} from '../theme/palette';

interface Props {
  uri: string | null | undefined;
  contentType: string;
  sizeBytes: number;
}

export function ImagePreview({uri, contentType, sizeBytes}: Props) {
  const {palette} = useTheme();
  const [failed, setFailed] = useState(false);

  const isSvgData = Boolean(uri && uri.startsWith('data:image/svg+xml'));

  return (
    <View style={[styles.card, {backgroundColor: palette.surface, borderColor: palette.border}]}>
      <View style={styles.header}>
        <Text style={[styles.title, {color: palette.textPrimary}]}>Image Preview</Text>
        <Text style={[styles.meta, {color: palette.textMuted}]}>
          {contentType} · {formatBytes(sizeBytes)}
        </Text>
      </View>

      <View style={[styles.canvas, {backgroundColor: palette.monoBg, borderColor: palette.border}]}>
        {failed || !uri ? (
          <Text style={[styles.fallback, {color: palette.textMuted}]}>
            Unable to decode image preview. Use Hex view to inspect raw bytes.
          </Text>
        ) : isSvgData ? (
          // Local SVG preview for Phase 1 mock without network fetches
          <Svg width="100%" height="156" viewBox="0 0 320 160">
            <Rect width="320" height="160" rx="8" fill="#0D1729" />
            <Circle cx="88" cy="88" r="38" fill="#14B8A6" fillOpacity={0.22} stroke="#14B8A6" strokeWidth={3} />
            <Path d="M150 118 L188 66 L218 98 L250 48 L292 118 Z" fill="none" stroke="#2DD4BF" strokeWidth={3} strokeLinejoin="round" />
            <SvgText x="18" y="28" fill="#EEF4FC" fontSize="13" fontWeight="700">
              Decoded Image Asset ({formatBytes(sizeBytes)})
            </SvgText>
          </Svg>
        ) : uri.endsWith('.svg') ? (
          <SvgUri uri={uri} width="100%" height={180} onError={() => setFailed(true)} />
        ) : (
          <Image
            source={{uri}}
            resizeMode="contain"
            onError={() => setFailed(true)}
            style={styles.img}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  title: {
    fontSize: 13,
    fontWeight: '700',
  },
  meta: {
    fontSize: 11,
  },
  canvas: {
    borderWidth: 1,
    borderRadius: RADIUS.sm,
    minHeight: 164,
    padding: 8,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  img: {
    width: '100%',
    height: 220,
  },
  fallback: {
    fontSize: 12,
    textAlign: 'center',
    padding: SPACING.md,
  },
});
