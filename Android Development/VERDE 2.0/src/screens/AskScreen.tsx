// Ask: a chat with Verde. The chip at the top switches between Llama 3.2 1B on this phone (the default),
// Llama 3.1 8B on the Pi, and the built-in checked answers. A safety check always runs first.

import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { askSteps } from '../api/llama';
import { BrandHeader } from '../components/BrandHeader';
import { Chip, Screen } from '../components/ui';
import { WhatsAppSheet } from '../components/WhatsAppSheet';
import { MapCard } from '../components/MapCard';
import { buildChatPayload } from '../logic/handoff';
import { homeBinNoteForQuestion, mapOptionForQuestion, type MapOption, OPEN_MAP_CHIP, OPEN_MAP_LABEL } from '../logic/mapLinks';
import { describeLlm, usePhoneBrain } from '../phone/PhoneBrain';
import { Engine, useSettings } from '../state/settings';
import type { TabParams } from '../../App';

interface Msg {
  id: string;
  from: 'user' | 'verde';
  text: string;
  source?: string;
  /** Small heading inside the bubble: "Checked answer", "In simpler words · Llama on your Pi". */
  label?: string;
  /** A small grey line instead of a bubble, e.g. "Llama isn't available right now…". Not sent to WhatsApp. */
  note?: boolean;
  /** The map card under this reply (glass, textile or battery items). Added by the app, not by Llama. */
  map?: MapOption;
  /** "No trip needed" line under this reply (mixed recycling, food or general waste). */
  homeNote?: string;
}

const NEXT_ENGINE: Record<Engine, Engine> = { phone: 'pi', pi: 'builtin', builtin: 'phone' };
const ENGINE_CHIP: Record<Engine, string> = {
  phone: 'Phone · Llama 3.2 1B',
  pi: 'Pi · Llama 3.1 8B',
  builtin: 'Built-in answers',
};
const ENGINE_SPOKEN: Record<Engine, string> = {
  phone: 'Llama 3.2 1B on this phone',
  pi: 'Llama 3.1 8B on the Raspberry Pi',
  builtin: 'built-in answers on this phone',
};

type Props = BottomTabScreenProps<TabParams, 'Ask'>;

export function AskScreen({ route, navigation }: Props) {
  const { settings, update, palette } = useSettings();
  const brain = usePhoneBrain();
  const [messages, setMessages] = useState<Msg[]>([
    { id: 'welcome', from: 'verde', text: "Hi! I'm Verde. Ask me where anything goes, or scan an item." },
  ]);
  const [input, setInput] = useState('');
  const [typing, setTyping] = useState(false);
  const [working, setWorking] = useState<string | null>(null);
  const [whatsappOpen, setWhatsappOpen] = useState(false);
  const listRef = useRef<FlatList<Msg>>(null);
  const counter = useRef(0);

  const send = useCallback(
    async (raw: string) => {
      const question = raw.trim();
      if (!question || typing) return;
      const id = () => `m${counter.current++}`;
      setMessages((m) => [...m, { id: id(), from: 'user', text: question }]);
      setInput('');
      setTyping(true);
      try {
        await askSteps(
          question,
          {
            engine: settings.engine,
            piAddress: settings.piAddress,
            token: settings.llamaToken,
            local: brain.askLocal,
          },
          (step) => {
            if (step.kind === 'working') {
              setWorking(step.text);
            } else if (step.kind === 'note') {
              setMessages((m) => [...m, { id: id(), from: 'verde', text: step.text, note: true }]);
            } else {
              // The app looks at the item, so the small model cannot forget the card or invent one. Safety replies get neither.
              const extras = step.extras
                ? { map: mapOptionForQuestion(question) ?? undefined, homeNote: homeBinNoteForQuestion(question) ?? undefined }
                : {};
              setMessages((m) => [
                ...m,
                { id: id(), from: 'verde', text: step.answer.text, source: step.answer.source, label: step.label, ...extras },
              ]);
            }
          },
        );
      } finally {
        setWorking(null);
        setTyping(false);
      }
    },
    [typing, settings.engine, settings.piAddress, settings.llamaToken, brain.askLocal],
  );

  // A question sent from the Result screen ("Ask Verde about this")
  const prefill = route.params?.prefill;
  useEffect(() => {
    if (prefill) {
      send(prefill);
      navigation.setParams({ prefill: undefined });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill]);

  useEffect(() => {
    listRef.current?.scrollToEnd({ animated: true });
  }, [messages, typing]);

  const engine = settings.engine;
  const footer = typing
    ? working
      ? working
      : engine === 'pi'
      ? 'Llama is writing… this takes about 15–20 seconds'
      : engine === 'phone'
        ? 'Llama 3.2 1B is writing on this phone…'
        : 'Verde is typing…'
    : engine === 'phone' && brain.llm.status !== 'ready'
      ? describeLlm(brain.llm)
      : '';

  return (
    <Screen>
      <View style={styles.header}>
        <BrandHeader title="Ask Verde" subtitle="Where does it go?" />
        <Chip
          selected
          label={ENGINE_CHIP[engine]}
          accessibilityLabel={`Answering with ${ENGINE_SPOKEN[engine]}. Tap to switch.`}
          onPress={() => update({ engine: NEXT_ENGINE[engine] })}
        />
      </View>

      <View style={{ flex: 1 }}>
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <Bubble msg={item} onOpenMap={(chip) => navigation.navigate('Map', { chip })} />
          )}
          ListFooterComponent={
            <Text
              accessibilityLiveRegion="polite"
              style={[styles.typing, { color: palette.textMuted }]}
            >
              {footer}
            </Text>
          }
        />

        <View style={styles.quickRow}>
          <Chip selected label={OPEN_MAP_LABEL} onPress={() => navigation.navigate('Map', { chip: OPEN_MAP_CHIP })} />
          <Chip label="WhatsApp chat" onPress={() => setWhatsappOpen(true)} />
        </View>

        <View style={[styles.inputRow, { borderTopColor: palette.border, backgroundColor: palette.bg }]}>
          <TextInput
            accessibilityLabel="Message Verde"
            value={input}
            onChangeText={setInput}
            onSubmitEditing={() => send(input)}
            returnKeyType="send"
            placeholder="Message Verde"
            placeholderTextColor={palette.textMuted}
            style={[
              styles.input,
              { backgroundColor: palette.surfaceAlt, color: palette.text, borderColor: palette.border },
            ]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send"
            disabled={!input.trim() || typing}
            onPress={() => send(input)}
            style={[styles.send, { backgroundColor: palette.accent, opacity: !input.trim() || typing ? 0.5 : 1 }]}
          >
            <Text style={{ color: palette.onAccent, fontSize: 20, fontWeight: '800' }}>↑</Text>
          </Pressable>
        </View>
      </View>

      <WhatsAppSheet
        visible={whatsappOpen}
        onClose={() => setWhatsappOpen(false)}
        variant="chat"
        payload={buildChatPayload(
          messages.filter((m) => m.id !== 'welcome' && !m.note).map((m) => ({ from: m.from, text: m.text })),
        )}
      />
    </Screen>
  );
}

