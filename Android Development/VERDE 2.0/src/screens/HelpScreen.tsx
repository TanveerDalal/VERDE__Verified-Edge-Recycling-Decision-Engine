// Help and tips: Verde's checked UK recycling facts, one card per everyday item, with a search box and a
// "Hazardous" shortcut. Same facts Ask Verde uses.

import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { BrandHeader } from '../components/BrandHeader';
import { Body, Card, Chip, Screen } from '../components/ui';
import { ITEMS } from '../logic/knowledge';
import { BINS } from '../logic/waste';
import { useSettings } from '../state/settings';
import { binColour } from '../theme/colors';
import type { TabParams } from '../../App';

type Props = BottomTabScreenProps<TabParams, 'Help'>;

export function HelpScreen({ navigation }: Props) {
  const { palette } = useSettings();
  const [query, setQuery] = useState('');
  const [hazardous, setHazardous] = useState(false);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ITEMS.filter((i) => (!hazardous || i.bin === 'special') && (!q || i.name.toLowerCase().includes(q) || i.keys.some((k) => k.includes(q)))).sort(
      (a, b) => a.name.localeCompare(b.name),
    );
  }, [query, hazardous]);

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <BrandHeader
          title="Help and tips"
          subtitle="How to sort everyday items"
          onBack={() => navigation.navigate('Profile')}
          backLabel="Back to Profile"
        />
        <TextInput
          accessibilityLabel="Search items"
          value={query}
          onChangeText={setQuery}
          placeholder="Search, e.g. battery or pizza box"
          placeholderTextColor={palette.textMuted}
          autoCorrect={false}
          style={[styles.input, { backgroundColor: palette.surfaceAlt, color: palette.text, borderColor: palette.border }]}
        />
        <View style={styles.chips}>
          <Chip label="All items" selected={!hazardous} onPress={() => setHazardous(false)} />
          <Chip label="Hazardous" selected={hazardous} onPress={() => setHazardous(true)} />
        </View>
        {shown.length === 0 ? (
          <Card>
            <Body>Nothing matches that. Try another word, or ask Verde from Home.</Body>
          </Card>
        ) : (
          shown.map((i) => (
            <Card key={i.id}>
              <Text style={[styles.name, { color: palette.text }]}>{i.name}</Text>
              <View style={styles.binLine}>
                <View style={[styles.dot, { backgroundColor: binColour(i.bin, palette) }]} />
                <Text style={{ color: palette.text, fontSize: 13, fontWeight: '600' }}>{BINS[i.bin].shortLabel}</Text>
              </View>
              <Body muted style={{ marginTop: 8 }}>
                {i.answer}
              </Body>
            </Card>
          ))
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 20, gap: 12, paddingBottom: 40 },
  input: { minHeight: 48, borderRadius: 14, borderWidth: 1, paddingHorizontal: 14, fontSize: 16 },
  chips: { flexDirection: 'row', gap: 8 },
  name: { fontSize: 16, fontWeight: '800' },
  binLine: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
