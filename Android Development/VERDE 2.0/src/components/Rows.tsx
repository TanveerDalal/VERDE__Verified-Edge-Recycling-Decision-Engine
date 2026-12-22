// The list pieces of the Profile and Account pages: a round-cornered row with an icon, grouped lists with
// small headings, and the square tiles at the top of Profile.

import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSettings } from '../state/settings';
import { Icon, type IconName } from './Icon';

/** A card-style row: icon, title, one line of detail, arrow. */
export function NavRow({
  icon,
  title,
  subtitle,
  onPress,
}: {
  icon: IconName;
  title: string;
  subtitle?: string;
  onPress: () => void;
}) {
  const { palette } = useSettings();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}. ${subtitle}` : title}
      onPress={onPress}
      style={({ pressed }) => [
        styles.navRow,
        { backgroundColor: palette.surface, borderColor: palette.border, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <Icon name={icon} size={24} color={palette.accent} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.navTitle, { color: palette.text }]}>{title}</Text>
        {subtitle ? <Text style={{ color: palette.textMuted, fontSize: 13, marginTop: 1 }}>{subtitle}</Text> : null}
      </View>
      <Icon name="next" size={20} color={palette.textMuted} />
    </Pressable>
  );
}

/** A square tile with an icon and a label. `example` adds a small EXAMPLE tag (no real data behind it yet). */
export function Tile({
  icon,
  label,
  example,
  onPress,
}: {
  icon: IconName;
  label: string;
  example?: boolean;
  onPress: () => void;
}) {
  const { palette } = useSettings();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={example ? `${label}, example` : label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        { backgroundColor: palette.surface, borderColor: palette.border, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <Icon name={icon} size={26} color={palette.accent} />
      <Text style={{ color: palette.text, fontSize: 13, fontWeight: '600', textAlign: 'center' }}>{label}</Text>
      {example ? (
        <View style={[styles.exampleTag, { borderColor: palette.border }]}>
          <Text style={{ color: palette.textMuted, fontSize: 9, fontWeight: '700', letterSpacing: 0.5 }}>EXAMPLE</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export function SectionTitle({ children }: { children: string }) {
  const { palette } = useSettings();
  return (
    <Text accessibilityRole="header" style={[styles.section, { color: palette.text }]}>
      {children}
    </Text>
  );
}

/** One rounded box that holds several lines (Account page). */
export function Group({ children }: { children: React.ReactNode }) {
  const { palette } = useSettings();
  const items = React.Children.toArray(children);
  return (
    <View style={[styles.group, { backgroundColor: palette.surface, borderColor: palette.border }]}>
      {items.map((child, i) => (
        <View key={i} style={i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.border } : undefined}>
          {child}
        </View>
      ))}
    </View>
  );
}

/** A line in a Group: title, detail underneath, arrow when it opens something. */
export function GroupItem({ title, subtitle, onPress }: { title: string; subtitle?: string; onPress?: () => void }) {
  const { palette } = useSettings();
  const body = (
    <View style={styles.groupItem}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.itemTitle, { color: palette.text }]}>{title}</Text>
        {subtitle ? <Text style={{ color: palette.textMuted, fontSize: 13, marginTop: 1 }}>{subtitle}</Text> : null}
      </View>
      {onPress ? <Icon name="next" size={20} color={palette.textMuted} /> : null}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}. ${subtitle}` : title}
      onPress={onPress}
      style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
    >
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  navRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 12, minHeight: 60 },
  navTitle: { fontSize: 16, fontWeight: '700' },
  tile: { flex: 1, borderRadius: 18, borderWidth: 1, paddingVertical: 14, paddingHorizontal: 4, alignItems: 'center', gap: 8, minHeight: 96 },
  exampleTag: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 6, paddingVertical: 1 },
  section: { fontSize: 17, fontWeight: '800', marginTop: 8, marginLeft: 2 },
  group: { borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  groupItem: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12, minHeight: 52 },
  itemTitle: { fontSize: 15, fontWeight: '700' },
});
