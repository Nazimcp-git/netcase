import React, {useState} from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useNavigation} from '@react-navigation/native';
import type {NativeStackNavigationProp} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import type {ExportFormat} from '../types/capture';
import {useTheme} from '../theme/ThemeContext';
import {useSettingsStore} from '../store/useSettingsStore';
import {useLockStore} from '../store/useLockStore';
import {useCaptureStore} from '../store/useCaptureStore';
import {nativeBridge} from '../services/nativeBridge';
import {formatBytes, formatCount, shortHash} from '../services/formatters';
import {MONO_FONT, RADIUS, SPACING, TOUCH_TARGET} from '../theme/palette';
import {AppIcon} from '../components/AppIcon';

const DEBUG_CONFIG_SNIPPET = `<!-- app/src/debug/res/xml/network_security_config.xml -->
<network-security-config>
  <debug-overrides>
    <trust-anchors>
      <certificates src="system" />
      <certificates src="user" />
    </trust-anchors>
  </debug-overrides>
</network-security-config>`;

export function SettingsScreen() {
  const {palette} = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const settings = useSettingsStore();
  const lock = useLockStore();
  const counters = useCaptureStore(s => s.counters);
  const setDatasetSize = useCaptureStore(s => s.setDatasetSize);
  const simulateOsKill = useCaptureStore(s => s.simulateOsKill);
  const simulateDiskFull = useCaptureStore(s => s.simulateDiskFull);
  const deleteAll = useCaptureStore(s => s.deleteAll);

  const [showCaModal, setShowCaModal] = useState(false);
  const [showLicenses, setShowLicenses] = useState(false);

  const handleExport = async (format: ExportFormat) => {
    const res = await nativeBridge.exportCapture(format);
    Alert.alert(
      `${format} Export (Phase 1 Preview)`,
      `Records: ${formatCount(res.records)}\nEstimated size: ${formatBytes(res.bytes)}\nSHA-256: ${shortHash(res.sha256)}\n\nPhase 6 wires streaming disk export to:\n${res.path}`,
    );
  };

  const handleDeleteAll = () => {
    Alert.alert(
      'Delete All Captures?',
      'This permanently wipes SQLite metadata, body blobs, and PCAPNG segments. Nothing is uploaded anywhere.',
      [
        {text: 'Cancel', style: 'cancel'},
        {
          text: 'Delete All',
          style: 'destructive',
          onPress: async () => {
            await deleteAll();
            Alert.alert('Deleted', 'All local capture data has been cleared.');
          },
        },
      ],
    );
  };

  const handleToggle100k = async (enabled: boolean) => {
    settings.setStressTest100k(enabled);
    await setDatasetSize(enabled ? 100_000 : 2_500);
  };

  return (
    <SafeAreaView edges={['top']} style={[styles.safe, {backgroundColor: palette.bg}]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.title, {color: palette.textPrimary}]}>Settings</Text>

        <SectionCard title="Appearance">
          <View style={styles.segmentRow}>
            {(['dark', 'light', 'system'] as const).map(mode => {
              const active = settings.themeMode === mode;
              return (
                <Pressable
                  key={mode}
                  onPress={() => settings.setThemeMode(mode)}
                  accessibilityRole="button"
                  style={[
                    styles.segBtn,
                    {
                      backgroundColor: active ? palette.accent : palette.surfaceMuted,
                      borderColor: active ? palette.accent : palette.border,
                    },
                  ]}>
                  <Text
                    style={[
                      styles.segText,
                      {color: active ? palette.accentText : palette.textSecondary},
                    ]}>
                    {mode.toUpperCase()}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </SectionCard>

        <SectionCard title="Capture Engine">
          <ToggleRow
            label="Capture IPv6"
            description="Dual-stack TUN routes for IPv4 + IPv6"
            value={settings.ipv6Enabled}
            onValueChange={settings.setIpv6Enabled}
          />
          <ToggleRow
            label="Capture HTTP/3 (QUIC)"
            description="Raw UDP/443 always saved; decryption opt-in"
            value={settings.http3Enabled}
            onValueChange={settings.setHttp3Enabled}
          />
          <ToggleRow
            label="Decrypt HTTPS (User CA)"
            description="Never bypasses cert pinning"
            value={settings.userCaEnabled}
            onValueChange={settings.setUserCaEnabled}
          />
          <ActionRow
            label="CA Certificate & Debug App Guide"
            sublabel="network_security_config.xml (debug builds only)"
            onPress={() => setShowCaModal(true)}
          />
          <ActionRow
            label="View VPN Permission Disclosure"
            sublabel="Exact list of what is and is not captured"
            onPress={() => navigation.navigate('VpnDisclosure')}
          />
        </SectionCard>

        <SectionCard title="Privacy & App Lock">
          <ToggleRow
            label="Mask secrets by default"
            description="Passwords, tokens, cookies & API keys (tap to reveal)"
            value={settings.maskSecretsByDefault}
            onValueChange={settings.setMaskSecretsByDefault}
          />
          <ToggleRow
            label="Lock app with PIN / Biometric"
            description="Mock PIN: 1234 · Phase 5 binds Android Keystore"
            value={lock.lockEnabled}
            onValueChange={lock.setLockEnabled}
          />
          {lock.lockEnabled ? (
            <ActionRow
              label="Lock Screen Now"
              sublabel="Test PIN & fingerprint unlock gate"
              onPress={() => lock.lockNow()}
            />
          ) : null}
          <InfoRow
            label="Capture Storage Used"
            value={formatBytes(counters?.diskUsedByCapturesBytes ?? 0)}
          />
          <InfoRow
            label="Disk Safety Floor"
            value={`${settings.diskSafetyFloorMb} MB free`}
          />
        </SectionCard>

        <SectionCard title="Export Captures (Phase 6 Wiring)">
          <View style={styles.exportRow}>
            {(['HAR', 'PCAP', 'PCAPNG', 'CSV'] as ExportFormat[]).map(fmt => (
              <Pressable
                key={fmt}
                onPress={() => handleExport(fmt)}
                accessibilityRole="button"
                style={[styles.exportBtn, {backgroundColor: palette.surfaceMuted, borderColor: palette.border}]}>
                <AppIcon name="download" color={palette.accentStrong} size={15} />
                <Text style={[styles.exportText, {color: palette.textPrimary}]}>{fmt}</Text>
              </Pressable>
            ))}
          </View>
        </SectionCard>

        <SectionCard title="Phase 1 Reliability & 100k Stress Harness">
          <ToggleRow
            label="100,000 Entry Mode"
            description="Verifies keyset pagination & FlashList performance"
            value={settings.stressTest100k}
            onValueChange={handleToggle100k}
          />
          <ActionRow
            label="Simulate OS Service Kill"
            sublabel="Verify interrupted_by_os recovery banner"
            onPress={() => simulateOsKill()}
          />
          <ActionRow
            label="Simulate Disk Full Pause"
            sublabel="Verify clean pause at safety floor"
            onPress={() => simulateDiskFull()}
          />
        </SectionCard>

        <SectionCard title="About & Danger Zone">
          <ActionRow
            label="Open-Source Licenses"
            sublabel="gVisor (Apache-2.0), SQLCipher (BSD-style), MIT deps"
            onPress={() => setShowLicenses(true)}
          />
          <Pressable
            onPress={handleDeleteAll}
            accessibilityRole="button"
            style={[styles.deleteBtn, {backgroundColor: palette.errorSoft, borderColor: palette.error}]}>
            <AppIcon name="trash" color={palette.error} size={17} />
            <Text style={[styles.deleteText, {color: palette.error}]}>Delete All Local Captures</Text>
          </Pressable>
        </SectionCard>
      </ScrollView>

      <Modal visible={showCaModal} transparent animationType="slide" onRequestClose={() => setShowCaModal(false)}>
        <View style={[styles.backdrop, {backgroundColor: palette.overlay}]}>
          <View style={[styles.sheet, {backgroundColor: palette.bgElevated, borderColor: palette.border}]}>
            <Text style={[styles.sheetTitle, {color: palette.textPrimary}]}>User CA & Own-App Debug Trust</Text>
            <Text style={[styles.sheetBody, {color: palette.textSecondary}]}>
              NetScope never bypasses certificate pinning. For your own Android apps, add this strictly inside src/debug/ (never release):
            </Text>
            <View style={[styles.codeBox, {backgroundColor: palette.monoBg, borderColor: palette.border}]}>
              <Text selectable style={[styles.codeText, {color: palette.accentStrong}]}>
                {DEBUG_CONFIG_SNIPPET}
              </Text>
            </View>
            <Pressable
              onPress={() => setShowCaModal(false)}
              style={[styles.modalClose, {backgroundColor: palette.accent}]}>
              <Text style={{color: palette.accentText, fontWeight: '700'}}>Close</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <Modal visible={showLicenses} transparent animationType="slide" onRequestClose={() => setShowLicenses(false)}>
        <View style={[styles.backdrop, {backgroundColor: palette.overlay}]}>
          <View style={[styles.sheet, {backgroundColor: palette.bgElevated, borderColor: palette.border}]}>
            <Text style={[styles.sheetTitle, {color: palette.textPrimary}]}>Open-Source Licenses</Text>
            <Text style={[styles.sheetBody, {color: palette.textSecondary}]}>
              • Google gVisor netstack — Apache-2.0 (planned Phases 2–6){'\n'}
              • xjasonlyu/tun2socks (reference) — MIT{'\n'}
              • quic-go — MIT (planned Phases 4–5){'\n'}
              • SQLCipher Community Edition — BSD-style (planned Phases 2–6){'\n'}
              • React Native, React Navigation, Zustand, FlashList, react-native-svg — MIT{'\n'}
              • Rejected: zdtun (GPL-3.0 copyleft)
            </Text>
            <Pressable
              onPress={() => setShowLicenses(false)}
              style={[styles.modalClose, {backgroundColor: palette.accent}]}>
              <Text style={{color: palette.accentText, fontWeight: '700'}}>Close</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function SectionCard({title, children}: {title: string; children: React.ReactNode}) {
  const {palette} = useTheme();
  return (
    <View style={[styles.card, {backgroundColor: palette.surface, borderColor: palette.border}]}>
      <Text style={[styles.sectionTitle, {color: palette.accentStrong}]}>{title}</Text>
      {children}
    </View>
  );
}

function ToggleRow({
  label,
  description,
  value,
  onValueChange,
}: {
  label: string;
  description: string;
  value: boolean;
  onValueChange: (v: boolean) => void;
}) {
  const {palette} = useTheme();
  return (
    <View style={[styles.row, {borderTopColor: palette.border}]}>
      <View style={{flex: 1, gap: 2}}>
        <Text style={[styles.rowLabel, {color: palette.textPrimary}]}>{label}</Text>
        <Text style={[styles.rowDesc, {color: palette.textMuted}]}>{description}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{false: palette.surfaceMuted, true: palette.accentSoft}}
        thumbColor={value ? palette.accent : palette.textMuted}
      />
    </View>
  );
}

function ActionRow({
  label,
  sublabel,
  onPress,
}: {
  label: string;
  sublabel: string;
  onPress: () => void;
}) {
  const {palette} = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={[styles.row, {borderTopColor: palette.border}]}>
      <View style={{flex: 1, gap: 2}}>
        <Text style={[styles.rowLabel, {color: palette.textPrimary}]}>{label}</Text>
        <Text style={[styles.rowDesc, {color: palette.textMuted}]}>{sublabel}</Text>
      </View>
      <AppIcon name="chevronRight" color={palette.textMuted} size={18} />
    </Pressable>
  );
}

function InfoRow({label, value}: {label: string; value: string}) {
  const {palette} = useTheme();
  return (
    <View style={[styles.row, {borderTopColor: palette.border}]}>
      <Text style={[styles.rowLabel, {color: palette.textSecondary}]}>{label}</Text>
      <Text style={[styles.rowValue, {color: palette.textPrimary}]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: {flex: 1},
  scroll: {padding: SPACING.md, gap: SPACING.md, paddingBottom: 40},
  title: {fontSize: 22, fontWeight: '800'},
  card: {
    borderWidth: 1,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    gap: 8,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  segmentRow: {flexDirection: 'row', gap: 8},
  segBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segText: {fontSize: 12, fontWeight: '700'},
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    minHeight: TOUCH_TARGET,
  },
  rowLabel: {fontSize: 14, fontWeight: '600'},
  rowDesc: {fontSize: 11.5},
  rowValue: {fontSize: 13, fontWeight: '700'},
  exportRow: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  exportBtn: {
    minHeight: 42,
    paddingHorizontal: 14,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  exportText: {fontSize: 12.5, fontWeight: '700'},
  deleteBtn: {
    minHeight: TOUCH_TARGET,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 6,
  },
  deleteText: {fontSize: 14, fontWeight: '700'},
  backdrop: {flex: 1, justifyContent: 'flex-end'},
  sheet: {
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  sheetTitle: {fontSize: 18, fontWeight: '700'},
  sheetBody: {fontSize: 13, lineHeight: 20},
  codeBox: {borderWidth: 1, borderRadius: RADIUS.md, padding: SPACING.md},
  codeText: {fontFamily: MONO_FONT, fontSize: 11, lineHeight: 16},
  modalClose: {
    minHeight: TOUCH_TARGET,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
