// "Wrong answer? Tell us": pick a scan, say what it should have been (or "Not sure"), add a note.
// A report is only a hint: people can be wrong too. It is saved on this phone for now. When the VERDE upload exists,
// Claude will re-check each report and a person looks at the ones it isn't sure about (Jira SCRUM-24).

import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { useIsFocused } from '@react-navigation/native';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { BrandHeader } from '../components/BrandHeader';
import { Body, Button, Card, Chip, Screen } from '../components/ui';
import { formatWhen, type WrongReport } from '../logic/history';
import { BINS, CLASSES } from '../logic/waste';
import { useHistory } from '../state/history';
import { useSettings } from '../state/settings';
import { binColour } from '../theme/colors';
import type { TabParams } from '../../App';

type Props = BottomTabScreenProps<TabParams, 'Report'>;

export function ReportScreen({ navigation }: Props) {
  const { palette } = useSettings();
  const { scans, addWrongReport } = useHistory();
  const isFocused = useIsFocused();
  const [scanId, setScanId] = useState<string | null>(null);
  const [suggested, setSuggested] = useState<WrongReport['suggested'] | null>(null);
  const [note, setNote] = useState('');
  const [saved, setSaved] = useState(false);

  // Coming back to this page later starts a fresh report.
  useEffect(() => {
    if (!isFocused) {
      setScanId(null);
      setSuggested(null);
      setNote('');
      setSaved(false);
    }
  }, [isFocused]);

  const now = Date.now();
  const recent = scans.slice(0, 10);
  const chosen = scans.find((s) => s.id === scanId) ?? null;

  function save() {
    if (!chosen || !suggested) return;
    addWrongReport(chosen.id, suggested, note);
    setSaved(true);
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <BrandHeader
          title="Wrong answer?"
          subtitle="Tell us which scan was wrong"
          onBack={() => navigation.navigate('Profile')}
          backLabel="Back to Profile"
        />

        {saved ? (
          <Card style={{ borderColor: palette.accent }}>
            <Text accessibilityLiveRegion="polite" style={[styles.title, { color: palette.text }]}>
              Saved. Thank you.
            </Text>
            <Body muted>
              Your report is kept on this phone for now. It will be checked once VERDE's upload is switched on. Reports are
              hints, so they are always checked before anything changes.
            </Body>
            <View style={{ marginTop: 12 }}>
              <Button label="Back to Profile" onPress={() => navigation.navigate('Profile')} />
            </View>
          </Card>
        ) : scans.length === 0 ? (
          <Card>
            <Body>You haven't scanned anything yet. Scan an item first, then come back if the answer was wrong.</Body>
            <View style={{ marginTop: 12 }}>
              <Button label="Scan an item" onPress={() => navigation.navigate('Scan')} />
            </View>
          </Card>
        ) : (
          <>
            <Text style={[styles.title, { color: palette.text }]}>1. Which scan?</Text>
            {recent.map((s) => {
              const on = s.id === scanId;
              return (
                <Pressable
                  key={s.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${s.label}, ${BINS[s.bin].shortLabel}, ${formatWhen(s.at, now)}`}
                  onPress={() => setScanId(s.id)}
                  style={[styles.pick, { backgroundColor: on ? palette.accentSoft : palette.surface, borderColor: on ? palette.accent : palette.border }]}
                >
                  <View style={[styles.dot, { backgroundColor: binColour(s.bin, palette) }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: palette.text, fontSize: 15, fontWeight: '700' }}>{s.label}</Text>
                    <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                      {BINS[s.bin].shortLabel} · {formatWhen(s.at, now)}
                    </Text>
                  </View>
                </Pressable>
              );
            })}

            {chosen && (
              <>
                <Text style={[styles.title, { color: palette.text, marginTop: 6 }]}>2. What should it have been?</Text>
                <View style={styles.chips}>
                  {Object.values(CLASSES).map((c) => (
                    <Chip key={c.id} label={c.label} selected={suggested === c.id} onPress={() => setSuggested(c.id)} />
                  ))}
                  <Chip label="Not sure" selected={suggested === 'unsure'} onPress={() => setSuggested('unsure')} />
                </View>
                <Text style={[styles.title, { color: palette.text, marginTop: 6 }]}>3. Anything to add? (optional)</Text>
                <TextInput
                  accessibilityLabel="Note, optional"
                  value={note}
                  onChangeText={setNote}
                  placeholder="e.g. it is a crisp packet, not plastic"
                  placeholderTextColor={palette.textMuted}
                  multiline
                  style={[styles.note, { backgroundColor: palette.surfaceAlt, color: palette.text, borderColor: palette.border }]}
                />
                <Button label="Save report" disabled={!suggested} onPress={save} />
              </>
            )}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 20, gap: 10, paddingBottom: 40 },
  title: { fontSize: 16, fontWeight: '800' },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 14, borderWidth: 1, padding: 12, minHeight: 56 },
  dot: { width: 14, height: 14, borderRadius: 7 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  note: { minHeight: 80, borderRadius: 14, borderWidth: 1, paddingHorizontal: 14, paddingTop: 12, fontSize: 16, textAlignVertical: 'top' },
});
