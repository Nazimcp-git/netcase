import React, {useState} from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {useTheme} from '../theme/ThemeContext';
import {MONO_FONT} from '../theme/palette';
import {AppIcon} from './AppIcon';

interface Props {
  rawValue: string;
  maskedValue: string;
  isSensitive: boolean;
  maskByDefault: boolean;
}

export function SecretValue({rawValue, maskedValue, isSensitive, maskByDefault}: Props) {
  const {palette} = useTheme();
  const [revealed, setRevealed] = useState(false);

  const shouldMask = isSensitive && maskByDefault && !revealed;

  if (!isSensitive) {
    return (
      <Text selectable style={[styles.value, {color: palette.textPrimary}]}>
        {rawValue}
      </Text>
    );
  }

  return (
    <View style={styles.row}>
      <Text
        selectable={!shouldMask}
        style={[
          styles.value,
          styles.flex,
          {color: shouldMask ? palette.warning : palette.textPrimary},
        ]}>
        {shouldMask ? maskedValue : rawValue}
      </Text>
      <Pressable
        onPress={() => setRevealed(r => !r)}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel={shouldMask ? 'Reveal sensitive value' : 'Mask sensitive value'}
        style={[styles.eyeBtn, {backgroundColor: palette.surfaceMuted}]}>
        <AppIcon
          name={shouldMask ? 'eye' : 'eyeOff'}
          color={shouldMask ? palette.warning : palette.accent}
          size={15}
        />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  value: {
    fontSize: 12,
    fontFamily: MONO_FONT,
    lineHeight: 17,
  },
  eyeBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
