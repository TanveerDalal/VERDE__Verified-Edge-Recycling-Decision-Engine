// Bin days: say your collection day once (or paste the council's own dates), and Verde shows which bins go out next.
// The dates are worked out on the phone. Nothing is sent anywhere. You can skip or move single collections.
// Holiday changes are not known here unless you change them, so the screen says so and links to the council.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useIsFocused } from '@react-navigation/native';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { BrandHeader } from '../components/BrandHeader';
import { Body, Button, Card, Chip, Screen } from '../components/ui';
import {
  BIN_DAYS_TEXT,
  type BinDaysSetup,
  type BinKind,
  type BinSet,
  BIN_SET_LABEL,
  binsText,
  calendarDay,
  type CalendarDay,
  type Collection,
  COUNCIL_URL,
  dateText,
  eachBin,
  kindLabel,
  kindsLines,
  makeSetup,
  moveCollection,
  moveOptions,
  nextCollections,
  parseCouncilText,
  parseSetup,
  partialText,
  putBack,
  shortDateText,
  skipCollection,
  type Weekday,
  WEEKDAYS,
  whenText,
} from '../logic/binDays';
import {
  askReminderPermission,
  sendTestReminder,
  remindersAvailable,
  reminderPermission,
  type ReminderPermission,
  syncReminders,
} from '../reminders/notifications';
import {
  DEFAULT_REMINDERS,
  hourLabel,
  isPreset,
  minuteLabel,
  nextReminderText,
  parseReminderSettings,
  planReminders,
  REMINDER_MINUTES,
  REMINDER_PICK_HOURS,
  REMINDER_PRESETS,
  REMINDER_TEXT,
  reminderSummary,
  type ReminderSettings,
} from '../logic/reminders';
import { CALENDAR_TEXT, canAddToCalendar, googleCalendarUrl } from '../logic/calendarLink';
import { useSettings } from '../state/settings';
import { binColour } from '../theme/colors';

const KEY = 'verde.bindays.v1';
const REMINDER_KEY = 'verde.bindays.reminders.v1';

type View_ = 'main' | 'setup' | 'paste';

