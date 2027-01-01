import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {useTheme} from '../theme/ThemeContext';
import {RADIUS, SPACING, TOUCH_TARGET} from '../theme/palette';
import {AppIcon, type IconName} from './AppIcon';

interface Props {
  icon: IconName;
  title: string;
  description: string;
  tone?: 'neutral' | 'error';
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({
  icon,
  title,
  description,
  tone = 'neutral',
  actionLabel,
  onAction,
}: Props) {
  const {palette} = useTheme();
  const iconColor = tone === 'error' ? palette.error : palette.accent;
  const ringBg = tone === 'error' ? palette.errorSoft : palette.accentSoft;

  return (
    <View style={styles.wrap}>
      <View style={[styles.iconWrap, {backgroundColor: ringBg}]}>
        <AppIcon name={icon} color={iconColor} size={28} />
      </View>
      <Text style={[styles.title, {color: palette.textPrimary}]}>{title}</Text>
      <Text style={[styles.desc, {color: palette.textSecondary}]}>{description}</Text>
      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          accessibilityRole="button"
          style={[styles.btn, {backgroundColor: palette.accent}]}>
          <Text style={[styles.btnText, {color: palette.accentText}]}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.xxl,
    paddingVertical: 48,
    gap: SPACING.sm,
  },
  iconWrap: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.xs,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  desc: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  btn: {
    marginTop: SPACING.sm,
    minHeight: TOUCH_TARGET,
    paddingHorizontal: SPACING.xl,
    borderRadius: RADIUS.pill,
    justifyContent: 'center',
    alignItems: 'center',
  },
  btnText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
