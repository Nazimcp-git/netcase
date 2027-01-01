import {create} from 'zustand';
import type {ThemeMode} from '../theme/palette';

interface SettingsState {
  themeMode: ThemeMode;
  ipv6Enabled: boolean;
  http3Enabled: boolean;
  userCaEnabled: boolean;
  diskSafetyFloorMb: number;
  maskSecretsByDefault: boolean;
  slowThresholdMs: number;
  largeUploadThresholdMb: number;
  alertUnencryptedHttp: boolean;
  hasSeenVpnDisclosure: boolean;
  stressTest100k: boolean;
  setThemeMode: (mode: ThemeMode) => void;
  setIpv6Enabled: (v: boolean) => void;
  setHttp3Enabled: (v: boolean) => void;
  setUserCaEnabled: (v: boolean) => void;
  setDiskSafetyFloorMb: (mb: number) => void;
  setMaskSecretsByDefault: (v: boolean) => void;
  setSlowThresholdMs: (ms: number) => void;
  setLargeUploadThresholdMb: (mb: number) => void;
  setAlertUnencryptedHttp: (v: boolean) => void;
  setHasSeenVpnDisclosure: (v: boolean) => void;
  setStressTest100k: (v: boolean) => void;
}

export const useSettingsStore = create<SettingsState>(set => ({
  themeMode: 'dark',
  ipv6Enabled: true,
  http3Enabled: true,
  userCaEnabled: true,
  diskSafetyFloorMb: 200,
  maskSecretsByDefault: true,
  slowThresholdMs: 2000,
  largeUploadThresholdMb: 10,
  alertUnencryptedHttp: true,
  hasSeenVpnDisclosure: false,
  stressTest100k: false,
  setThemeMode: themeMode => set({themeMode}),
  setIpv6Enabled: ipv6Enabled => set({ipv6Enabled}),
  setHttp3Enabled: http3Enabled => set({http3Enabled}),
  setUserCaEnabled: userCaEnabled => set({userCaEnabled}),
  setDiskSafetyFloorMb: diskSafetyFloorMb => set({diskSafetyFloorMb}),
  setMaskSecretsByDefault: maskSecretsByDefault => set({maskSecretsByDefault}),
  setSlowThresholdMs: slowThresholdMs => set({slowThresholdMs}),
  setLargeUploadThresholdMb: largeUploadThresholdMb => set({largeUploadThresholdMb}),
  setAlertUnencryptedHttp: alertUnencryptedHttp => set({alertUnencryptedHttp}),
  setHasSeenVpnDisclosure: hasSeenVpnDisclosure => set({hasSeenVpnDisclosure}),
  setStressTest100k: stressTest100k => set({stressTest100k}),
}));
