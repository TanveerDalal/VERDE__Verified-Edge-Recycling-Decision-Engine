// The top of a page: a title (and a back arrow when the page was opened from another one).
// Only Home shows the VERDE icon (logo), so the brand sits on the first page and the rest stay plain.

import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSettings } from '../state/settings';
import { Icon } from './Icon';

export function BrandLogo({ size = 40 }: { size?: number }) {
  return (
    <Image
      accessibilityLabel="VERDE"
      source={require('../../assets/verde-logo.png')}
      style={{ width: size, height: size, borderRadius: size * 0.28 }}
    />
  );
}

export function BrandHeader({
  title,
  subtitle,
  eyebrow,
  onBack,
  backLabel = 'Back',
  logo,
  right,
}: {
  title: string;
  subtitle?: string;
  /** Small green line above the title, e.g. "VERDE". */
  eyebrow?: string;
  onBack?: () => void;
  backLabel?: string;
  /** Show the VERDE icon top left. Home only. */
  logo?: boolean;
  right?: React.ReactNode;
}) {
  const { palette } = useSettings();
  return (
    <View style={styles.row}>
      <View style={styles.left}>
        {onBack && (
          <Pressable accessibilityRole="button" accessibilityLabel={backLabel} onPress={onBack} hitSlop={10} style={styles.back}>
            <Icon name="back" size={26} color={palette.text} strokeWidth={2} />
          </Pressable>
        )}
        {logo ? <BrandLogo size={42} /> : null}
        <View style={{ flexShrink: 1 }}>
          {eyebrow ? <Text style={[styles.eyebrow, { color: palette.accent }]}>{eyebrow}</Text> : null}
          <Text accessibilityRole="header" numberOfLines={1} style={[styles.title, { color: palette.text }]}>
            {title}
          </Text>
          {subtitle ? <Text style={{ color: palette.textMuted, fontSize: 13, marginTop: 1 }}>{subtitle}</Text> : null}
        </View>
      </View>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  left: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 },
  back: { minWidth: 32, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { fontSize: 11, fontWeight: '800', letterSpacing: 2 },
  title: { fontSize: 26, fontWeight: '800', letterSpacing: -0.3 },
});
