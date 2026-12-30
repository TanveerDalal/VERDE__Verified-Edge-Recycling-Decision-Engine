// The Map's Filter panel: opens from the Filter button in the map's top right corner. Pick one kind of point, and switch
// "Open to everyone only" on or off. Done closes it, Reset goes back to showing everything.

import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '../components/ui';
import { FILTER_TEXT, FILTERS, filterCounts, isFiltered } from '../logic/mapFilters';
import type { Chip, MapBin } from '../logic/mapData';
import { useSettings } from '../state/settings';

export function MapFilterPanel({
  visible,
  bins,
  chip,
  publicOnly,
  onChip,
  onPublicOnly,
  onReset,
  onClose,
}: {
  visible: boolean;
  bins: MapBin[];
  chip: Chip;
  publicOnly: boolean;
  onChip: (c: Chip) => void;
  onPublicOnly: (on: boolean) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const { palette } = useSettings();
  const insets = useSafeAreaInsets();
  const counts = filterCounts(bins, publicOnly);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable accessibilityLabel="Close the filter" style={styles.backdrop} onPress={onClose}>
        {/* A tap inside the panel must not close it. */}
        <Pressable
          accessible={false}
          onPress={() => {}}
          style={[styles.panel, { top: insets.top + 96, backgroundColor: palette.surface, borderColor: palette.border }]}
        >
          <ScrollView bounces={false} contentContainerStyle={{ padding: 16, gap: 6 }}>
            <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
              {FILTER_TEXT.title}
            </Text>
            {FILTERS.map((f) => {
              const on = chip === f.id;
              return (
                <Pressable
                  key={f.id}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${f.label}, ${counts[f.id]} points`}
                  onPress={() => onChip(f.id)}
                  style={[styles.option, { backgroundColor: on ? palette.accentSoft : 'transparent', borderColor: on ? palette.accent : 'transparent' }]}
                >
                  <View style={[styles.radio, { borderColor: on ? palette.accent : palette.textMuted }]}>
                    {on ? <View style={[styles.radioDot, { backgroundColor: palette.accent }]} /> : null}
                  </View>
                  <Text style={{ color: palette.text, fontSize: 15, fontWeight: on ? '800' : '600', flex: 1 }}>{f.label}</Text>
                  <Text style={{ color: palette.textMuted, fontSize: 13 }}>{counts[f.id]}</Text>
                </Pressable>
              );
            })}

            <View style={[styles.switchRow, { borderTopColor: palette.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: palette.text, fontSize: 15, fontWeight: '700' }}>{FILTER_TEXT.publicOnly}</Text>
                <Text style={{ color: palette.textMuted, fontSize: 12 }}>{FILTER_TEXT.publicOnlyHint}</Text>
              </View>
              <Switch
                accessibilityLabel={FILTER_TEXT.publicOnly}
                value={publicOnly}
                onValueChange={onPublicOnly}
                trackColor={{ true: palette.accent, false: palette.border }}
              />
            </View>

            <View style={{ height: 6 }} />
            <Button label={FILTER_TEXT.done} onPress={onClose} />
            {isFiltered(chip, publicOnly) ? (
              <Pressable accessibilityRole="button" onPress={onReset} style={styles.reset}>
                <Text style={{ color: palette.accent, fontSize: 14, fontWeight: '700' }}>{FILTER_TEXT.reset}</Text>
              </Pressable>
            ) : null}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.25)' },
  panel: { position: 'absolute', right: 12, width: 300, maxHeight: '72%', borderRadius: 20, borderWidth: 1, overflow: 'hidden' },
  title: { fontSize: 13, fontWeight: '800', letterSpacing: 0.4, textTransform: 'uppercase', marginBottom: 4 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 10 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  reset: { alignItems: 'center', paddingVertical: 10 },
});
