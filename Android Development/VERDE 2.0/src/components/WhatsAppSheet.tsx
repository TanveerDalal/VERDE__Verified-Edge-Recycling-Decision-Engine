// "Continue on WhatsApp": one tap hands the scan photo and answer (or the Ask chat) to the Pi, then opens
// WhatsApp with "My scan: CODE" ready to send. The Llama conversation carries on there.
//
// With Verde's number saved, the sheet starts straight away: "getting it ready", then WhatsApp opens and the sheet closes.
// It only stays when it has something to say: the first time (type Verde's number once), an error that can be retried,
// or WhatsApp could not be opened. Verde's WhatsApp number is typed on the phone and kept in the app's settings only.

import React, { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Linking, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { postHandoff, postSwitchboardHandoff } from '../api/handoff';
import { PiError } from '../api/http';
import {
  cleanWhatsAppNumber,
  HANDOFF_MINUTES,
  type HandoffPayload,
  showNumber,
  whatsappLink,
} from '../logic/handoff';
import { useSettings } from '../state/settings';
import { Body, Button } from './ui';

interface Props {
  visible: boolean;
  onClose: () => void;
  variant: 'scan' | 'chat';
  /** What to send. Null means there is nothing to carry over yet (an Ask chat with no question in it). */
  payload: HandoffPayload | null;
  /** The scanned photo, for the scan variant. The handoff still works if it can't be read. */
  photoUri?: string;
}

type Status = { kind: 'idle' } | { kind: 'sending' } | { kind: 'sent'; code: string; photoSent: boolean } | { kind: 'error'; message: string };

export function WhatsAppSheet({ visible, onClose, variant, payload, photoUri }: Props) {
  const { settings, update, palette } = useSettings();
  const insets = useSafeAreaInsets();
  const number = settings.verdeWhatsApp;
  // Phone mode keeps the handoff in Verde's switchboard (30 minutes at most); Pi mode keeps it on the Pi.
  const onPhone = settings.whatsappBrain === 'phone';
  const [editing, setEditing] = useState(false);
  const [typed, setTyped] = useState('');
  const [typedError, setTypedError] = useState('');
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const [openNote, setOpenNote] = useState('');

  // Every time the sheet opens it starts fresh, and with a saved number it sends straight away
  useEffect(() => {
    if (!visible) return;
    setEditing(false);
    setTyped('');
    setTypedError('');
    setStatus({ kind: 'idle' });
    setOpenNote('');
    if (number && payload) void run(number);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const needsNumber = !number || editing;

  function saveNumber() {
    const clean = cleanWhatsAppNumber(typed);
    if (!clean) {
      setTypedError('That does not look like a phone number. Include the country code, e.g. +44 7700 900123.');
      return;
    }
    update({ verdeWhatsApp: clean });
    setEditing(false);
    setTypedError('');
    if (!number) void run(clean); // the first time, saving the number carries straight on
  }

  /** Opens WhatsApp on Verde's number with the code ready. Returns false if it could not be opened. */
  async function openWhatsApp(num: string, code: string): Promise<boolean> {
    setOpenNote('');
    try {
      await Linking.openURL(whatsappLink(num, code));
      return true;
    } catch {
      setOpenNote(`Could not open WhatsApp. Is it installed? You can send "My scan: ${code}" to Verde yourself.`);
      return false;
    }
  }

  /** Hand the scan or chat to the Pi, open WhatsApp, and close the sheet once WhatsApp is open. */
  async function run(num: string) {
    if (!payload) return;
    setStatus({ kind: 'sending' });
    try {
      const res = onPhone
        ? await postSwitchboardHandoff(settings.switchboardAddress, settings.switchboardKey, payload, photoUri)
        : await postHandoff(settings.piAddress, settings.llamaToken, payload, photoUri);
      setStatus({ kind: 'sent', code: res.code, photoSent: res.photoSent });
      if (await openWhatsApp(num, res.code)) onClose();
    } catch (e) {
      setStatus({ kind: 'error', message: e instanceof PiError ? e.message : 'Something went wrong. Try again.' });
    }
  }

  const intro =
    variant === 'scan'
      ? 'Verde sends your photo and this answer to WhatsApp, and you carry on the conversation there.'
      : 'Verde sends this chat to WhatsApp, and you carry on the conversation there.';

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <Pressable accessibilityLabel="Close" style={styles.backdrop} onPress={onClose} />
      <View
        style={[
          styles.sheet,
          { backgroundColor: palette.surface, borderColor: palette.border, paddingBottom: 20 + insets.bottom },
        ]}
      >
        <View style={[styles.grip, { backgroundColor: palette.border }]} />
        <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
          Continue on WhatsApp
        </Text>

        {payload === null ? (
          <>
            <Body muted>Ask Verde something first, then you can carry the chat over to WhatsApp.</Body>
            <Button kind="secondary" label="Close" onPress={onClose} />
          </>
        ) : needsNumber ? (
          <>
            <Body muted>{intro}</Body>
            <Text style={[styles.label, { color: palette.textMuted }]}>Verde's WhatsApp number</Text>
            <TextInput
              accessibilityLabel="Verde's WhatsApp number"
              value={typed}
              onChangeText={(t) => {
                setTyped(t);
                setTypedError('');
              }}
              keyboardType="phone-pad"
              autoCorrect={false}
              placeholder="+44 7700 900123"
              placeholderTextColor={palette.textMuted}
              style={[styles.input, { backgroundColor: palette.surfaceAlt, color: palette.text, borderColor: palette.border }]}
            />
            <Text style={[styles.small, { color: palette.textMuted }]}>
              Type it once, with the country code. It stays on this phone.
            </Text>
            {!!typedError && (
              <Text accessibilityLiveRegion="polite" style={[styles.small, { color: palette.danger }]}>
                {typedError}
              </Text>
            )}
            <Button label="Save number" onPress={saveNumber} disabled={!typed.trim()} />
            {editing && <Button kind="secondary" label="Cancel" onPress={() => setEditing(false)} />}
          </>
        ) : (
          <>
            {status.kind === 'sending' ? (
              <View accessibilityLiveRegion="polite" style={styles.progress}>
                <ActivityIndicator color={palette.accent} />
                <Text style={[styles.status, { color: palette.text, flex: 1 }]}>
                  {variant === 'scan'
                    ? `Sending your photo and answer to ${onPhone ? 'the switchboard' : 'the Pi'}, then opening WhatsApp…`
                    : `Sending your chat to ${onPhone ? 'the switchboard' : 'the Pi'}, then opening WhatsApp…`}
                </Text>
              </View>
            ) : (
              <>
                <Body muted>{intro}</Body>
                <View style={styles.numberRow}>
                  <Text style={[styles.small, { color: palette.textMuted, flex: 1 }]}>
                    Verde's number: {showNumber(number)}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Change Verde's number"
                    onPress={() => {
                      setTyped(showNumber(number));
                      setEditing(true);
                    }}
                    hitSlop={10}
                  >
                    <Text style={{ color: palette.accent, fontWeight: '700' }}>Change</Text>
                  </Pressable>
                </View>

                {status.kind === 'sent' ? (
                  <>
                    <Text accessibilityLiveRegion="polite" style={[styles.status, { color: palette.text }]}>
                      Sent{status.photoSent || variant === 'chat' ? '' : ' (without the photo)'}. WhatsApp should open with
                      "My scan: {status.code}" ready. Tap send there. The code works for {HANDOFF_MINUTES} minutes, once.
                    </Text>
                    {!!openNote && <Text style={[styles.small, { color: palette.danger }]}>{openNote}</Text>}
                    <Button
                      kind="secondary"
                      label="Open WhatsApp again"
                      onPress={async () => {
                        if (await openWhatsApp(number, status.code)) onClose();
                      }}
                    />
                    <Button label="Done" onPress={onClose} />
              </>
            ) : (
              <>
                {status.kind === 'error' && (
                  <Text accessibilityLiveRegion="polite" style={[styles.small, { color: palette.danger }]}>
                    {status.message}
                  </Text>
                )}
                <Button label={status.kind === 'error' ? 'Try again' : 'Send and open WhatsApp'} onPress={() => run(number)} />
                <Text style={[styles.small, { color: palette.textMuted }]}>
                  {onPhone
                    ? "This needs this phone to be online. It's kept in Verde's switchboard for 30 minutes at most, and deleted the moment the code is used."
                    : 'This needs the Raspberry Pi to be reachable, on your home Wi-Fi or through Tailscale.'}
                </Text>
              </>
            )}
              </>
            )}
          </>
        )}
      </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingHorizontal: 20,
    paddingTop: 10,
    gap: 12,
  },
  grip: { width: 44, height: 5, borderRadius: 3, alignSelf: 'center', marginBottom: 6 },
  title: { fontSize: 22, fontWeight: '800' },
  label: { fontSize: 13, fontWeight: '700', marginTop: 4 },
  input: { minHeight: 48, borderRadius: 14, borderWidth: 1, paddingHorizontal: 14, fontSize: 16 },
  small: { fontSize: 13, lineHeight: 18 },
  status: { fontSize: 15, lineHeight: 22 },
  numberRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  progress: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
});
