import React, {useEffect, useState} from 'react';
import {Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import type {HexChunk} from '../types/capture';
import {nativeBridge} from '../services/nativeBridge';
import {formatBytes, formatHexLine} from '../services/formatters';
import {useTheme} from '../theme/ThemeContext';
import {MONO_FONT, RADIUS, SPACING} from '../theme/palette';

interface Props {
  transactionId: number;
  side: 'tx' | 'rx';
  totalBytes: number;
}

const CHUNK_SIZE = 256;

export function HexViewer({transactionId, side, totalBytes}: Props) {
  const {palette} = useTheme();
  const [offset, setOffset] = useState(0);
  const [chunk, setChunk] = useState<HexChunk | null>(null);

  useEffect(() => {
    setOffset(0);
  }, [transactionId, side]);

  useEffect(() => {
    let active = true;
    nativeBridge.getHexChunk(transactionId, side, offset, CHUNK_SIZE).then(res => {
      if (active) setChunk(res);
    });
    return () => {
      active = false;
    };
  }, [transactionId, side, offset]);

  const lines: string[] = [];
  if (chunk) {
    for (let i = 0; i < chunk.bytes.length; i += 16) {
      lines.push(formatHexLine(chunk.offset + i, chunk.bytes.slice(i, i + 16)));
    }
  }

  const canPrev = offset > 0;
  const canNext = offset + CHUNK_SIZE < totalBytes;

  return (
    <View style={[styles.card, {backgroundColor: palette.monoBg, borderColor: palette.border}]}>
      <View style={styles.topRow}>
        <Text style={[styles.meta, {color: palette.textSecondary}]}>
          Offset {offset.toLocaleString()}–{Math.min(offset + CHUNK_SIZE, totalBytes).toLocaleString()} of {formatBytes(totalBytes)}
        </Text>
        <Text style={[styles.encTag, {color: palette.accentStrong}]}>
          {chunk?.isEncryptedOnDisk ? 'AES-256-GCM chunk' : 'Raw'}
        </Text>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator>
        <View style={styles.lines}>
          {lines.length === 0 ? (
            <Text style={[styles.lineText, {color: palette.textMuted}]}>0 bytes recorded.</Text>
          ) : (
            lines.map((line, i) => (
              <Text key={`${offset}-${i}`} selectable style={[styles.lineText, {color: palette.textPrimary}]}>
                {line}
              </Text>
            ))
          )}
        </View>
      </ScrollView>

      <View style={styles.pager}>
        <Pressable
          disabled={!canPrev}
          onPress={() => setOffset(o => Math.max(0, o - CHUNK_SIZE))}
          accessibilityRole="button"
          style={[
            styles.pageBtn,
            {backgroundColor: palette.surface, opacity: canPrev ? 1 : 0.4},
          ]}>
          <Text style={[styles.pageBtnText, {color: palette.textPrimary}]}>Prev 256 B</Text>
        </Pressable>
        <Pressable
          disabled={!canNext}
          onPress={() => setOffset(o => o + CHUNK_SIZE)}
          accessibilityRole="button"
          style={[
            styles.pageBtn,
            {backgroundColor: palette.surface, opacity: canNext ? 1 : 0.4},
          ]}>
          <Text style={[styles.pageBtnText, {color: palette.textPrimary}]}>Next 256 B</Text>
        </Pressable>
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
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  meta: {
    fontSize: 11,
    fontWeight: '600',
  },
  encTag: {
    fontSize: 10,
    fontWeight: '700',
  },
  lines: {
    gap: 2,
  },
  lineText: {
    fontFamily: MONO_FONT,
    fontSize: 10.5,
    lineHeight: 16,
  },
  pager: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: 4,
  },
  pageBtn: {
    flex: 1,
    minHeight: 38,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