export function BinDaysScreen() {
  const { palette } = useSettings();
  const focused = useIsFocused();
  const [loaded, setLoaded] = useState(false);
  const [setup, setSetup] = useState<BinDaysSetup | null>(null);
  const [view, setView] = useState<View_>('main');
  const [weekday, setWeekday] = useState<Weekday | null>(null);
  const [firstBin, setFirstBin] = useState<BinSet | null>(null);
  const [food, setFood] = useState<boolean | null>(null);
  const [pasteText, setPasteText] = useState('');
  const [pasteMessage, setPasteMessage] = useState<string | null>(null);
  const [editing, setEditing] = useState<Collection | null>(null);
  const [moving, setMoving] = useState(false);
  const [reminders, setReminders] = useState<ReminderSettings>(DEFAULT_REMINDERS);
  const [permission, setPermission] = useState<ReminderPermission>('undetermined');
  const [picking, setPicking] = useState(false); // the hour and minute chips are open
  const [remindersShown] = useState(() => remindersAvailable());
  // Re-read the date each time the tab comes into view, so "Tomorrow" is right after midnight.
  const [today, setToday] = useState(() => calendarDay(new Date()));

  useEffect(() => {
    if (focused) {
      setToday(calendarDay(new Date()));
      reminderPermission().then(setPermission); // the person may have changed it in the phone's settings
    } else setPasteMessage(null); // the "Done" note goes away when you leave the tab
  }, [focused]);

  useEffect(() => {
    AsyncStorage.getItem(REMINDER_KEY)
      .then((raw) => {
        if (raw) {
          const saved = parseReminderSettings(JSON.parse(raw));
          setReminders(saved);
          setPicking(!isPreset(saved)); // a time picked before shows its chips again
        }
      })
      .catch(() => {});
  }, []);

  // Keep the phone's scheduled reminders in step with the collections: after any change, and each time the tab opens.
  useEffect(() => {
    if (!loaded || !remindersShown) return;
    const now = new Date();
    const allowed = reminders.enabled && permission === 'granted' && setup !== null;
    const plan = allowed && setup ? planReminders(setup, reminders, calendarDay(now), now.getHours() * 60 + now.getMinutes()) : [];
    syncReminders(plan).catch(() => {});
  }, [loaded, remindersShown, reminders, permission, setup, today]);

  const changeReminders = useCallback((next: ReminderSettings) => {
    setReminders(next);
    AsyncStorage.setItem(REMINDER_KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  const switchReminders = useCallback(
    async (turnOn: boolean) => {
      if (!turnOn) return changeReminders({ ...reminders, enabled: false });
      let p = await reminderPermission();
      if (p !== 'granted') p = await askReminderPermission();
      setPermission(p);
      changeReminders({ ...reminders, enabled: p === 'granted' });
    },
    [reminders, changeReminders],
  );

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(KEY);
        if (raw) setSetup(parseSetup(JSON.parse(raw)));
      } catch {
        // first launch or unreadable storage: not set up yet
      } finally {
        setLoaded(true);
      }
    })();
  }, []);

  const persist = useCallback((next: BinDaysSetup) => {
    setSetup(next);
    AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  const saveSetup = useCallback(() => {
    if (weekday === null || firstBin === null || food === null) return;
    persist(makeSetup(weekday, firstBin, calendarDay(new Date()), food));
    setView('main');
    setEditing(null);
  }, [weekday, firstBin, food, persist]);

  const readPaste = useCallback(() => {
    const r = parseCouncilText(pasteText);
    if (r.kind === 'none') return setPasteMessage(BIN_DAYS_TEXT.pasteNothing);
    if (r.kind === 'mixedDays') return setPasteMessage(BIN_DAYS_TEXT.pasteMixedDays);
    persist(r.setup);
    setPasteText('');
    setPasteMessage(partialText(r.found, r.missing) ?? BIN_DAYS_TEXT.pasteDone);
    setView('main');
    setEditing(null);
  }, [pasteText, persist]);

  const upcoming = useMemo(() => (setup ? nextCollections(setup, today, 5) : []), [setup, today]);
  const next = upcoming.find((c) => !c.skipped) ?? null;
  const rest = upcoming.filter((c) => c !== next);
  const remindersOn = reminders.enabled && permission !== 'denied'; // blocked in the phone's settings counts as off
  const planNow = useMemo(() => {
    if (!setup || !remindersOn || permission !== 'granted') return [];
    const now = new Date();
    return planReminders(setup, reminders, calendarDay(now), now.getHours() * 60 + now.getMinutes());
  }, [setup, reminders, remindersOn, permission, today]);
  const calendarUrl = useMemo(() => {
    if (!editing) return null;
    const now = new Date();
    return canAddToCalendar(editing, reminders, calendarDay(now), now.getHours() * 60 + now.getMinutes())
      ? googleCalendarUrl(editing, reminders)
      : null;
  }, [editing, reminders]);
  const perBin = useMemo(() => (setup ? eachBin(setup, today) : []), [setup, today]);

  function startSetup() {
    setPasteMessage(null);
    setWeekday(setup?.weekday ?? null);
    setFirstBin(null);
    setFood(setup ? setup.foodWeekly : null);
    setView('setup');
    setEditing(null);
  }

  if (!loaded) {
    return (
      <Screen>
        <View style={styles.scroll}>
          <BrandHeader title="Bin days" subtitle="When each bin goes out" />
        </View>
      </Screen>
    );
  }

  const showSetup = view === 'setup' || (setup === null && view === 'main');

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <BrandHeader title="Bin days" subtitle="When each bin goes out" />

        {pasteMessage && view === 'main' ? (
          <View style={[styles.note, { backgroundColor: palette.accentSoft, borderColor: palette.border }]}>
            <Text style={{ color: palette.text, fontSize: 13 }}>{pasteMessage}</Text>
          </View>
        ) : null}

        {view === 'paste' ? (
          <Card>
            <Text style={[styles.heading, { color: palette.text }]}>{BIN_DAYS_TEXT.pasteTitle}</Text>
            <Body muted>{BIN_DAYS_TEXT.pasteBody}</Body>
            <TextInput
              accessibilityLabel={BIN_DAYS_TEXT.pasteTitle}
              value={pasteText}
              onChangeText={(t) => {
                setPasteText(t);
                setPasteMessage(null);
              }}
              multiline
              placeholder="Your next blue bin (recycling) collection is on …"
              placeholderTextColor={palette.textMuted}
              style={[styles.paste, { color: palette.text, backgroundColor: palette.surfaceAlt, borderColor: palette.border }]}
            />
            {pasteMessage ? (
              <Text style={{ color: palette.warning, fontSize: 13, marginTop: 8 }}>{pasteMessage}</Text>
            ) : null}
            <View style={{ height: 10 }} />
            <Button label={BIN_DAYS_TEXT.pasteRead} disabled={pasteText.trim().length === 0} onPress={readPaste} />
            <View style={{ height: 8 }} />
            <Button
              kind="secondary"
              label="Open the council page"
              onPress={() => Linking.openURL(COUNCIL_URL)}
            />
            <View style={{ height: 8 }} />
            <Button
              kind="secondary"
              label="Cancel"
              onPress={() => {
                setView('main');
                setPasteMessage(null);
              }}
            />
          </Card>
        ) : showSetup ? (
          <Card>
            <Text style={[styles.heading, { color: palette.text }]}>{BIN_DAYS_TEXT.setupTitle}</Text>
            <Body muted>{BIN_DAYS_TEXT.setupBody}</Body>

            <Text style={[styles.question, { color: palette.text }]}>{BIN_DAYS_TEXT.questionDay}</Text>
            <View style={styles.chips}>
              {WEEKDAYS.map((w) => (
                <Chip key={w.id} label={w.short} selected={weekday === w.id} onPress={() => setWeekday(w.id)} />
              ))}
            </View>

            <Text style={[styles.question, { color: palette.text }]}>{BIN_DAYS_TEXT.questionBins}</Text>
            <View style={styles.chips}>
              {(['black', 'blueGreen'] as BinSet[]).map((b) => (
                <Chip key={b} label={BIN_SET_LABEL[b]} selected={firstBin === b} onPress={() => setFirstBin(b)} />
              ))}
            </View>

            <Text style={[styles.question, { color: palette.text }]}>{BIN_DAYS_TEXT.questionFood}</Text>
            <View style={styles.chips}>
              <Chip label={BIN_DAYS_TEXT.yes} selected={food === true} onPress={() => setFood(true)} />
              <Chip label={BIN_DAYS_TEXT.no} selected={food === false} onPress={() => setFood(false)} />
            </View>

            <View style={{ height: 14 }} />
            <Button
              label={BIN_DAYS_TEXT.showButton}
              disabled={weekday === null || firstBin === null || food === null}
              onPress={saveSetup}
            />
            <View style={{ height: 8 }} />
            <Button
              kind="secondary"
              label={BIN_DAYS_TEXT.pasteButton}
              onPress={() => {
                setPasteMessage(null);
                setView('paste');
              }}
            />
            {setup ? (
              <>
                <View style={{ height: 8 }} />
                <Button kind="secondary" label="Cancel" onPress={() => setView('main')} />
              </>
            ) : null}
          </Card>
        ) : (
          <>
            {next ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${whenText(next)}: ${binsText(next.kinds)}. Tap to change this collection.`}
                onPress={() => {
                  setEditing(next);
                  setMoving(false);
                }}
                style={[styles.banner, { backgroundColor: palette.surface, borderColor: palette.border }]}
              >
                <Text style={[styles.kicker, { color: palette.textMuted }]}>{whenText(next).toUpperCase()}</Text>
                {kindsLines(next.kinds).map((line, i) => (
                  <View key={line} style={styles.binRow}>
                    <Dot kind={next.kinds[i]} size={20} />
                    <Text style={[styles.bigBins, { color: palette.text }]}>{line}</Text>
                  </View>
                ))}
                {next.changed ? (
                  <Text style={[styles.small, { color: palette.accent, fontWeight: '700' }]}>{BIN_DAYS_TEXT.changedByYou}</Text>
                ) : null}
                <Text style={[styles.small, { color: palette.textMuted }]}>{BIN_DAYS_TEXT.putOut}</Text>
              </Pressable>
            ) : null}

            {editing ? (
              <EditCard
                c={editing}
                today={today}
                moving={moving}
                onMoving={() => setMoving(true)}
                onClose={() => {
                  setEditing(null);
                  setMoving(false);
                }}
                onSkip={() => {
                  if (setup) persist(skipCollection(setup, editing.original));
                  setEditing(null);
                }}
                onMove={(to: CalendarDay) => {
                  if (setup) persist(moveCollection(setup, editing.original, to));
                  setEditing(null);
                  setMoving(false);
                }}
                onPutBack={() => {
                  if (setup) persist(putBack(setup, editing.original));
                  setEditing(null);
                  setMoving(false);
                }}
                onCalendar={calendarUrl ? () => Linking.openURL(calendarUrl).catch(() => {}) : null}
              />
            ) : null}

            <Card>
              <Text style={[styles.heading, { color: palette.text }]}>{BIN_DAYS_TEXT.later}</Text>
              {rest.map((c) => (
                <Pressable
                  key={`${c.original.year}-${c.original.month}-${c.original.day}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${whenText(c)}: ${binsText(c.kinds)}${c.skipped ? ', skipped' : ''}. Tap to change.`}
                  onPress={() => {
                    setEditing(c);
                    setMoving(false);
                  }}
                  style={[styles.row, { borderColor: palette.border }]}
                >
                  <View style={styles.dots}>
                    {c.kinds.map((k) => (
                      <Dot key={k} kind={k} size={14} />
                    ))}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={{
                        color: palette.text,
                        fontWeight: '700',
                        fontSize: 15,
                        textDecorationLine: c.skipped ? 'line-through' : 'none',
                      }}
                    >
                      {whenText(c)}
                    </Text>
                    <Text style={{ color: palette.textMuted, fontSize: 13 }}>{binsText(c.kinds)}</Text>
                    {c.skipped ? (
                      <Text style={{ color: palette.accent, fontSize: 12, fontWeight: '700' }}>{BIN_DAYS_TEXT.skippedLabel}</Text>
                    ) : c.changed ? (
                      <Text style={{ color: palette.accent, fontSize: 12, fontWeight: '700' }}>{BIN_DAYS_TEXT.changedByYou}</Text>
                    ) : null}
                  </View>
                </Pressable>
              ))}
            </Card>

            <Card>
              <Text style={[styles.heading, { color: palette.text }]}>{BIN_DAYS_TEXT.eachBinTitle}</Text>
              {perBin.map((b) => (
                <View key={b.kind} style={[styles.row, { borderColor: palette.border }]}>
                  <Dot kind={b.kind} size={14} />
                  <Text style={{ color: palette.text, fontSize: 14, flex: 1 }}>
                    <Text style={{ fontWeight: '700' }}>{kindLabel(b.kind)}: </Text>
                    {b.next ? dateText(b.next.date) : BIN_DAYS_TEXT.greenUnknown}
                  </Text>
                </View>
              ))}
            </Card>

            {remindersShown ? (
              <Card>
                <Text style={[styles.heading, { color: palette.text }]}>{REMINDER_TEXT.title}</Text>
                <Body muted>{REMINDER_TEXT.line}</Body>
                <View style={styles.chips}>
                  <Chip label={REMINDER_TEXT.on} selected={remindersOn} onPress={() => switchReminders(true)} />
                  <Chip label={REMINDER_TEXT.off} selected={!remindersOn} onPress={() => switchReminders(false)} />
                </View>
                {remindersOn ? (
                  <>
                    <View style={styles.chips}>
                      {REMINDER_PRESETS.map((h) => (
                        <Chip
                          key={h.hour}
                          label={h.label}
                          selected={!picking && isPreset(reminders) && reminders.hour === h.hour}
                          onPress={() => {
                            setPicking(false);
                            changeReminders({ ...reminders, hour: h.hour, minute: 0 });
                          }}
                        />
                      ))}
                      <Chip label={REMINDER_TEXT.pick} selected={picking || !isPreset(reminders)} onPress={() => setPicking(true)} />
                    </View>
                    {picking || !isPreset(reminders) ? (
                      <>
                        <Text style={[styles.question, { color: palette.text }]}>{REMINDER_TEXT.pickTitle}</Text>
                        <View style={styles.chips}>
                          {REMINDER_PICK_HOURS.map((h) => (
                            <Chip
                              key={h}
                              label={hourLabel(h)}
                              selected={reminders.hour === h}
                              onPress={() => changeReminders({ ...reminders, hour: h })}
                            />
                          ))}
                        </View>
                        <View style={styles.chips}>
                          {REMINDER_MINUTES.map((m) => (
                            <Chip
                              key={m}
                              label={minuteLabel(m)}
                              selected={reminders.minute === m}
                              onPress={() => changeReminders({ ...reminders, minute: m })}
                            />
                          ))}
                        </View>
                      </>
                    ) : null}
                    <Text style={{ color: palette.textMuted, fontSize: 13, marginTop: 10 }}>
                      {reminderSummary(reminders.hour, reminders.minute)}
                    </Text>
                    <Text style={{ color: palette.text, fontSize: 13, fontWeight: '700', marginTop: 4 }}>{nextReminderText(planNow)}</Text>
                    <View style={{ height: 10 }} />
                    <Button kind="secondary" label={REMINDER_TEXT.testButton} onPress={() => sendTestReminder()} />
                  </>
                ) : null}
                {permission === 'denied' ? (
                  <Text style={{ color: palette.warning, fontSize: 13, marginTop: 8 }}>{REMINDER_TEXT.blocked}</Text>
                ) : null}
              </Card>
            ) : null}

            <Card>
              <Body muted>{BIN_DAYS_TEXT.greenWinter}</Body>
              <Body muted>{BIN_DAYS_TEXT.holidays}</Body>
              <View style={{ height: 6 }} />
              <Button kind="secondary" label={BIN_DAYS_TEXT.councilButton} onPress={() => Linking.openURL(COUNCIL_URL)} />
              <View style={{ height: 8 }} />
              <Button
                kind="secondary"
                label={BIN_DAYS_TEXT.pasteButton}
                onPress={() => {
                  setPasteMessage(null);
                  setView('paste');
                }}
              />
            </Card>

            <Button kind="secondary" label={BIN_DAYS_TEXT.changeButton} onPress={startSetup} />
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

function EditCard({
  c,
  today,
  moving,
  onMoving,
  onClose,
  onSkip,
  onMove,
  onPutBack,
  onCalendar,
}: {
  c: Collection;
  today: CalendarDay;
  moving: boolean;
  onMoving: () => void;
  onClose: () => void;
  onSkip: () => void;
  onMove: (to: CalendarDay) => void;
  onPutBack: () => void;
  onCalendar: (() => void) | null;
}) {
  const { palette } = useSettings();
  return (
    <Card>
      <View style={styles.cardTop}>
        <Text style={[styles.heading, { color: palette.text, marginBottom: 0 }]}>{BIN_DAYS_TEXT.editTitle}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} onPress={onClose}>
          <Text style={{ color: palette.textMuted, fontSize: 22 }}>×</Text>
        </Pressable>
      </View>
      <Body>
        {whenText(c)}: {binsText(c.kinds)}
      </Body>
      {moving ? (
        <View style={styles.chips}>
          {moveOptions(c.original, today).map((o) => (
            <Chip key={`${o.year}-${o.month}-${o.day}`} label={shortDateText(o)} onPress={() => onMove(o)} />
          ))}
        </View>
      ) : (
        <>
          <View style={{ height: 8 }} />
          {!c.skipped ? <Button kind="secondary" label={BIN_DAYS_TEXT.editSkip} onPress={onSkip} /> : null}
          {!c.skipped ? <View style={{ height: 8 }} /> : null}
          <Button kind="secondary" label={BIN_DAYS_TEXT.editMove} onPress={onMoving} />
          {c.changed ? (
            <>
              <View style={{ height: 8 }} />
              <Button kind="secondary" label={BIN_DAYS_TEXT.editPutBack} onPress={onPutBack} />
            </>
          ) : null}
          {onCalendar ? (
            <>
              <View style={{ height: 8 }} />
              <Button kind="secondary" label={CALENDAR_TEXT.button} onPress={onCalendar} />
            </>
          ) : null}
        </>
      )}
    </Card>
  );
}

function Dot({ kind, size }: { kind: BinKind; size: number }) {
  const { palette } = useSettings();
  const colour =
    kind === 'black'
      ? binColour('general', palette)
      : kind === 'blue'
        ? binColour('recycling', palette)
        : kind === 'green'
          ? binColour('food', palette)
          : palette.textMuted; // the food caddy: grey, like the council's tick
  return <View importantForAccessibility="no" style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colour }} />;
}

const styles = StyleSheet.create({
  scroll: { padding: 20, gap: 14, paddingBottom: 40 },
  heading: { fontSize: 16, fontWeight: '800', marginBottom: 6 },
  question: { fontSize: 15, fontWeight: '700', marginTop: 16, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  banner: { borderRadius: 24, borderWidth: 2, padding: 20, gap: 8 },
  kicker: { fontSize: 12, fontWeight: '800', letterSpacing: 1.4 },
  binRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  bigBins: { fontSize: 20, fontWeight: '800', flexShrink: 1 },
  small: { fontSize: 13, lineHeight: 18 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth },
  // A fixed width (room for three dots: blue, green and food is the most that go out on one day), so the words line up in every row.
  dots: { flexDirection: 'row', alignItems: 'center', gap: 4, width: 50 },
  note: { borderRadius: 12, borderWidth: 1, padding: 10 },
  paste: { minHeight: 120, borderRadius: 12, borderWidth: 1, padding: 12, marginTop: 10, fontSize: 14, textAlignVertical: 'top' },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
});
