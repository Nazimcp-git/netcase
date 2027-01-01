import React, {useState} from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useTheme} from '../theme/ThemeContext';
import {useLockStore} from '../store/useLockStore';
import {RADIUS, SPACING} from '../theme/palette';
import {AppIcon} from '../components/AppIcon';

export function LockScreen() {
  const {palette} = useTheme();
  const biometricEnabled = useLockStore(s => s.biometricEnabled);
  const failedAttempts = useLockStore(s => s.failedAttempts);
  const unlockWithPin = useLockStore(s => s.unlockWithPin);
  const unlockWithBiometric = useLockStore(s => s.unlockWithBiometric);

  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);

  const pushDigit = (digit: string) => {
    setError(null);
    if (pin.length >= 4) return;
    const next = pin + digit;
    setPin(next);
    if (next.length === 4) {
      const ok = unlockWithPin(next);
      if (!ok) {
        setError(`Incorrect PIN (${failedAttempts + 1} failed attempt${failedAttempts === 0 ? '' : 's'}). Default mock PIN is 1234.`);
        setPin('');
      }
    }
  };

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'bio', '0', 'del'];

  return (
    <SafeAreaView style={[styles.safe, {backgroundColor: palette.bg}]}>
      <View style={styles.content}>
        <View style={[styles.logoRing, {backgroundColor: palette.accentSoft, borderColor: palette.accent}]}>
          <AppIcon name="lock" color={palette.accentStrong} size={32} />
        </View>
        <Text style={[styles.title, {color: palette.textPrimary}]}>NetScope Locked</Text>
        <Text style={[styles.subtitle, {color: palette.textSecondary}]}>
          Captures are encrypted on this device. Authenticate to inspect traffic.
        </Text>

        <View style={styles.dotsRow} accessibilityLabel={`PIN digits entered: ${pin.length} of 4`}>
          {[0, 1, 2, 3].map(i => (
            <View
              key={i}
              style={[
                styles.dot,
                {
                  backgroundColor: i < pin.length ? palette.accent : 'transparent',
                  borderColor: error ? palette.error : i < pin.length ? palette.accent : palette.borderStrong,
                },
              ]}
            />
          ))}
        </View>

        {error ? <Text style={[styles.error, {color: palette.error}]}>{error}</Text> : <View style={styles.errorSpacer} />}

        <View style={styles.keypad}>
          {keys.map(k => {
            if (k === 'bio') {
              return (
                <Pressable
                  key={k}
                  disabled={!biometricEnabled}
                  onPress={unlockWithBiometric}
                  accessibilityRole="button"
                  accessibilityLabel="Unlock with fingerprint"
                  style={[styles.key, {opacity: biometricEnabled ? 1 : 0.3}]}>
                  <AppIcon name="fingerprint" color={palette.accentStrong} size={28} />
                </Pressable>
              );
            }
            if (k === 'del') {
              return (
                <Pressable
                  key={k}
                  onPress={() => setPin(p => p.slice(0, -1))}
                  accessibilityRole="button"
                  accessibilityLabel="Delete digit"
                  style={styles.key}>
                  <AppIcon name="back" color={palette.textSecondary} size={24} />
                </Pressable>
              );
            }
            return (
              <Pressable
                key={k}
                onPress={() => pushDigit(k)}
                accessibilityRole="button"
                accessibilityLabel={`Digit ${k}`}
                style={({pressed}) => [
                  styles.key,
                  styles.numKey,
                  {
                    backgroundColor: pressed ? palette.surfacePressed : palette.surface,
                    borderColor: palette.border,
                  },
                ]}>
                <Text style={[styles.numText, {color: palette.textPrimary}]}>{k}</Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={[styles.note, {color: palette.textMuted}]}>
          Phase 1 mock gate · Phase 5 binds this to Android Keystore BiometricPrompt
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {flex: 1},
  content: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.xxl,
    gap: SPACING.md,
  },
  logoRing: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 16,
    marginTop: SPACING.sm,
  },
  dot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
  },
  error: {
    fontSize: 12,
    textAlign: 'center',
    minHeight: 34,
  },
  errorSpacer: {
    minHeight: 34,
  },
  keypad: {
    width: 268,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 14,
  },
  key: {
    width: 76,
    height: 64,
    borderRadius: RADIUS.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numKey: {
    borderWidth: 1,
  },
  numText: {
    fontSize: 24,
    fontWeight: '700',
  },
  note: {
    fontSize: 11,
    textAlign: 'center',
    marginTop: SPACING.md,
  },
});
