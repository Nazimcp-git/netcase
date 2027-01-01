import React from 'react';
import {Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useNavigation} from '@react-navigation/native';
import type {NativeStackNavigationProp} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import {useTheme} from '../theme/ThemeContext';
import {useCaptureStore} from '../store/useCaptureStore';
import {formatBytes, formatCount, formatTimestamp} from '../services/formatters';
import {RADIUS, SPACING} from '../theme/palette';
import {ThroughputChart} from '../components/ThroughputChart';
import {BarChart} from '../components/BarChart';
import {StatusBadge} from '../components/StatusBadge';
import {AppIcon} from '../components/AppIcon';

export function InsightsScreen() {
  const {palette} = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const throughput = useCaptureStore(s => s.throughput);
  const insights = useCaptureStore(s => s.insights);
  const counters = useCaptureStore(s => s.counters);
  const alerts = useCaptureStore(s => s.alerts);
  const acknowledgeAlert = useCaptureStore(s => s.acknowledgeAlert);

  return (
    <SafeAreaView edges={['top']} style={[styles.safe, {backgroundColor: palette.bg}]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View>
          <Text style={[styles.title, {color: palette.textPrimary}]}>Insights</Text>
          <Text style={[styles.subtitle, {color: palette.textMuted}]}>
            Aggregated traffic, reliability ledger & security alerts
          </Text>
        </View>

        <View style={styles.kpiRow}>
          <KpiCard
            label="Requests"
            value={formatCount(insights?.totalRequests ?? 0)}
            tone="neutral"
          />
          <KpiCard
            label="Error Rate"
            value={`${(insights?.errorRatePercent ?? 0).toFixed(1)}%`}
            tone={(insights?.errorRatePercent ?? 0) > 5 ? 'error' : 'accent'}
          />
          <KpiCard
            label="Silent Drops"
            value={String(counters?.droppedPackets ?? 0)}
            tone={(counters?.droppedPackets ?? 0) > 0 ? 'error' : 'accent'}
          />
        </View>

        <ThroughputChart points={throughput} height={132} />

        <BarChart
          title="Data per App"
          data={(insights?.topApps ?? []).map(a => ({
            label: a.name,
            value: a.bytesRx + a.bytesTx,
            displayValue: formatBytes(a.bytesRx + a.bytesTx),
            color: a.color,
          }))}
        />

        <BarChart
          title="Top Domains"
          data={(insights?.topDomains ?? []).map(d => ({
            label: d.host,
            sublabel: `${formatCount(d.requests)} reqs`,
            value: d.bytes,
            displayValue: formatBytes(d.bytes),
            color: d.errors > d.requests * 0.15 ? palette.error : palette.accent,
          }))}
        />

        <BarChart
          title="Status & TLS Error Breakdown"
          data={(insights?.statusBuckets ?? []).map(s => ({
            label: s.label,
            value: s.count,
            displayValue: formatCount(s.count),
            color: s.isError ? palette.error : s.isWarning ? palette.warning : palette.accent,
          }))}
        />

        <View style={[styles.card, {backgroundColor: palette.surface, borderColor: palette.border}]}>
          <View style={styles.cardHeader}>
            <Text style={[styles.cardTitle, {color: palette.textPrimary}]}>
              Alerts ({alerts.filter(a => !a.acknowledged).length} unread)
            </Text>
          </View>
          {alerts.length === 0 ? (
            <Text style={[styles.empty, {color: palette.textMuted}]}>No active alerts.</Text>
          ) : (
            alerts.map(a => (
              <Pressable
                key={a.id}
                onPress={() => {
                  if (a.transactionId !== null) {
                    navigation.navigate('RequestDetail', {transactionId: a.transactionId});
                  }
                }}
                style={[
                  styles.alertRow,
                  {
                    borderTopColor: palette.border,
                    opacity: a.acknowledged ? 0.6 : 1,
                  },
                ]}>
                <AppIcon
                  name={a.severity === 'error' ? 'error' : 'warning'}
                  color={a.severity === 'error' ? palette.error : palette.warning}
                  size={18}
                />
                <View style={{flex: 1, gap: 2}}>
                  <Text style={[styles.alertTitle, {color: palette.textPrimary}]}>{a.title}</Text>
                  <Text style={[styles.alertMsg, {color: palette.textSecondary}]}>{a.message}</Text>
                  <Text style={[styles.alertMeta, {color: palette.textMuted}]}>
                    {a.appName} · {formatTimestamp(a.createdAtMs).slice(0, 8)}
                  </Text>
                </View>
                {!a.acknowledged ? (
                  <Pressable
                    onPress={() => acknowledgeAlert(a.id)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel="Acknowledge alert"
                    style={[styles.ackBtn, {backgroundColor: palette.surfaceMuted}]}>
                    <AppIcon name="check" color={palette.accentStrong} size={15} />
                  </Pressable>
                ) : null}
              </Pressable>
            ))
          )}
        </View>

        <View style={[styles.card, {backgroundColor: palette.surface, borderColor: palette.border}]}>
          <Text style={[styles.cardTitle, {color: palette.textPrimary}]}>
            Completeness Accounting Ledger
          </Text>
          {(counters?.reasons ?? []).map(r => (
            <View key={r.key} style={[styles.ledgerRow, {borderTopColor: palette.border}]}>
              <Text style={[styles.ledgerLabel, {color: palette.textSecondary}]}>{r.label}</Text>
              <StatusBadge
                label={formatCount(r.count)}
                tone={
                  r.count === 0
                    ? 'neutral'
                    : r.severity === 'error'
                      ? 'error'
                      : r.severity === 'warning'
                        ? 'warning'
                        : 'neutral'
                }
                mono
              />
            </View>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function KpiCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: 'neutral' | 'accent' | 'error';
}) {
  const {palette} = useTheme();
  const fg =
    tone === 'error'
      ? palette.error
      : tone === 'accent'
        ? palette.accentStrong
        : palette.textPrimary;
  return (
    <View style={[styles.kpi, {backgroundColor: palette.surface, borderColor: palette.border}]}>
      <Text style={[styles.kpiLabel, {color: palette.textMuted}]}>{label}</Text>
      <Text style={[styles.kpiValue, {color: fg}]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: {flex: 1},
  scroll: {padding: SPACING.md, gap: SPACING.md, paddingBottom: 36},
  title: {fontSize: 22, fontWeight: '800'},
  subtitle: {fontSize: 12, marginTop: 2},
  kpiRow: {flexDirection: 'row', gap: SPACING.sm},
  kpi: {
    flex: 1,
    borderWidth: 1,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    gap: 4,
  },
  kpiLabel: {fontSize: 11, fontWeight: '700'},
  kpiValue: {fontSize: 20, fontWeight: '800'},
  card: {
    borderWidth: 1,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    gap: 8,
  },
  cardHeader: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
  cardTitle: {fontSize: 15, fontWeight: '700'},
  empty: {fontSize: 13},
  alertRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  alertTitle: {fontSize: 13, fontWeight: '700'},
  alertMsg: {fontSize: 12, lineHeight: 17},
  alertMeta: {fontSize: 11},
  ackBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ledgerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  ledgerLabel: {fontSize: 12.5, flex: 1, paddingRight: 8},
});
