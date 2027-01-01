import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import type {TimingBreakdown} from '../types/capture';
import {formatDuration} from '../services/formatters';
import {useTheme} from '../theme/ThemeContext';
import {RADIUS, SPACING} from '../theme/palette';

interface Props {
  timing: TimingBreakdown;
}

export function TimingWaterfall({timing}: Props) {
  const {palette} = useTheme();
  const total = Math.max(1, timing.dnsMs + timing.tcpMs + timing.tlsMs + timing.ttfbMs + timing.downloadMs);

  const phases = [
    {label: 'DNS Lookup', ms: timing.dnsMs, start: 0, color: '#64A3D8'},
    {label: 'TCP Handshake', ms: timing.tcpMs, start: timing.dnsMs, color: '#38BDF8'},
    {label: 'TLS Negotiation', ms: timing.tlsMs, start: timing.dnsMs + timing.tcpMs, color: palette.accentStrong},
    {label: 'Waiting (TTFB)', ms: timing.ttfbMs, start: timing.dnsMs + timing.tcpMs + timing.tlsMs, color: palette.accent},
    {
      label: 'Content Download',
      ms: timing.downloadMs,
      start: timing.dnsMs + timing.tcpMs + timing.tlsMs + timing.ttfbMs,
      color: '#2DD4BF',
    },
  ];

  return (
    <View style={[styles.card, {backgroundColor: palette.surface, borderColor: palette.border}]}>
      <View style={styles.header}>
        <Text style={[styles.title, {color: palette.textPrimary}]}>Request Waterfall</Text>
        <Text style={[styles.total, {color: palette.accentStrong}]}>{formatDuration(timing.totalMs)}</Text>
      </View>

      {phases.map(p => {
        const leftPct = (p.start / total) * 100;
        const widthPct = p.ms === 0 ? 0 : Math.max(2.5, (p.ms / total) * 100);
        return (
          <View key={p.label} style={styles.row}>
            <View style={styles.rowLabel}>
              <Text style={[styles.label, {color: palette.textSecondary}]}>{p.label}</Text>
              <Text style={[styles.ms, {color: palette.textPrimary}]}>
                {p.ms === 0 ? '—' : formatDuration(p.ms)}
              </Text>
            </View>
            <View style={[styles.track, {backgroundColor: palette.surfaceMuted}]}>
              {widthPct > 0 ? (
                <View
                  style={[
                    styles.bar,
                    {left: `${leftPct}%`, width: `${Math.min(widthPct, 100 - leftPct)}%`, backgroundColor: p.color},
                  ]}
                />
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    gap: SPACING.md,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
  },
  total: {
    fontSize: 14,
    fontWeight: '700',
  },
  row: {
    gap: 5,
  },
  rowLabel: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
  },
  ms: {
    fontSize: 12,
    fontWeight: '700',
  },
  track: {
    height: 10,
    borderRadius: RADIUS.pill,
    overflow: 'hidden',
    position: 'relative',
  },
  bar: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderRadius: RADIUS.pill,
  },
});
