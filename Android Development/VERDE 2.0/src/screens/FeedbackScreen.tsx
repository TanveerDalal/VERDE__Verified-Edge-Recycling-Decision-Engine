// "Give us some feedback": pick a kind, say which part, write a short note. Notes stay on this phone until the person
// shares one (share sheet). Sending to the team comes with the VERDE upload.

import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { useIsFocused } from '@react-navigation/native';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { BrandHeader } from '../components/BrandHeader';
import { Body, Button, Card, Chip, Screen } from '../components/ui';
import {
  canSave,
  clampText,
  counterText,
  FEEDBACK_TEXT,
  KINDS,
  MAX_FEEDBACK_CHARS,
  MAX_RATING,
  noteTag,
  notePreview,
  PARTS,
  ratingLabel,
  ratingRows,
  ratingsLine,
  ratingsToSave,
  setRating,
  shareText,
  togglePart,
  type Ratings,
} from '../logic/feedback';
import { formatWhen } from '../logic/history';
import { useHistory } from '../state/history';
import { useSettings } from '../state/settings';
import type { TabParams } from '../../App';

type Props = BottomTabScreenProps<TabParams, 'Feedback'>;

export function FeedbackScreen({ navigation }: Props) {
  const { palette } = useSettings();
  const { feedback, addFeedbackNote, deleteFeedbackNote } = useHistory();
  const isFocused = useIsFocused();
  const [text, setText] = useState('');
  const [kind, setKind] = useState<string | null>(null);
  const [parts, setParts] = useState<string[]>([]);
  const [ratings, setRatings] = useState<Ratings>({});
  const [saved, setSaved] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  useEffect(() => {
    if (!isFocused) {
      setText('');
      setKind(null);
      setParts([]);
      setRatings({});
      setSaved(false);
      setOpenId(null);
      setConfirmId(null);
    }
  }, [isFocused]);

  const save = () => {
    addFeedbackNote(text, kind ?? 'other', parts, ratingsToSave(parts, ratings));
    setText('');
    setKind(null);
    setParts([]);
    setRatings({});
    setSaved(true);
  };

  const share = async (id: string) => {
    const note = feedback.find((n) => n.id === id);
    if (!note) return;
    try {
      await Share.share({ message: shareText(note, Date.now()) });
    } catch {
      // The person closed the share sheet, or the phone has nothing to share with. Nothing to do.
    }
  };

  const remove = (id: string) => {
    if (confirmId !== id) return setConfirmId(id);
    deleteFeedbackNote(id);
    setConfirmId(null);
    setOpenId(null);
  };

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <BrandHeader
          title="Feedback"
          subtitle="Help us make VERDE better"
          onBack={() => navigation.navigate('Profile')}
          backLabel="Back to Profile"
        />

        {saved && (
          <Card style={{ borderColor: palette.accent }}>
            <Text accessibilityLiveRegion="polite" style={[styles.title, { color: palette.text }]}>
              {FEEDBACK_TEXT.savedTitle}
            </Text>
            <Body muted>{FEEDBACK_TEXT.savedBody}</Body>
          </Card>
        )}

        <Body muted>{FEEDBACK_TEXT.intro}</Body>

        <Text style={[styles.label, { color: palette.text }]}>What kind of feedback is it?</Text>
        <View style={styles.chips}>
          {KINDS.map((k) => (
            <Chip key={k.id} label={k.label} selected={kind === k.id} onPress={() => setKind(kind === k.id ? null : k.id)} />
          ))}
        </View>

        <Text style={[styles.label, { color: palette.text }]}>Which parts of VERDE? (optional)</Text>
        <View style={styles.chips}>
          {PARTS.map((p) => (
            <Chip
              key={p.id}
              label={p.label}
              selected={parts.includes(p.id)}
              onPress={() => {
                const next = togglePart(parts, ratings, p.id);
                setParts(next.parts);
                setRatings(next.ratings);
              }}
            />
          ))}
        </View>

        {ratingRows(parts).length > 0 && (
          <Body muted style={{ fontSize: 13 }}>
            {FEEDBACK_TEXT.ratingsHint}
          </Body>
        )}
        {ratingRows(parts).map((p) => (
          <View key={p.id}>
            <View style={styles.rowTop}>
              <Text style={[styles.ratingName, { color: palette.text }]}>{p.label}</Text>
              <Text style={{ color: ratings[p.id] ? palette.accent : palette.textMuted, fontSize: 13, fontWeight: '700' }}>
                {ratingLabel(ratings[p.id])}
              </Text>
            </View>
            <View style={styles.stars}>
              {Array.from({ length: MAX_RATING }, (_, i) => i + 1).map((n) => (
                <Pressable
                  key={n}
                  accessibilityRole="button"
                  accessibilityLabel={`${p.label}, ${n} out of ${MAX_RATING}`}
                  accessibilityState={{ selected: ratings[p.id] === n }}
                  hitSlop={{ top: 8, bottom: 8 }}
                  onPress={() => {
                    setRatings(setRating(ratings, p.id, n));
                    if (saved) setSaved(false);
                  }}
                  style={styles.star}
                >
                  <Text style={{ fontSize: 26, color: (ratings[p.id] ?? 0) >= n ? palette.accent : palette.border }}>
                    {(ratings[p.id] ?? 0) >= n ? '★' : '☆'}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        ))}

        <TextInput
          accessibilityLabel="Your feedback"
          value={text}
          onChangeText={(t) => {
            setText(clampText(t));
            if (saved) setSaved(false);
          }}
          placeholder={FEEDBACK_TEXT.placeholder}
          placeholderTextColor={palette.textMuted}
          multiline
          maxLength={MAX_FEEDBACK_CHARS}
          style={[styles.input, { backgroundColor: palette.surfaceAlt, color: palette.text, borderColor: palette.border }]}
        />
        <Text style={[styles.counter, { color: palette.textMuted }]}>{counterText(text)}</Text>
        <Body muted style={{ fontSize: 13 }}>
          {FEEDBACK_TEXT.privacy}
        </Body>
        <Button label="Save feedback" disabled={!canSave(text, ratingsToSave(parts, ratings))} onPress={save} />

        <Text accessibilityRole="header" style={[styles.listTitle, { color: palette.text }]}>
          {FEEDBACK_TEXT.listTitle}
        </Text>
        {feedback.length === 0 ? (
          <Body muted>{FEEDBACK_TEXT.listEmpty}</Body>
        ) : (
          feedback.map((n) => {
            const open = openId === n.id;
            return (
              <Card key={n.id}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${noteTag(n)}, ${formatWhen(n.at, Date.now())}. ${open ? 'Close' : 'Open'} note`}
                  onPress={() => {
                    setOpenId(open ? null : n.id);
                    setConfirmId(null);
                  }}
                >
                  <View style={styles.rowTop}>
                    <Text style={[styles.tag, { color: palette.accent }]}>{noteTag(n)}</Text>
                    <Text style={{ color: palette.textMuted, fontSize: 13 }}>{formatWhen(n.at, Date.now())}</Text>
                  </View>
                  {ratingsLine(n) && (
                    <Text style={{ color: palette.text, fontSize: 13, fontWeight: '600', marginTop: 4 }}>★ {ratingsLine(n)}</Text>
                  )}
                  {open ? (
                    <Body style={{ marginTop: 6 }}>{n.text.trim() ? n.text : FEEDBACK_TEXT.noText}</Body>
                  ) : (
                    <Body muted style={{ marginTop: 6 }}>
                      {notePreview(n.text)}
                    </Body>
                  )}
                </Pressable>
                {open && (
                  <View style={styles.actions}>
                    <View style={{ flex: 1 }}>
                      <Button label="Share" kind="secondary" onPress={() => share(n.id)} accessibilityHint="Opens the share sheet" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Button
                        label={confirmId === n.id ? 'Tap again to delete' : 'Delete'}
                        kind="secondary"
                        onPress={() => remove(n.id)}
                      />
                    </View>
                  </View>
                )}
              </Card>
            );
          })
        )}

        <View style={{ marginTop: 8 }}>
          <Button label="Back to Profile" kind="secondary" onPress={() => navigation.navigate('Profile')} />
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 20, gap: 12, paddingBottom: 40 },
  title: { fontSize: 16, fontWeight: '800', marginBottom: 6 },
  label: { fontSize: 15, fontWeight: '700', marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  input: { minHeight: 140, borderRadius: 14, borderWidth: 1, paddingHorizontal: 14, paddingTop: 12, fontSize: 16, textAlignVertical: 'top' },
  counter: { fontSize: 12, textAlign: 'right', marginTop: -6 },
  listTitle: { fontSize: 18, fontWeight: '800', marginTop: 16 },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  ratingName: { fontSize: 15, fontWeight: '600' },
  stars: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 },
  star: { flex: 1, alignItems: 'center', justifyContent: 'center', height: 40 },
  tag: { fontSize: 14, fontWeight: '700', flexShrink: 1 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 12 },
});
