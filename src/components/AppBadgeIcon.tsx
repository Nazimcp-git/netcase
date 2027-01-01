import React, {memo, useEffect, useState} from 'react';
import {Image, StyleSheet, Text, View} from 'react-native';
import {RADIUS} from '../theme/palette';

interface Props {
  uri?: string | null;
  initials: string;
  color: string;
  size?: number;
}

function AppBadgeIconInner({uri, initials, color, size = 36}: Props) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [uri]);

  const radius = size >= 42 ? RADIUS.md + 2 : RADIUS.md;

  if (uri && !failed) {
    return (
      <Image
        source={{uri}}
        onError={() => setFailed(true)}
        resizeMode="cover"
        style={{width: size, height: size, borderRadius: radius}}
      />
    );
  }

  return (
    <View
      style={[
        styles.fallback,
        {width: size, height: size, borderRadius: radius, backgroundColor: color},
      ]}>
      <Text style={[styles.initials, {fontSize: size >= 42 ? 14 : 12}]}>{initials}</Text>
    </View>
  );
}

export const AppBadgeIcon = memo(AppBadgeIconInner);

const styles = StyleSheet.create({
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
});
