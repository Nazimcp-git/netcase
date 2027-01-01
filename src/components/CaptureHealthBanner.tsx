import React, {useState} from 'react';
import {Modal, Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import type {CaptureCounters, SessionInfo} from '../types/capture';
import {useTheme} from '../theme/ThemeContext';
import {formatBytes, formatCount} from '../services/formatters';
import {RADIUS, SPACING, TOUCH_TARGET} from '../theme/palette';
import {AppIcon} from './AppIcon';
import {StatusBadge} from './StatusBadge';

interface Props {
  session: SessionInfo | null;
  counters: CaptureCounters | null;
}

export function CaptureHealthBanner({session, counters}: Props) {
  const {palette} = useTheme();
  const [open, setOpen] = useState(false);

  if (!counters || !session) return null;

  const isCritical =
    session.state === 'stopped_disk_full' ||
    session.state === 'interrupted_by_os' ||
    session.state === 'vpn_revoked' ||
    counters.droppedPackets > 0;

  const encryptedCount = counters.reasons
    .filter(r => r.key === 'encrypted_no_ca' || r.key === 'quic_encrypted_passthrough')
    .reduce((acc, r) => acc + r.count, 0);
  const pinnedCount =
    counters.reasons.find(r => r.key === 'encrypted_untrusted_or_pinned')?.count ?? 0;

  const borderColor = isCritical ? palette.error : palette.border;
  const bg = isCritical ? palette.errorSoft : palette.surface;

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel="Inspect capture integrity counters"
        style={[styles.bar, {backgroundColor: bg, borderColor}]}>
        <AppIcon
          name={isCritical ? 'error' : pinnedCount > 0 ? 'warning' : 'shield'}
          size={16}
          color={isCritical ? palette.error : pinnedCount > 0 ? palette.warning : palette.accent}
        />
        <Text numberOfLines={1} style={[styles.barText, {color: palette.textPrimary}]}>
          {isCritical
            ? session.stopReason ?? `Dropped: ${counters.droppedPackets}`
            : `${formatCount(counters.tunPacketsRead)} pkts · 0 dropped · ${formatCount(encryptedCount)} enc · ${formatCount(pinnedCount)} TLS rejected`}
        </Text>
        <Text style={[styles.more, {color: palette.accentStrong}]}>Ledger</Text>
      </Pressable>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={[styles.backdrop, {backgroundColor: palette.overlay}]}>
          <View style={[styles.sheet, {backgroundColor: palette.bgElevated, borderColor: palette.border}]}>
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, {color: palette.textPrimary}]}>
                Completeness & Drop Ledger
              </Text>
              <Pressable
                onPress={() => setOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Close ledger"
                style={styles.closeBtn}>
                <AppIcon name="close" color={palette.textSecondary} size={22} />
              </Pressable>
            </View>

            <View style={[styles.summaryGrid, {backgroundColor: palette.surface, borderColor: palette.border}]}>
              <Metric label="TUN Packets" value={formatCount(counters.tunPacketsRead)} />
              <Metric label="TUN Bytes" value={formatBytes(counters.tunBytesRead)} />
              <Metric label="Silent Drops" value={String(counters.droppedPackets)} tone={counters.droppedPackets > 0 ? 'error' : 'accent'} />
              <Metric label="Disk Free" value={formatBytes(counters.diskFreeBytes)} tone={counters.diskFreeBytes < counters.diskFloorBytes ? 'error' : 'neutral'} />
            </View>

            <ScrollView style={styles.scroll} contentContainerStyle={{gap: SPACING.sm, paddingBottom: SPACING.lg}}>
              {counters.reasons.map(r => (
                <View
                  key={r.key}
                  style={[styles.reasonCard, {backgroundColor: palette.surface, borderColor: palette.border}]}>
                  <View style={styles.reasonTop}>
                    <Text style={[styles.reasonLabel, {color: palette.textPrimary}]}>{r.label}</Text>
                    <StatusBadge
                      label={formatCount(r.count)}
                      tone={r.count === 0 ? 'neutral' : r.severity === 'error' ? 'error' : r.severity === 'warning' ? 'warning' : 'neutral'}
                    />
                  </View>
                  <Text style={[styles.reasonDetail, {color: palette.textSecondary}]}>{r.detail}</Text>
                  <Text style={[styles.reasonBytes, {color: palette.textMuted}]}>
                    Volume: {formatBytes(r.bytes)} · Key: {r.key}
                  </Text>
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

function Metric({label, value, tone = 'neutral'}: {label: string; value: string; tone?: 'neutral' | 'accent' | 'error'}) {
  const {palette} = useTheme();
  const fg = tone === 'error' ? palette.error : tone === 'accent' ? palette.accentStrong : palette.textPrimary;
  return (
    <View style={styles.metric}>
      <Text style={[styles.metricLabel, {color: palette.textMuted}]}>{label}</Text>
      <Text style={[styles.metricValue, {color: fg}]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 38,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 7,
  },
  barText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  more: {
    fontSize: 12,
    fontWeight: '700',
  },
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '84%',
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  closeBtn: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderWidth: 1,
    borderRadius: RADIUS.lg,
    padding: SPACING.sm,
  },
  metric: {
    width: '50%',
    padding: SPACING.sm,
  },
  metricLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  metricValue: {
    fontSize: 16,
    fontWeight: '700',
    marginTop: 2,
  },
  scroll: {
    flexGrow: 0,
  },
  reasonCard: {
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    gap: 4,
  },
  reasonTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  reasonLabel: {
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
  },
  reasonDetail: {
    fontSize: 12,
    lineHeight: 17,
  },
  reasonBytes: {
    fontSize: 11,
    marginTop: 2,
  },
});
