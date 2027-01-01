import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {useTheme} from '../theme/ThemeContext';
import {MONO_FONT, RADIUS} from '../theme/palette';

interface Props {
  label: string;
  tone?: 'neutral' | 'accent' | 'warning' | 'error';
  mono?: boolean;
}

export function StatusBadge({label, tone = 'neutral', mono = false}: Props) {
  const {palette} = useTheme();
  const bg =
    tone === 'accent'
      ? palette.accentSoft
      : tone === 'warning'
        ? palette.warningSoft
        : tone === 'error'
          ? palette.errorSoft
          : palette.surfaceMuted;
  const fg =
    tone === 'accent'
      ? palette.accentStrong
      : tone === 'warning'
        ? palette.warning
        : tone === 'error'
          ? palette.error
          : palette.textSecondary;

  return (
    <View style={[styles.badge, {backgroundColor: bg}]}>
      <Text
        numberOfLines={1}
        style={[styles.text, {color: fg, fontFamily: mono ? MONO_FONT : undefined}]}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: RADIUS.sm,
    alignSelf: 'flex-start',
  },
  text: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});
