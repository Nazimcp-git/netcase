import React, {useMemo, useState} from 'react';
import {Pressable, StyleSheet, Text, TextInput, View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {FlashList} from '@shopify/flash-list';
import {useNavigation} from '@react-navigation/native';
import type {BottomTabNavigationProp} from '@react-navigation/bottom-tabs';
import type {BottomTabParamList} from '../navigation/types';
import type {AppSummary} from '../types/capture';
import {useTheme} from '../theme/ThemeContext';
import {useCaptureStore} from '../store/useCaptureStore';
import {formatBytes, formatCount} from '../services/formatters';
import {RADIUS, SPACING, TOUCH_TARGET} from '../theme/palette';
import {AppIcon} from '../components/AppIcon';
import {AppBadgeIcon} from '../components/AppBadgeIcon';
import {StatusBadge} from '../components/StatusBadge';
import {EmptyState} from '../components/EmptyState';

export function AppsScreen() {
  const {palette} = useTheme();
  const navigation = useNavigation<BottomTabNavigationProp<BottomTabParamList>>();
  const apps = useCaptureStore(s => s.apps);
  const setFilters = useCaptureStore(s => s.setFilters);
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return apps;
    return apps.filter(
      a => a.name.toLowerCase().includes(q) || a.packageName.toLowerCase().includes(q),
    );
  }, [apps, query]);

  const handleSelectApp = async (app: AppSummary) => {
    await setFilters({appUid: app.uid});
    navigation.navigate('Live');
  };

  return (
    <SafeAreaView edges={['top']} style={[styles.safe, {backgroundColor: palette.bg}]}>
      <View style={styles.header}>
        <Text style={[styles.title, {color: palette.textPrimary}]}>Apps</Text>
        <Text style={[styles.subtitle, {color: palette.textMuted}]}>
          Tap any app to filter the Live feed by UID
        </Text>
        <View style={[styles.searchBox, {backgroundColor: palette.surface, borderColor: palette.border}]}>
          <AppIcon name="search" color={palette.textMuted} size={17} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search app name or package..."
            placeholderTextColor={palette.textMuted}
            style={[styles.input, {color: palette.textPrimary}]}
          />
        </View>
      </View>

      {filtered.length === 0 ? (
        <EmptyState
          icon="apps"
          title="No apps found"
          description="No captured apps match your filter yet."
        />
      ) : (
        <FlashList
          data={filtered}
          keyExtractor={item => String(item.uid)}
          renderItem={({item}) => (
            <Pressable
              onPress={() => handleSelectApp(item)}
              accessibilityRole="button"
              accessibilityLabel={`Filter traffic for ${item.name}`}
              style={({pressed}) => [
                styles.row,
                {
                  backgroundColor: pressed ? palette.surfacePressed : palette.surface,
                  borderBottomColor: palette.border,
                },
              ]}>
              <AppBadgeIcon
                uri={item.iconUri}
                initials={item.initials}
                color={item.color}
                size={44}
              />
              <View style={styles.info}>
                <View style={styles.topRow}>
                  <Text numberOfLines={1} style={[styles.appName, {color: palette.textPrimary}]}>
                    {item.name}
                  </Text>
                  <Text style={[styles.totalBytes, {color: palette.accentStrong}]}>
                    {formatBytes(item.bytesRx + item.bytesTx)}
                  </Text>
                </View>
                <Text numberOfLines={1} style={[styles.pkg, {color: palette.textMuted}]}>
                  {item.packageName} · UID {item.uid}
                </Text>
                <View style={styles.metaBadges}>
                  <StatusBadge label={`${formatCount(item.requestCount)} reqs`} />
                  <StatusBadge label={`${formatCount(item.packetCount)} pkts`} />
                  <StatusBadge label={`↓ ${formatBytes(item.bytesRx, 0)}  ↑ ${formatBytes(item.bytesTx, 0)}`} />
                  {item.pinnedOrRejectedCount > 0 ? (
                    <StatusBadge label={`${formatCount(item.pinnedOrRejectedCount)} TLS rejected`} tone="error" />
                  ) : item.errorCount > 0 ? (
                    <StatusBadge label={`${formatCount(item.errorCount)} err`} tone="warning" />
                  ) : null}
                </View>
              </View>
              <AppIcon name="chevronRight" color={palette.textMuted} size={18} />
            </Pressable>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {flex: 1},
  header: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.md,
    gap: 6,
  },
  title: {fontSize: 22, fontWeight: '800'},
  subtitle: {fontSize: 12},
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: TOUCH_TARGET - 4,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    marginTop: 4,
  },
  input: {flex: 1, fontSize: 13},
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {color: '#FFFFFF', fontSize: 14, fontWeight: '800'},
  info: {flex: 1, gap: 4},
  topRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8},
  appName: {fontSize: 15, fontWeight: '700', flex: 1},
  totalBytes: {fontSize: 13, fontWeight: '800'},
  pkg: {fontSize: 11.5},
  metaBadges: {flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 2},
});
