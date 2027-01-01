import React, {useMemo, useState} from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {useTheme} from '../theme/ThemeContext';
import {maskJsonValue} from '../services/secretMasker';
import {MONO_FONT, RADIUS, SPACING} from '../theme/palette';
import {AppIcon} from './AppIcon';

interface Props {
  jsonText: string;
  maskByDefault: boolean;
}

export function JsonTreeViewer({jsonText, maskByDefault}: Props) {
  const {palette} = useTheme();
  const parsed = useMemo<{ok: true; data: unknown} | {ok: false; error: string}>(() => {
    try {
      return {ok: true, data: JSON.parse(jsonText)};
    } catch (e) {
      return {ok: false, error: e instanceof Error ? e.message : 'Invalid JSON'};
    }
  }, [jsonText]);

  if (!parsed.ok) {
    return (
      <View style={[styles.box, {backgroundColor: palette.monoBg, borderColor: palette.border}]}>
        <Text style={[styles.errorText, {color: palette.warning}]}>
          Not valid JSON ({parsed.error}). Showing raw text:
        </Text>
        <Text selectable style={[styles.rawText, {color: palette.textPrimary}]}>
          {jsonText}
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.box, {backgroundColor: palette.monoBg, borderColor: palette.border}]}>
      <JsonNode name="root" value={parsed.data} depth={0} maskByDefault={maskByDefault} />
    </View>
  );
}

function JsonNode({
  name,
  value,
  depth,
  maskByDefault,
}: {
  name: string;
  value: unknown;
  depth: number;
  maskByDefault: boolean;
}) {
  const {palette} = useTheme();
  const [expanded, setExpanded] = useState(depth < 2);
  const [revealed, setRevealed] = useState(false);
  const indent = depth * 12;

  if (value !== null && typeof value === 'object') {
    const isArr = Array.isArray(value);
    const entries = isArr
      ? value.map((v, i) => [String(i), v] as const)
      : Object.entries(value as Record<string, unknown>);
    const badge = isArr ? `[${entries.length}]` : `{${entries.length}}`;

    return (
      <View>
        <Pressable
          onPress={() => setExpanded(e => !e)}
          accessibilityRole="button"
          style={[styles.line, {paddingLeft: indent}]}>
          <AppIcon
            name={expanded ? 'chevronDown' : 'chevronRight'}
            color={palette.textMuted}
            size={14}
          />
          <Text style={[styles.key, {color: palette.accentStrong}]}>{name}</Text>
          <Text style={[styles.meta, {color: palette.textMuted}]}>{badge}</Text>
        </Pressable>
        {expanded
          ? entries.map(([k, v]) => (
              <JsonNode
                key={`${name}.${k}`}
                name={k}
                value={v}
                depth={depth + 1}
                maskByDefault={maskByDefault}
              />
            ))
          : null}
      </View>
    );
  }

  const masked = maskJsonValue(name, value);
  const hide = masked.isSensitive && maskByDefault && !revealed;
  const valColor = hide
    ? palette.warning
    : typeof value === 'string'
      ? palette.textPrimary
      : typeof value === 'number' || typeof value === 'boolean'
        ? palette.chartTx
        : palette.textMuted;

  return (
    <View style={[styles.leafLine, {paddingLeft: indent + 18}]}>
      <Text style={[styles.key, {color: palette.textSecondary}]}>{name}: </Text>
      <Text selectable={!hide} style={[styles.val, {color: valColor}]}>
        {hide
          ? `"${masked.display}"`
          : typeof value === 'string'
            ? `"${value}"`
            : String(value)}
      </Text>
      {masked.isSensitive && maskByDefault ? (
        <Pressable
          onPress={() => setRevealed(r => !r)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={hide ? `Reveal ${name}` : `Mask ${name}`}
          style={styles.revealBtn}>
          <AppIcon name={hide ? 'eye' : 'eyeOff'} color={hide ? palette.warning : palette.accent} size={13} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    gap: 3,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 3,
  },
  leafLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    flexWrap: 'wrap',
    paddingVertical: 2.5,
  },
  key: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '700',
  },
  meta: {
    fontFamily: MONO_FONT,
    fontSize: 11,
  },
  val: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    flexShrink: 1,
  },
  revealBtn: {
    marginLeft: 6,
    padding: 2,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
  },
  rawText: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    lineHeight: 17,
  },
});
