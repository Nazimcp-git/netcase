import React, {useMemo, useState} from 'react';
import {LayoutChangeEvent, StyleSheet, Text, View} from 'react-native';
import Svg, {Defs, Line, LinearGradient, Path, Stop} from 'react-native-svg';
import type {ThroughputPoint} from '../types/capture';
import {useTheme} from '../theme/ThemeContext';
import {formatRate} from '../services/formatters';
import {RADIUS, SPACING} from '../theme/palette';

interface Props {
  points: ThroughputPoint[];
  height?: number;
  compact?: boolean;
}

export function ThroughputChart({points, height = 112, compact = false}: Props) {
  const {palette} = useTheme();
  const [width, setWidth] = useState(320);

  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.floor(e.nativeEvent.layout.width);
    if (w > 40 && w !== width) setWidth(w);
  };

  const {rxLine, rxArea, txLine, maxVal, latestRx, latestTx} = useMemo(() => {
    if (points.length < 2) {
      return {rxLine: '', rxArea: '', txLine: '', maxVal: 1024, latestRx: 0, latestTx: 0};
    }
    let peak = 64 * 1024;
    for (const p of points) {
      if (p.rxBytesPerSec > peak) peak = p.rxBytesPerSec;
      if (p.txBytesPerSec > peak) peak = p.txBytesPerSec;
    }
    peak = peak * 1.15;

    const plotH = height - 8;
    const stepX = width / Math.max(points.length - 1, 1);

    const rxCoords = points.map((p, i) => ({
      x: i * stepX,
      y: Math.max(4, plotH - (p.rxBytesPerSec / peak) * (plotH - 6)),
    }));
    const txCoords = points.map((p, i) => ({
      x: i * stepX,
      y: Math.max(4, plotH - (p.txBytesPerSec / peak) * (plotH - 6)),
    }));

    const lineFrom = (coords: Array<{x: number; y: number}>) =>
      coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');

    const rl = lineFrom(rxCoords);
    const ra = `${rl} L${width.toFixed(1)},${plotH} L0,${plotH} Z`;
    const tl = lineFrom(txCoords);
    const last = points[points.length - 1];

    return {
      rxLine: rl,
      rxArea: ra,
      txLine: tl,
      maxVal: peak,
      latestRx: last?.rxBytesPerSec ?? 0,
      latestTx: last?.txBytesPerSec ?? 0,
    };
  }, [points, height, width]);

  return (
    <View
      onLayout={onLayout}
      accessibilityLabel={`Live throughput chart. Downlink ${formatRate(latestRx)}, uplink ${formatRate(latestTx)}`}
      style={[
        styles.container,
        {
          backgroundColor: palette.surface,
          borderColor: palette.border,
          paddingVertical: compact ? SPACING.sm : SPACING.md,
        },
      ]}>
      <View style={styles.headerRow}>
        <View style={styles.statGroup}>
          <View style={[styles.dot, {backgroundColor: palette.chartRx}]} />
          <Text style={[styles.statLabel, {color: palette.textMuted}]}>RX</Text>
          <Text style={[styles.statVal, {color: palette.textPrimary}]}>{formatRate(latestRx)}</Text>
        </View>
        <View style={styles.statGroup}>
          <View style={[styles.dot, {backgroundColor: palette.chartTx}]} />
          <Text style={[styles.statLabel, {color: palette.textMuted}]}>TX</Text>
          <Text style={[styles.statVal, {color: palette.textPrimary}]}>{formatRate(latestTx)}</Text>
        </View>
        <Text style={[styles.peakText, {color: palette.textMuted}]}>Peak {formatRate(maxVal)}</Text>
      </View>

      <Svg width={width - SPACING.md * 2} height={height}>
        <Defs>
          <LinearGradient id="rxGrad" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor={palette.chartRx} stopOpacity={0.32} />
            <Stop offset="100%" stopColor={palette.chartRx} stopOpacity={0.02} />
          </LinearGradient>
        </Defs>
        {[0.25, 0.5, 0.75].map(frac => (
          <Line
            key={frac}
            x1="0"
            x2={width}
            y1={frac * (height - 8)}
            y2={frac * (height - 8)}
            stroke={palette.chartGrid}
            strokeWidth={1}
          />
        ))}
        {rxArea ? <Path d={rxArea} fill="url(#rxGrad)" /> : null}
        {txLine ? (
          <Path
            d={txLine}
            fill="none"
            stroke={palette.chartTx}
            strokeWidth={1.6}
            strokeDasharray="4,3"
          />
        ) : null}
        {rxLine ? (
          <Path d={rxLine} fill="none" stroke={palette.chartRx} strokeWidth={2.2} />
        ) : null}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderWidth: 1,
    borderRadius: RADIUS.lg,
    paddingHorizontal: SPACING.md,
    overflow: 'hidden',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: SPACING.xs,
    gap: SPACING.md,
  },
  statGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  statVal: {
    fontSize: 12,
    fontWeight: '700',
  },
  peakText: {
    marginLeft: 'auto',
    fontSize: 11,
  },
});
