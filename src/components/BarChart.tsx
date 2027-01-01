import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {useTheme} from '../theme/ThemeContext';
import {RADIUS, SPACING} from '../theme/palette';

export interface BarDatum {
  label: string;
  value: number;
  displayValue: string;
  sublabel?: string;
  color?: string;
}

interface Props {
  title: string;
  data: BarDatum[];
}

export function BarChart({title, data}: Props) {
  const {palette} = useTheme();
  const maxVal = Math.max(1, ...data.map(d => d.value));

  return (
    <View style={[styles.card, {backgroundColor: palette.surface, borderColor: palette.border}]}>
      <Text style={[styles.title, {color: palette.textPrimary}]}>{title}</Text>
      {data.length === 0 ? (
        <Text style={[styles.empty, {color: palette.textMuted}]}>No data recorded yet.</Text>
      ) : (
        <View style={styles.list}>
          {data.map(item => {
            const pct = Math.max(2, (item.value / maxVal) * 100);
            return (
              <View key={item.label} style={styles.row}>
                <View style={styles.labelRow}>
                  <View style={styles.leftText}>
                    <Text numberOfLines={1} style={[styles.label, {color: palette.textPrimary}]}>
                      {item.label}
                    </Text>
                    {item.sublabel ? (
                      <Text numberOfLines={1} style={[styles.sublabel, {color: palette.textMuted}]}>
                        {item.sublabel}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={[styles.value, {color: palette.textSecondary}]}>
                    {item.displayValue}
                  </Text>
                </View>
                <View style={[styles.track, {backgroundColor: palette.surfaceMuted}]}>
                  <View
                    style={[
                      styles.fill,
                      {
                        width: `${pct}%`,
                        backgroundColor: item.color ?? palette.accent,
                      },
                    ]}
                  />
                </View>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
  },
  empty: {
    fontSize: 13,
    paddingVertical: SPACING.sm,
  },
  list: {
    gap: SPACING.sm,
  },
  row: {
    gap: 5,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: SPACING.sm,
  },
  leftText: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    flexShrink: 1,
  },
  sublabel: {
    fontSize: 11,
  },
  value: {
    fontSize: 12,
    fontWeight: '700',
  },
  track: {
    height: 8,
    borderRadius: RADIUS.pill,
    overflow: 'hidden',
  },
  fill: {
    height: 8,
    borderRadius: RADIUS.pill,
  },
});
