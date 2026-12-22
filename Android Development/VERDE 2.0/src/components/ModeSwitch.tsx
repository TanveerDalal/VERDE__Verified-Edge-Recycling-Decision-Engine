// The Phone mode / Pi mode button. Press and hold (about half a second) to switch; a bar fills while you hold.
// A short tap only shows a hint. TalkBack users get a "Switch mode" action, because holding is hard without sight.

import React, { useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSettings, type ScanMode } from '../state/settings';

const HOLD_MS = 650;

const OPTIONS: { mode: ScanMode; icon: string; title: string; sub: string }[] = [
  { mode: 'phone', icon: '📱', title: 'Phone mode', sub: 'Phone camera and phone model' },
  { mode: 'pi', icon: '🦙', title: 'Pi mode', sub: 'Pi camera and Pi model' },
];

export function ModeSwitch({ mode, onSwitch, disabled }: { mode: ScanMode; onSwitch: () => void; disabled?: boolean }) {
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

  const spoken = mode === 'phone' ? 'Phone mode' : 'Pi mode';
  const other = mode === 'phone' ? 'Pi mode' : 'Phone mode';

  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Mode: ${spoken}. Press and hold to switch to ${other}.`}
        accessibilityActions={[{ name: 'activate', label: `Switch to ${other}` }]}
        onAccessibilityAction={onSwitch}
        disabled={disabled}
        delayLongPress={HOLD_MS}
        onPressIn={pressIn}
        onPressOut={pressOut}
        onLongPress={longPress}
        style={[styles.box, { backgroundColor: palette.surface, borderColor: palette.border, opacity: disabled ? 0.6 : 1 }]}
      >
        <View style={styles.row}>
          {OPTIONS.map((o) => {
            const on = o.mode === mode;
            return (
              <View
                key={o.mode}
                style={[
                  styles.option,
                  { backgroundColor: on ? palette.accentSoft : 'transparent', borderColor: on ? palette.accent : 'transparent' },
                ]}
              >
                <Text style={[styles.title, { color: on ? palette.text : palette.textMuted }]}>
                  {o.icon} {o.title}
                </Text>
                <Text style={[styles.sub, { color: palette.textMuted }]}>{o.sub}</Text>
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
      <Text accessibilityLiveRegion="polite" style={[styles.hint, { color: hint ? palette.warning : palette.textMuted }]}>
        {hint ? 'Hold the button a little longer to switch.' : '✋ Hold the button to switch mode'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: 18, borderWidth: 1, padding: 6, overflow: 'hidden' },
  row: { flexDirection: 'row', gap: 6 },
  option: { flex: 1, borderRadius: 13, borderWidth: 1, paddingVertical: 10, paddingHorizontal: 8, alignItems: 'center' },
  title: { fontSize: 15, fontWeight: '700' },
  sub: { fontSize: 11, marginTop: 3, textAlign: 'center' },
  bar: { position: 'absolute', left: 0, bottom: 0, height: 3 },
  hint: { textAlign: 'center', fontSize: 12, marginTop: 6 },
});