function Bubble({ msg, onOpenMap }: { msg: Msg; onOpenMap: (chip: MapOption['chip']) => void }) {
  const { palette } = useSettings();
  const mine = msg.from === 'user';
  if (msg.note) return <Text style={[styles.note, { color: palette.textMuted }]}>{msg.text}</Text>;
  return (
    <View style={[styles.bubbleWrap, { alignItems: mine ? 'flex-end' : 'flex-start' }]}>
      <View
        style={[
          styles.bubble,
          {
            backgroundColor: mine ? palette.userBubble : palette.assistantBubble,
            borderBottomRightRadius: mine ? 4 : 18,
            borderBottomLeftRadius: mine ? 18 : 4,
          },
        ]}
      >
        {!!msg.label && (
          <Text style={{ color: palette.onAssistantBubble, fontSize: 12, fontWeight: '800', marginBottom: 4, opacity: 0.8 }}>
            {msg.label}
          </Text>
        )}
        <Text selectable style={{ color: mine ? palette.onUserBubble : palette.onAssistantBubble, fontSize: 16, lineHeight: 22 }}>
          {msg.text}
        </Text>
      </View>
      {!!msg.homeNote && <Text style={[styles.homeNote, { color: palette.textMuted }]}>{msg.homeNote}</Text>}
      {msg.map && <MapCard option={msg.map} onPress={() => onOpenMap(msg.map!.chip)} />}
      {!!msg.source && <Text style={[styles.source, { color: palette.textMuted }]}>{msg.source}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8, gap: 10, alignItems: 'flex-start' },
  list: { paddingHorizontal: 16, paddingVertical: 12, gap: 10 },
  bubbleWrap: { gap: 4 },
  bubble: { maxWidth: '86%', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10 },
  source: { fontSize: 11, marginHorizontal: 6, maxWidth: '86%' },
  note: { fontSize: 13, marginHorizontal: 6, maxWidth: '86%', fontStyle: 'italic' },
  homeNote: { fontSize: 13, marginHorizontal: 6, maxWidth: '86%' },
  typing: { fontSize: 13, marginLeft: 8, marginTop: 4 },
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingBottom: 8 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  input: {
    flex: 1,
    minHeight: 48,
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 16,
    fontSize: 16,
  },
  send: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
});
