import React, {useCallback, useEffect, useRef} from 'react';
import {
  ActivityIndicator,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {FlashList, type FlashListRef} from '@shopify/flash-list';
import {useNavigation} from '@react-navigation/native';
import type {NativeStackNavigationProp} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import type {HttpTransactionSummary} from '../types/capture';
import {useTheme} from '../theme/ThemeContext';
import {useCaptureStore} from '../store/useCaptureStore';
import {useSettingsStore} from '../store/useSettingsStore';
import {formatCount} from '../services/formatters';
import {RADIUS, SPACING, TOUCH_TARGET} from '../theme/palette';
import {AppIcon} from '../components/AppIcon';
import {ThroughputChart} from '../components/ThroughputChart';
import {CaptureHealthBanner} from '../components/CaptureHealthBanner';
import {FilterBar} from '../components/FilterBar';
import {TransactionRow} from '../components/TransactionRow';
import {EmptyState} from '../components/EmptyState';
import {StatusBadge} from '../components/StatusBadge';

export function LiveScreen() {
  const {palette} = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const listRef = useRef<FlashListRef<HttpTransactionSummary>>(null);

  const session = useCaptureStore(s => s.session);
  const counters = useCaptureStore(s => s.counters);
  const throughput = useCaptureStore(s => s.throughput);
  const items = useCaptureStore(s => s.items);
  const totalMatching = useCaptureStore(s => s.totalMatching);
  const lastQueryMs = useCaptureStore(s => s.lastQueryMs);
  const filters = useCaptureStore(s => s.filters);
  const apps = useCaptureStore(s => s.apps);
  const isLoadingList = useCaptureStore(s => s.isLoadingList);
  const isLoadingMore = useCaptureStore(s => s.isLoadingMore);
  const errorMessage = useCaptureStore(s => s.errorMessage);
  const newIds = useCaptureStore(s => s.newIds);
  const unseenNewCount = useCaptureStore(s => s.unseenNewCount);
  const topArrivalSeq = useCaptureStore(s => s.topArrivalSeq);
  const isNearTop = useCaptureStore(s => s.isNearTop);
  const setFilters = useCaptureStore(s => s.setFilters);
  const resetFilters = useCaptureStore(s => s.resetFilters);
  const setNearTop = useCaptureStore(s => s.setNearTop);
  const clearUnseenNew = useCaptureStore(s => s.clearUnseenNew);
  const loadMore = useCaptureStore(s => s.loadMore);
  const startCapture = useCaptureStore(s => s.startCapture);
  const stopCapture = useCaptureStore(s => s.stopCapture);
  const tickTelemetry = useCaptureStore(s => s.tickTelemetry);

  const hasSeenVpnDisclosure = useSettingsStore(s => s.hasSeenVpnDisclosure);
  const userCaEnabled = useSettingsStore(s => s.userCaEnabled);
  const ipv6Enabled = useSettingsStore(s => s.ipv6Enabled);
  const http3Enabled = useSettingsStore(s => s.http3Enabled);

  const isRunning = session?.state === 'running';

  useEffect(() => {
    const id = setInterval(() => {
      tickTelemetry();
    }, 1000);
    return () => clearInterval(id);
  }, [tickTelemetry]);

  // Smoothly keep the newest request visible when the user is already near the top
  useEffect(() => {
    if (topArrivalSeq > 0 && isNearTop) {
      listRef.current?.scrollToOffset({offset: 0, animated: true});
    }
  }, [topArrivalSeq, isNearTop]);

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = e.nativeEvent.contentOffset.y;
      setNearTop(y <= 48);
    },
    [setNearTop],
  );

  const handleJumpToTop = useCallback(() => {
    clearUnseenNew();
    listRef.current?.scrollToOffset({offset: 0, animated: true});
  }, [clearUnseenNew]);

  const handleToggleCapture = async () => {
    if (isRunning) {
      await stopCapture();
      return;
    }
    if (!hasSeenVpnDisclosure) {
      navigation.navigate('VpnDisclosure');
      return;
    }
    await startCapture({caEnabled: userCaEnabled, ipv6Enabled, http3Enabled});
  };

  const handleOpenDetail = useCallback(
    (transactionId: number) => {
      navigation.navigate('RequestDetail', {transactionId});
    },
    [navigation],
  );

  const renderItem = useCallback(
    ({item}: {item: HttpTransactionSummary}) => (
      <TransactionRow
        item={item}
        isNew={Boolean(newIds[item.id])}
        onPress={handleOpenDetail}
      />
    ),
    [handleOpenDetail, newIds],
  );

  const keyExtractor = useCallback((item: HttpTransactionSummary) => String(item.id), []);

  return (
    <SafeAreaView edges={['top']} style={[styles.safe, {backgroundColor: palette.bg}]}>
      <View style={styles.headerArea}>
        <View style={styles.titleRow}>
          <View style={styles.brandBlock}>
            <View style={styles.brandTitleRow}>
              <Text style={[styles.brand, {color: palette.textPrimary}]}>NetScope</Text>
              <StatusBadge
                label={
                  isRunning
                    ? session?.modeLabel === 'NATIVE VPN CAPTURE'
                      ? 'LIVE · VPN'
                      : 'LIVE · MOCK'
                    : session?.state.toUpperCase() ?? 'IDLE'
                }
                tone={
                  session?.state === 'stopped_disk_full' || session?.state === 'interrupted_by_os'
                    ? 'error'
                    : isRunning
                      ? 'accent'
                      : 'neutral'
                }
              />
            </View>
            <Text style={[styles.subtitle, {color: palette.textMuted}]}>
              {formatCount(totalMatching)} entries · query {lastQueryMs.toFixed(1)} ms · {session?.networkType ?? '—'}
            </Text>
          </View>

          <Pressable
            onPress={handleToggleCapture}
            accessibilityRole="button"
            accessibilityLabel={isRunning ? 'Stop capture' : 'Start capture'}
            style={[
              styles.captureBtn,
              {
                backgroundColor: isRunning ? palette.errorSoft : palette.accent,
                borderColor: isRunning ? palette.error : palette.accent,
              },
            ]}>
            <AppIcon
              name={isRunning ? 'stop' : 'play'}
              color={isRunning ? palette.error : palette.accentText}
              size={15}
            />
            <Text style={[styles.captureBtnText, {color: isRunning ? palette.error : palette.accentText}]}>
              {isRunning ? 'Stop' : 'Start'}
            </Text>
          </Pressable>
        </View>

        <ThroughputChart points={throughput} height={86} compact />
        <CaptureHealthBanner session={session} counters={counters} />
        <FilterBar
          filters={filters}
          apps={apps}
          onChange={patch => {
            setFilters(patch);
          }}
          onReset={() => {
            resetFilters();
          }}
        />
      </View>

      <View style={[styles.listWrap, {borderTopColor: palette.border}]}>
        {errorMessage ? (
          <EmptyState
            icon="error"
            tone="error"
            title="Capture Query Error"
            description={errorMessage}
            actionLabel="Retry"
            onAction={() => resetFilters()}
          />
        ) : !isLoadingList && items.length === 0 ? (
          <EmptyState
            icon="search"
            title="No matching traffic"
            description={
              counters?.transactionsTotal === 0
                ? 'All captures are cleared. Start capture to record packets and HTTP traffic.'
                : 'No entries match your active filters. Try clearing your search or time range.'
            }
            actionLabel={counters?.transactionsTotal === 0 ? 'Start Capture' : 'Reset Filters'}
            onAction={() => {
              if (counters?.transactionsTotal === 0) handleToggleCapture();
              else resetFilters();
            }}
          />
        ) : (
          <>
            <FlashList
              ref={listRef}
              data={items}
              extraData={newIds}
              renderItem={renderItem}
              keyExtractor={keyExtractor}
              onScroll={handleScroll}
              scrollEventThrottle={64}
              onEndReached={() => {
                loadMore();
              }}
              onEndReachedThreshold={0.45}
              ListFooterComponent={
                isLoadingMore ? (
                  <View style={styles.footerLoader}>
                    <ActivityIndicator color={palette.accent} />
                    <Text style={[styles.footerText, {color: palette.textMuted}]}>
                      Loading next keyset page…
                    </Text>
                  </View>
                ) : null
              }
            />

            {unseenNewCount > 0 ? (
              <Pressable
                onPress={handleJumpToTop}
                accessibilityRole="button"
                accessibilityLabel={`Jump to top. ${unseenNewCount} new requests`}
                style={[
                  styles.newPill,
                  {
                    backgroundColor: palette.accent,
                    shadowColor: '#000000',
                  },
                ]}>
                <Text style={[styles.newPillText, {color: palette.accentText}]}>
                  ↑ {unseenNewCount} new {unseenNewCount === 1 ? 'request' : 'requests'} · Top
                </Text>
              </Pressable>
            ) : null}
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {flex: 1},
  headerArea: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.sm,
    gap: SPACING.sm,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  brandBlock: {
    flex: 1,
    gap: 2,
  },
  brandTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brand: {
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 11.5,
  },
  captureBtn: {
    minHeight: TOUCH_TARGET - 4,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  captureBtnText: {
    fontSize: 13,
    fontWeight: '800',
  },
  listWrap: {
    flex: 1,
    borderTopWidth: 1,
    position: 'relative',
  },
  newPill: {
    position: 'absolute',
    top: 10,
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
    elevation: 6,
    shadowOffset: {width: 0, height: 3},
    shadowOpacity: 0.35,
    shadowRadius: 6,
  },
  newPillText: {
    fontSize: 12.5,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  footerLoader: {
    paddingVertical: SPACING.md,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  footerText: {
    fontSize: 12,
  },
});
