// Small building blocks shared by every screen. They read colours from the active
// palette, so light and dark themes work everywhere without extra code.

import React from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, StyleProp, StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSettings } from '../state/settings';

export function Screen({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const { palette } = useSettings();
  const insets = useSafeAreaInsets();
  // Android draws edge to edge, so it no longer pushes the screen up when the keyboard opens. The padding does that here,
  // for every screen with a text box (Ask Verde, Account, Feedback...). It is 0 when the keyboard is closed.
  return (
    <KeyboardAvoidingView behavior="padding" style={[{ flex: 1, backgroundColor: palette.bg, paddingTop: insets.top }, style]}>
      {children}
    </KeyboardAvoidingView>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const { palette } = useSettings();
  return (
    <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }, style]}>
      {children}
    </View>
  );
}

export function H1({ children }: { children: React.ReactNode }) {
  const { palette } = useSettings();
  return (
    <Text accessibilityRole="header" style={[styles.h1, { color: palette.text }]}>
      {children}
    </Text>
  );
}

export function Body({
  children,
  muted,
  style,
}: {
  children: React.ReactNode;
  muted?: boolean;
  style?: StyleProp<TextStyle>;
}) {
  const { palette } = useSettings();
  return <Text style={[styles.body, { color: muted ? palette.textMuted : palette.text }, style]}>{children}</Text>;
}

export function Button({
  label,
  onPress,
  kind = 'primary',
  loading,
  disabled,
  accessibilityHint,
}: {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary';
  loading?: boolean;
  disabled?: boolean;
  accessibilityHint?: string;
}) {
  const { palette } = useSettings();
  const primary = kind === 'primary';
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: primary ? palette.accent : palette.surfaceAlt,
          borderColor: primary ? palette.accent : palette.border,
          opacity: inactive ? 0.55 : pressed ? 0.85 : 1,
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={primary ? palette.onAccent : palette.text} />
      ) : (
        <Text style={[styles.buttonText, { color: primary ? palette.onAccent : palette.text }]}>{label}</Text>
      )}
    </Pressable>
  );
}

export function Chip({
  label,
  onPress,
  selected,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  selected?: boolean;
  accessibilityLabel?: string;
}) {
  const { palette } = useSettings();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? palette.accentSoft : palette.surfaceAlt,
          borderColor: selected ? palette.accent : palette.border,
        },
      ]}
    >
      <Text style={{ color: selected ? palette.accent : palette.text, fontWeight: '600', fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

/** Small status dot + text, e.g. "Pi online". */
export function StatusPill({ state, label }: { state: 'online' | 'offline' | 'checking' | 'unset'; label: string }) {
  const { palette } = useSettings();
  const colour = state === 'online' ? palette.accent : state === 'checking' ? palette.warning : palette.danger;
  return (
    <View
      accessible
      accessibilityLabel={label}
      style={[styles.pill, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }]}
    >
      <View style={[styles.dot, { backgroundColor: colour }]} />
      <Text style={{ color: palette.text, fontSize: 13, fontWeight: '600' }}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 20, borderWidth: 1, padding: 16 },
  h1: { fontSize: 28, fontWeight: '800', letterSpacing: -0.3 },
  body: { fontSize: 16, lineHeight: 23 },
  button: {
    minHeight: 52,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  buttonText: { fontSize: 16, fontWeight: '700' },
  chip: {
    minHeight: 40,
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  dot: { width: 9, height: 9, borderRadius: 5 },
});