// Result: the answer comes first. A big coloured bin banner, then the steps.
// If the model isn't sure, we say so and show the likeliest classes.

import React, { useMemo, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ScanOutcome } from '../api/pi';
import { Body, Button, Card, Chip } from '../components/ui';
import { WhatsAppSheet } from '../components/WhatsAppSheet';
import { buildScanPayload } from '../logic/handoff';
import { CLASSES, classFromLabel, WasteClass } from '../logic/waste';
import { useSettings } from '../state/settings';
import { binColour } from '../theme/colors';

interface Props {
  outcome: ScanOutcome;
  onScanAgain: () => void;
  onAsk: (question: string) => void;
}

export function ResultScreen({ outcome, onScanAgain, onAsk }: Props) {
  const { palette } = useSettings();
  const { result } = outcome;

  const predicted = classFromLabel(result.label);
  // "Not right?" lets the person switch to the class it is most often confused with.
  const [override, setOverride] = useState<WasteClass | null>(null);
  const shown = override ?? predicted;
  const usingPi = override === null;
  const [photoFailed, setPhotoFailed] = useState(false);
  const [whatsappOpen, setWhatsappOpen] = useState(false);

  const confidence = Math.round((result.confidence ?? 0) * 100);
  const uncertain = result.uncertain === true;
  const colour = binColour(shown.bin.id, palette);

  const alternatives = useMemo(() => {
    const probs = result.probabilities;
    if (!probs) return [];
    return Object.entries(probs)
      .map(([k, v]) => ({ cls: classFromLabel(k), p: v }))
      .sort((a, b) => b.p - a.p)
      .slice(0, 3);
  }, [result.probabilities]);

  const steps = usingPi && result.steps && result.steps.length > 0 ? result.steps : [shown.advice];
  const warnings = usingPi ? (result.warnings ?? []) : [];
  const why = usingPi ? result.why_it_matters : null;
  const binName = usingPi && result.bin ? result.bin : shown.bin.label;

  // What "Continue on WhatsApp" sends: the answer as shown here (including a type the person picked by hand)
  const handoff = buildScanPayload({
    label: shown.label,
    confidence: usingPi ? result.confidence : null,
    uncertain: usingPi ? uncertain : false,
    bin: binName,
    steps,
    warnings,
    why,
  });

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      {/* 1. The answer: which bin */}
      <View
        accessible
        accessibilityRole="summary"
        accessibilityLabel={`Put it in the ${binName}. It looks like ${shown.label}.`}
        style={[styles.banner, { backgroundColor: colour + '26', borderColor: colour }]}
      >
        <Text style={[styles.kicker, { color: palette.textMuted }]}>PUT IT IN</Text>
        <View style={styles.binRow}>
          <View style={[styles.binDot, { backgroundColor: colour }]} />
          <Text style={[styles.binName, { color: palette.text }]}>{binName}</Text>
        </View>
        <Text style={[styles.itemLine, { color: palette.text }]}>
          {shown.label}
          {usingPi && result.confidence != null ? ` · ${confidence}% sure` : ''}
        </Text>
      </View>

      {/* The photo that was scanned, so the person can see what the model judged */}
      {!!outcome.photoUri && !photoFailed && (
        <View>
          <View style={[styles.photoBox, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }]}>
            <Image
              source={{ uri: outcome.photoUri }}
              style={styles.photo}
              resizeMode="contain"
              accessibilityLabel="The photo that was scanned"
              onError={() => setPhotoFailed(true)}
            />
          </View>
          <Text style={[styles.photoCaption, { color: palette.textMuted }]}>The photo that was scanned</Text>
        </View>
      )}

      {uncertain && usingPi && (
        <Card style={{ borderColor: palette.warning }}>
          <Text style={[styles.cardTitle, { color: palette.warning }]}>Not very sure about this one</Text>
          <Body muted>
            Try again with the item filling the picture and good light. Or tap the right type below.
          </Body>
          <View style={styles.chipRow}>
            {alternatives.map((a) => (
              <Chip
                key={a.cls.id + a.p}
                label={`${a.cls.label} ${Math.round(a.p * 100)}%`}
                onPress={() => setOverride(a.cls)}
              />
            ))}
          </View>
        </Card>
      )}

      {/* 2. What to do */}
      <Card>
        <Text style={[styles.cardTitle, { color: palette.text }]}>What to do</Text>
        {steps.map((s, i) => (
          <View key={i} style={styles.stepRow}>
            <View style={[styles.stepNum, { backgroundColor: palette.accentSoft }]}>
              <Text style={{ color: palette.accent, fontWeight: '800' }}>{i + 1}</Text>
            </View>
            <Text style={[styles.stepText, { color: palette.text }]}>{s}</Text>
          </View>
        ))}
      </Card>

      {warnings.length > 0 && (
        <Card style={{ borderColor: palette.warning }}>
          <Text style={[styles.cardTitle, { color: palette.warning }]}>Watch out</Text>
          {warnings.map((w, i) => (
            <Body key={i}>• {w}</Body>
          ))}
        </Card>
      )}

      {!!why && (
        <Card>
          <Text style={[styles.cardTitle, { color: palette.text }]}>Why it matters</Text>
          <Body muted>{why}</Body>
        </Card>
      )}

      {/* 3. Next actions */}
      <View style={styles.actions}>
        {usingPi && !uncertain && (
          <Button
            kind="secondary"
            label={`Not right? Maybe ${CLASSES[predicted.similar].label.toLowerCase()}`}
            onPress={() => setOverride(CLASSES[predicted.similar])}
          />
        )}
        <Button
          kind="secondary"
          label="Ask Verde about this"
          onPress={() => onAsk(`Where does ${shown.label.toLowerCase()} go?`)}
        />
        <Button kind="secondary" label="Continue on WhatsApp" onPress={() => setWhatsappOpen(true)} />
        <Button label="Scan another item" onPress={onScanAgain} />
      </View>

      {usingPi && outcome.roundTripMs > 0 && (
        <Text style={[styles.timing, { color: palette.textMuted }]}>
          Answered in {(outcome.roundTripMs / 1000).toFixed(1)} s {outcome.source === 'phone' ? 'on this phone' : 'by the Raspberry Pi'}
        </Text>
      )}

      <WhatsAppSheet
        visible={whatsappOpen}
        onClose={() => setWhatsappOpen(false)}
        variant="scan"
        payload={handoff}
        photoUri={photoFailed ? undefined : outcome.photoUri}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 20, gap: 14, paddingBottom: 40 },
  banner: { borderRadius: 24, borderWidth: 2, padding: 20, gap: 6 },
  kicker: { fontSize: 12, fontWeight: '800', letterSpacing: 1.4 },
  binRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  binDot: { width: 22, height: 22, borderRadius: 11 },
  binName: { fontSize: 28, fontWeight: '800', flexShrink: 1 },
  itemLine: { fontSize: 17, fontWeight: '600' },
  cardTitle: { fontSize: 15, fontWeight: '800', marginBottom: 8 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  stepRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', marginBottom: 10 },
  stepNum: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  stepText: { flex: 1, fontSize: 16, lineHeight: 23 },
  actions: { gap: 10, marginTop: 6 },
  timing: { textAlign: 'center', fontSize: 12, marginTop: 6 },
  photoBox: { borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  photo: { width: '100%', height: 200 },
  photoCaption: { textAlign: 'center', fontSize: 12, marginTop: 6 },
});