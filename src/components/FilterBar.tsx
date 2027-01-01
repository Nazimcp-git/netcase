import React, {useState} from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type {AppSummary, DecryptState, HttpMethod, Protocol} from '../types/capture';
import {
  countActiveFilters,
  type CaptureFilters,
  type StatusClassFilter,
  type TimeRangeFilter,
} from '../types/filters';
import {useTheme} from '../theme/ThemeContext';
import {RADIUS, SPACING, TOUCH_TARGET} from '../theme/palette';
import {AppIcon} from './AppIcon';

interface Props {
  filters: CaptureFilters;
  apps: AppSummary[];
  onChange: (patch: Partial<CaptureFilters>) => void;
  onReset: () => void;
}

const METHODS: Array<HttpMethod | 'ALL'> = ['ALL', 'GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'QUERY'];
const STATUSES: StatusClassFilter[] = ['ALL', '2xx', '3xx', '4xx', '5xx', 'ERR'];
const PROTOCOLS: Array<Protocol | 'ALL'> = ['ALL', 'HTTP/2', 'HTTP/1.1', 'HTTP/3', 'HTTPS', 'WSS', 'DNS'];
const TIME_RANGES: TimeRangeFilter[] = ['ALL', '1m', '5m', '15m', '1h', '24h'];
const DECRYPT_STATES: Array<{key: DecryptState | 'ALL'; label: string}> = [
  {key: 'ALL', label: 'All TLS'},
  {key: 'decrypted_user_ca', label: 'Decrypted'},
  {key: 'plaintext', label: 'Plaintext'},
  {key: 'encrypted_no_ca', label: 'Enc (CA off)'},
  {key: 'encrypted_untrusted_or_pinned', label: 'Pinned/Rejected'},
  {key: 'quic_encrypted_passthrough', label: 'QUIC raw'},
];

export function FilterBar({filters, apps, onChange, onReset}: Props) {
  const {palette} = useTheme();
  const [modalOpen, setModalOpen] = useState(false);
  const activeCount = countActiveFilters(filters);

  return (
    <View style={styles.wrap}>
      <View style={styles.searchRow}>
        <View
          style={[
            styles.searchBox,
            {backgroundColor: palette.surface, borderColor: palette.border},
          ]}>
          <AppIcon name="search" color={palette.textMuted} size={17} />
          <TextInput
            value={filters.search}
            onChangeText={search => onChange({search})}
            placeholder="Filter host, path, app, IP, status..."
            placeholderTextColor={palette.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel="Search captured requests"
            style={[styles.input, {color: palette.textPrimary}]}
          />
          {filters.search.length > 0 ? (
            <Pressable
              onPress={() => onChange({search: ''})}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Clear search">
              <AppIcon name="close" color={palette.textMuted} size={17} />
            </Pressable>
          ) : null}
        </View>

        <Pressable
          onPress={() => setModalOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Open advanced filters"
          style={[
            styles.filterBtn,
            {
              backgroundColor: activeCount > 0 ? palette.accentSoft : palette.surface,
              borderColor: activeCount > 0 ? palette.accent : palette.border,
            },
          ]}>
          <AppIcon
            name="filter"
            color={activeCount > 0 ? palette.accentStrong : palette.textSecondary}
            size={18}
          />
          {activeCount > 0 ? (
            <Text style={[styles.badgeCount, {color: palette.accentStrong}]}>{activeCount}</Text>
          ) : null}
        </Pressable>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipsRow}>
        <Chip
          label="Warnings / Errors"
          active={filters.onlyWarningsOrErrors}
          tone="warning"
          onPress={() => onChange({onlyWarningsOrErrors: !filters.onlyWarningsOrErrors})}
        />
        <Chip
          label="HTTP/2"
          active={filters.protocol === 'HTTP/2'}
          onPress={() => onChange({protocol: filters.protocol === 'HTTP/2' ? 'ALL' : 'HTTP/2'})}
        />
        <Chip
          label="HTTP/3"
          active={filters.protocol === 'HTTP/3'}
          onPress={() => onChange({protocol: filters.protocol === 'HTTP/3' ? 'ALL' : 'HTTP/3'})}
        />
        <Chip
          label="WSS"
          active={filters.protocol === 'WSS'}
          onPress={() => onChange({protocol: filters.protocol === 'WSS' ? 'ALL' : 'WSS'})}
        />
        <Chip
          label="DNS"
          active={filters.protocol === 'DNS'}
          onPress={() => onChange({protocol: filters.protocol === 'DNS' ? 'ALL' : 'DNS'})}
        />
        <Chip
          label="Pinned"
          active={filters.decryptState === 'encrypted_untrusted_or_pinned'}
          tone="error"
          onPress={() =>
            onChange({
              decryptState:
                filters.decryptState === 'encrypted_untrusted_or_pinned'
                  ? 'ALL'
                  : 'encrypted_untrusted_or_pinned',
            })
          }
        />
        {activeCount > 0 ? <Chip label="Reset" active={false} onPress={onReset} /> : null}
      </ScrollView>

      <Modal visible={modalOpen} transparent animationType="slide" onRequestClose={() => setModalOpen(false)}>
        <View style={[styles.backdrop, {backgroundColor: palette.overlay}]}>
          <View style={[styles.sheet, {backgroundColor: palette.bgElevated, borderColor: palette.border}]}>
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, {color: palette.textPrimary}]}>Advanced Filters</Text>
              <Pressable
                onPress={() => setModalOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Close filters"
                style={styles.closeBtn}>
                <AppIcon name="close" color={palette.textSecondary} size={22} />
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={{gap: SPACING.md, paddingBottom: SPACING.lg}}>
              <Section title="App">
                <Chip
                  label="All Apps"
                  active={filters.appUid === null}
                  onPress={() => onChange({appUid: null})}
                />
                {apps.map(a => (
                  <Chip
                    key={a.uid}
                    label={a.name}
                    active={filters.appUid === a.uid}
                    onPress={() => onChange({appUid: filters.appUid === a.uid ? null : a.uid})}
                  />
                ))}
              </Section>

              <Section title="Method">
                {METHODS.map(m => (
                  <Chip
                    key={m}
                    label={m}
                    active={filters.method === m}
                    onPress={() => onChange({method: m})}
                  />
                ))}
              </Section>

              <Section title="Status">
                {STATUSES.map(s => (
                  <Chip
                    key={s}
                    label={s}
                    active={filters.statusClass === s}
                    tone={s === '5xx' || s === 'ERR' ? 'error' : s === '4xx' ? 'warning' : 'accent'}
                    onPress={() => onChange({statusClass: s})}
                  />
                ))}
              </Section>

              <Section title="Protocol">
                {PROTOCOLS.map(p => (
                  <Chip
                    key={p}
                    label={p}
                    active={filters.protocol === p}
                    onPress={() => onChange({protocol: p})}
                  />
                ))}
              </Section>

              <Section title="TLS / Decryption State">
                {DECRYPT_STATES.map(d => (
                  <Chip
                    key={d.key}
                    label={d.label}
                    active={filters.decryptState === d.key}
                    tone={d.key === 'encrypted_untrusted_or_pinned' ? 'error' : 'accent'}
                    onPress={() => onChange({decryptState: d.key})}
                  />
                ))}
              </Section>

              <Section title="Time Range">
                {TIME_RANGES.map(t => (
                  <Chip
                    key={t}
                    label={t === 'ALL' ? 'All Time' : `Last ${t}`}
                    active={filters.timeRange === t}
                    onPress={() => onChange({timeRange: t})}
                  />
                ))}
              </Section>
            </ScrollView>

            <View style={styles.sheetFooter}>
              <Pressable
                onPress={onReset}
                accessibilityRole="button"
                style={[styles.footerBtn, {backgroundColor: palette.surfaceMuted}]}>
                <Text style={[styles.footerBtnText, {color: palette.textPrimary}]}>Reset All</Text>
              </Pressable>
              <Pressable
                onPress={() => setModalOpen(false)}
                accessibilityRole="button"
                style={[styles.footerBtn, {backgroundColor: palette.accent}]}>
                <Text style={[styles.footerBtnText, {color: palette.accentText}]}>Done</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function Section({title, children}: {title: string; children: React.ReactNode}) {
  const {palette} = useTheme();
  return (
    <View style={{gap: 8}}>
      <Text style={[styles.sectionTitle, {color: palette.textSecondary}]}>{title}</Text>
      <View style={styles.wrapChips}>{children}</View>
    </View>
  );
}

function Chip({
  label,
  active,
  tone = 'accent',
  onPress,
}: {
  label: string;
  active: boolean;
  tone?: 'accent' | 'warning' | 'error';
  onPress: () => void;
}) {
  const {palette} = useTheme();
  const bg = active
    ? tone === 'error'
      ? palette.errorSoft
      : tone === 'warning'
        ? palette.warningSoft
        : palette.accentSoft
    : palette.surface;
  const border = active
    ? tone === 'error'
      ? palette.error
      : tone === 'warning'
        ? palette.warning
        : palette.accent
    : palette.border;
  const fg = active
    ? tone === 'error'
      ? palette.error
      : tone === 'warning'
        ? palette.warning
        : palette.accentStrong
    : palette.textSecondary;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{selected: active}}
      style={[styles.chip, {backgroundColor: bg, borderColor: border}]}>
      <Text style={[styles.chipText, {color: fg}]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8,
  },
  searchRow: {
    flexDirection: 'row',
    gap: 8,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: TOUCH_TARGET - 4,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
  },
  input: {
    flex: 1,
    fontSize: 13,
    paddingVertical: 8,
  },
  filterBtn: {
    minWidth: TOUCH_TARGET - 4,
    minHeight: TOUCH_TARGET - 4,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: RADIUS.md,
  },
  badgeCount: {
    fontSize: 12,
    fontWeight: '700',
  },
  chipsRow: {
    gap: 6,
    paddingRight: SPACING.md,
  },
  wrapChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    borderWidth: 1,
    borderRadius: RADIUS.pill,
    paddingHorizontal: 11,
    paddingVertical: 6,
    minHeight: 32,
    justifyContent: 'center',
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '85%',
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
  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  sheetFooter: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  footerBtn: {
    flex: 1,
    minHeight: TOUCH_TARGET,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
