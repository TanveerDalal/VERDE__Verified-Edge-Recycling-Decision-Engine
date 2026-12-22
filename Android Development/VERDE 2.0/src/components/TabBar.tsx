// The bottom bar from the design: Home, Map, Bin days, Profile. Scan and Ask are opened from Home, and the Account,
// settings, history and help pages are opened from Profile, so while they are showing, Home or Profile stays lit.

import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSettings } from '../state/settings';
import { Icon, type IconName } from './Icon';

const TABS: { name: string; label: string; icon: IconName }[] = [
  { name: 'Home', label: 'Home', icon: 'home' },
  { name: 'Map', label: 'Map', icon: 'map' },
  { name: 'BinDays', label: 'Bin days', icon: 'cal' },
  { name: 'Profile', label: 'Profile', icon: 'user' },
];

const BELONGS_TO: Record<string, string> = {
  Scan: 'Home',
  Ask: 'Home',
  Account: 'Profile',
  Settings: 'Profile',
  History: 'Profile',
  Score: 'Profile',
  Help: 'Profile',
  Report: 'Profile',
  Feedback: 'Profile',
  Example: 'Profile',
  Info: 'Profile',
};

export function TabBar({ state, navigation }: BottomTabBarProps) {
  const { palette } = useSettings();
  const insets = useSafeAreaInsets();
  const current = state.routes[state.index]?.name ?? 'Home';
  const active = BELONGS_TO[current] ?? current;

  return (
    <View
      style={[
        styles.bar,
        { backgroundColor: palette.surface, borderTopColor: palette.border, paddingBottom: Math.max(insets.bottom, 8) },
      ]}
    >
      {TABS.map((t) => {
        const on = active === t.name;
        const colour = on ? palette.accent : palette.textMuted;
        return (
          <Pressable
            key={t.name}
            accessibilityRole="tab"
            accessibilityLabel={t.label}
            accessibilityState={{ selected: on }}
            onPress={() => navigation.navigate(t.name)}
            style={styles.tab}
          >
            <Icon name={t.icon} size={24} color={colour} strokeWidth={on ? 2.1 : 1.8} />
            <Text style={{ fontSize: 12, fontWeight: '700', color: colour }}>{t.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8 },
  tab: { flex: 1, alignItems: 'center', gap: 3, minHeight: 48, justifyContent: 'center' },
});
