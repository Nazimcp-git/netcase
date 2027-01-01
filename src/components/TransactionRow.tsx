import React, {memo} from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import type {HttpTransactionSummary} from '../types/capture';
import {formatBytes, formatDuration, formatTimestamp} from '../services/formatters';
import {useTheme} from '../theme/ThemeContext';
import {MONO_FONT, SPACING} from '../theme/palette';
import {StatusBadge} from './StatusBadge';
import {AppBadgeIcon} from './AppBadgeIcon';

interface Props {
  item: HttpTransactionSummary;
  isNew?: boolean;
  onPress: (id: number) => void;
}

function TransactionRowInner({item, isNew = false, onPress}: Props) {
  const {palette} = useTheme();

  const statusTone = item.hasError
    ? 'error'
    : item.statusCode !== null && item.statusCode >= 400
      ? 'warning'
      : item.decryptState === 'plaintext'
        ? 'warning'
        : item.decryptState === 'encrypted_no_ca' || item.decryptState === 'quic_encrypted_passthrough'
          ? 'warning'
          : item.flowStatus === 'streaming'
            ? 'accent'
            : 'neutral';

  const statusLabel =
    item.statusCode !== null
      ? String(item.statusCode)
      : item.decryptState === 'encrypted_untrusted_or_pinned'
        ? 'TLS!'
        : item.decryptState === 'encrypted_no_ca'
          ? 'ENC'
          : item.decryptState === 'quic_encrypted_passthrough'
            ? 'QUIC'
            : item.flowStatus === 'failed'
              ? 'FAIL'
              : item.protocol;

  const baseBg = isNew ? palette.accentSoft : palette.surface;
  const leftBarColor = isNew
    ? palette.accentStrong
    : item.hasError
      ? palette.error
      : item.hasWarning
        ? palette.warning
        : 'transparent';

  return (
    <Pressable
      onPress={() => onPress(item.id)}
      accessibilityRole="button"
      accessibilityLabel={`${item.appName} ${item.method} ${item.host} ${statusLabel}${isNew ? ' new' : ''}`}
      style={({pressed}) => [
        styles.row,
        {
          backgroundColor: pressed ? palette.surfacePressed : baseBg,
          borderBottomColor: palette.border,
          borderLeftColor: leftBarColor,
        },
      ]}>
      <AppBadgeIcon
        uri={item.appIconUri}
        initials={item.appInitials}
        color={item.appColor}
        size={38}
      />

      <View style={styles.main}>
        <View style={styles.topLine}>
          {isNew ? (
            <View style={[styles.newDot, {backgroundColor: palette.accentStrong}]} />
          ) : null}
          <Text style={[styles.method, {color: palette.accentStrong}]}>
            {item.method === 'NONE' ? item.protocol : item.method}
          </Text>
          <Text numberOfLines={1} style={[styles.host, {color: palette.textPrimary}]}>
            {item.host}
          </Text>
          {isNew ? <StatusBadge label="NEW" tone="accent" mono /> : null}
          <StatusBadge label={statusLabel} tone={statusTone} mono />
        </View>

        <Text numberOfLines={1} style={[styles.path, {color: palette.textSecondary}]}>
          {item.path}
        </Text>

        <View style={styles.metaLine}>
          <Text numberOfLines={1} style={[styles.metaText, {color: palette.textMuted}]}>
            {item.appName} · {item.protocol} · v{item.ipVersion}
          </Text>
          <Text style={[styles.metaText, {color: palette.textMuted, fontFamily: MONO_FONT}]}>
            {formatBytes(item.bytesRx + item.bytesTx, 0)} · {formatDuration(item.durationMs)} · {formatTimestamp(item.startedAtMs).slice(0, 8)}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

export const TransactionRow = memo(TransactionRowInner);

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: 10,
    paddingHorizontal: SPACING.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: 3.5,
    minHeight: 74,
  },
  main: {
    flex: 1,
    gap: 3,
  },
  topLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  newDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  method: {
    fontSize: 11,
    fontWeight: '800',
    fontFamily: MONO_FONT,
  },
  host: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '700',
  },
  path: {
    fontSize: 12,
    fontFamily: MONO_FONT,
  },
  metaLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
  },
  metaText: {
    fontSize: 10.5,
    flexShrink: 1,
  },
});
