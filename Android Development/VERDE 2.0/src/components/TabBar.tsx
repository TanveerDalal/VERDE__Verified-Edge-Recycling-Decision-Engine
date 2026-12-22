// The bottom bar from the design: Home, Map, Bin days, Me. Scan and Ask are opened from Home, so while they are
// showing, the Home tab stays lit.

import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSettings } from '../state/settings';

const TABS = [
  { name: 'Home', label: 'Home', icon: '🏠' },
  { name: 'Map', label: 'Map', icon: '🗺️' },
  { name: 'BinDays', label: 'Bin days', icon: '🗓️' },
  { name: 'Me', label: 'Me', icon: '👤' },
];

const BELONGS_TO: Record<string, string> = { Scan: 'Home', Ask: 'Home' };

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
        return (
          <Pressable
            key={t.name}
            accessibilityRole="tab"
            accessibilityLabel={t.label}
            accessibilityState={{ selected: on }}
            onPress={() => navigation.navigate(t.name)}
            style={styles.tab}
          >
            <Text style={{ fontSize: 20, opacity: on ? 1 : 0.7 }}>{t.icon}</Text>
            <Text style={{ fontSize: 12, fontWeight: '700', color: on ? palette.accent : palette.textMuted }}>
              {t.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8 },
  tab: { flex: 1, alignItems: 'center', gap: 2, minHeight: 48, justifyContent: 'center' },
});
