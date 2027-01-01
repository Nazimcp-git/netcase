import React from 'react';
import {Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import {useTheme} from '../theme/ThemeContext';
import {useSettingsStore} from '../store/useSettingsStore';
import {useCaptureStore} from '../store/useCaptureStore';
import {nativeBridge} from '../services/nativeBridge';
import {RADIUS, SPACING, TOUCH_TARGET} from '../theme/palette';
import {AppIcon} from '../components/AppIcon';

type Props = NativeStackScreenProps<RootStackParamList, 'VpnDisclosure'>;

export function VpnDisclosureScreen({navigation}: Props) {
  const {palette} = useTheme();
  const setHasSeenVpnDisclosure = useSettingsStore(s => s.setHasSeenVpnDisclosure);
  const userCaEnabled = useSettingsStore(s => s.userCaEnabled);
  const ipv6Enabled = useSettingsStore(s => s.ipv6Enabled);
  const http3Enabled = useSettingsStore(s => s.http3Enabled);
  const startCapture = useCaptureStore(s => s.startCapture);

  const handleAllow = async () => {
    const granted = await nativeBridge.prepareVpn();
    if (!granted) {
      return;
    }
    setHasSeenVpnDisclosure(true);
    await startCapture({caEnabled: userCaEnabled, ipv6Enabled, http3Enabled});
    navigation.goBack();
  };

  return (
    <SafeAreaView style={[styles.safe, {backgroundColor: palette.bg}]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={[styles.iconRing, {backgroundColor: palette.accentSoft, borderColor: palette.accent}]}>
          <AppIcon name="shield" color={palette.accentStrong} size={34} />
        </View>

        <Text style={[styles.title, {color: palette.textPrimary}]}>
          Before NetScope Creates a Local VPN
        </Text>
        <Text style={[styles.lead, {color: palette.textSecondary}]}>
          Android requires a local VpnService tunnel to inspect device traffic without root. Your traffic never leaves your phone to any third-party server.
        </Text>

        <InfoCard
          title="What IS captured locally"
          items={[
            'Per-app metadata: name, icon, UID, host, IP, port, protocol, TLS SNI, bytes, packet counts, and timing.',
            'Raw IPv4/IPv6 packets stored in encrypted segmented PCAPNG files.',
            'Full HTTP/1.1, HTTP/2, WebSocket, and DNS messages (raw + decoded) written straight to disk.',
            'Optional HTTPS decryption only for apps that trust a CA certificate you install yourself.',
          ]}
        />

        <InfoCard
          title="What is NOT captured or bypassed"
          tone="warning"
          items={[
            'Certificate pinning is never bypassed. Apps rejecting your CA are logged honestly as TLS rejected.',
            'Loopback (127.0.0.1) inside other apps, Bluetooth, NFC, and Wi-Fi Direct bypass VpnService.',
            'Zero analytics, zero cloud upload, zero telemetry. Everything stays encrypted on this device until you tap Delete all.',
          ]}
        />

        <Text style={[styles.note, {color: palette.textMuted}]}>
          Phase 1 notice: Tapping below starts the mock engine. In Phase 2, this screen will immediately invoke Android’s native VpnService.prepare() permission dialog.
        </Text>
      </ScrollView>

      <View style={[styles.footer, {borderTopColor: palette.border, backgroundColor: palette.bgElevated}]}>
        <Pressable
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          style={[styles.btn, {backgroundColor: palette.surfaceMuted}]}>
          <Text style={[styles.btnText, {color: palette.textPrimary}]}>Cancel</Text>
        </Pressable>
        <Pressable
          onPress={handleAllow}
          accessibilityRole="button"
          style={[styles.btn, styles.primaryBtn, {backgroundColor: palette.accent}]}>
          <Text style={[styles.btnText, {color: palette.accentText}]}>I Understand & Start</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

function InfoCard({
  title,
  items,
  tone = 'accent',
}: {
  title: string;
  items: string[];
  tone?: 'accent' | 'warning';
}) {
  const {palette} = useTheme();
  return (
    <View style={[styles.card, {backgroundColor: palette.surface, borderColor: palette.border}]}>
      <Text
        style={[
          styles.cardTitle,
          {color: tone === 'warning' ? palette.warning : palette.accentStrong},
        ]}>
        {title}
      </Text>
      {items.map((line, i) => (
        <View key={i} style={styles.bulletRow}>
          <Text style={[styles.bullet, {color: tone === 'warning' ? palette.warning : palette.accent}]}>
            •
          </Text>
          <Text style={[styles.bulletText, {color: palette.textSecondary}]}>{line}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: {flex: 1},
  scroll: {
    padding: SPACING.xl,
    gap: SPACING.md,
  },
  iconRing: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 4,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
  },
  lead: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  card: {
    borderWidth: 1,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    gap: 8,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  bulletRow: {
    flexDirection: 'row',
    gap: 8,
  },
  bullet: {
    fontSize: 14,
    fontWeight: '800',
  },
  bulletText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
  },
  note: {
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
    marginTop: 4,
  },
  footer: {
    flexDirection: 'row',
    gap: SPACING.sm,
    padding: SPACING.md,
    borderTopWidth: 1,
  },
  btn: {
    flex: 1,
    minHeight: TOUCH_TARGET,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
  },
  primaryBtn: {
    flex: 1.5,
  },
  btnText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
