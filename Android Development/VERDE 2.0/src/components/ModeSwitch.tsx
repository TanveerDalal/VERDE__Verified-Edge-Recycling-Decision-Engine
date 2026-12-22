// A two-choice button you switch by pressing and holding (about half a second). A bar fills while you hold.
// A short tap only shows a hint. TalkBack users get a "Switch" action, because holding is hard without sight.
// Scan uses two of them: "Photo from" (camera) and "Checked by" (model), so all four pairs are possible.

import React, { useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSettings, type Source } from '../state/settings';
import { Icon, type IconName } from './Icon';

const HOLD_MS = 650;

export interface Choice {
  value: Source;
  icon: IconName;
  title: string;
}

export function ModeSwitch({
  label,
  value,
  choices,
  onSwitch,
  disabled,
}: {
  label: string;
  value: Source;
  choices: [Choice, Choice];
  onSwitch: () => void;
  disabled?: boolean;
}) {
  const { palette } = useSettings();
  const fill = useRef(new Animated.Value(0)).current;
  const [hint, setHint] = useState(false);
  const held = useRef(false);

  function pressIn() {
    held.current = false;
    setHint(false);
    fill.setValue(0);
    Animated.timing(fill, { toValue: 1, duration: HOLD_MS, easing: Easing.linear, useNativeDriver: false }).start();
  }

  function pressOut() {
    fill.stopAnimation();
    fill.setValue(0);
    if (!held.current) setHint(true); // let go too early
  }

  function longPress() {
    held.current = true;
    setHint(false);
    onSwitch();
  }

  const now = choices.find((c) => c.value === value) ?? choices[0];
  const other = choices.find((c) => c.value !== value) ?? choices[1];

  return (
    <View>
      <View style={styles.labelRow}>
        <Text style={{ color: palette.textMuted, fontSize: 12, fontWeight: '700' }}>{label}</Text>
        <View style={styles.holdTag}>
          <Icon name="hand" size={14} color={hint ? palette.warning : palette.textMuted} />
          <Text accessibilityLiveRegion="polite" style={{ color: hint ? palette.warning : palette.textMuted, fontSize: 12 }}>
            {hint ? 'hold a little longer' : 'hold to switch'}
          </Text>
        </View>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${now.title}. Press and hold to switch to ${other.title}.`}
        accessibilityActions={[{ name: 'activate', label: `Switch to ${other.title}` }]}
        onAccessibilityAction={onSwitch}
        disabled={disabled}
        delayLongPress={HOLD_MS}
        onPressIn={pressIn}
        onPressOut={pressOut}
        onLongPress={longPress}
        style={[styles.box, { backgroundColor: palette.surface, borderColor: palette.border, opacity: disabled ? 0.6 : 1 }]}
      >
        <View style={styles.row}>
          {choices.map((c) => {
            const on = c.value === value;
            return (
              <View
                key={c.value}
                style={[
                  styles.option,
                  { backgroundColor: on ? palette.accentSoft : 'transparent', borderColor: on ? palette.accent : 'transparent' },
                ]}
              >
                <Icon name={c.icon} size={22} color={on ? palette.accent : palette.textMuted} />
                <Text style={[styles.title, { color: on ? palette.text : palette.textMuted, fontWeight: on ? '700' : '500' }]}>
                  {c.title}
                </Text>
              </View>
            );
          })}
        </View>
        <Animated.View
          style={[
            styles.bar,
            { backgroundColor: palette.accent, width: fill.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) },
          ]}
        />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, paddingHorizontal: 2 },
  holdTag: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  box: { borderRadius: 16, borderWidth: 1, padding: 5, overflow: 'hidden' },
  row: { flexDirection: 'row', gap: 5 },
  option: { flex: 1, borderRadius: 12, borderWidth: 1, paddingVertical: 9, paddingHorizontal: 6, alignItems: 'center', gap: 3 },
  title: { fontSize: 14 },
  bar: { position: 'absolute', left: 0, bottom: 0, height: 3 },
});
