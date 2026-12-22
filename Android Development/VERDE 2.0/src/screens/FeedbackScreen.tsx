// "Give us some feedback": a short note about the app. Saved on this phone for now. Sending it to the team comes
// with the VERDE upload.

import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { useIsFocused } from '@react-navigation/native';
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { BrandHeader } from '../components/BrandHeader';
import { Body, Button, Card, Screen } from '../components/ui';
import { useHistory } from '../state/history';
import { useSettings } from '../state/settings';
import type { TabParams } from '../../App';

type Props = BottomTabScreenProps<TabParams, 'Feedback'>;

export function FeedbackScreen({ navigation }: Props) {
  const { palette } = useSettings();
  const { addFeedbackNote } = useHistory();
  const isFocused = useIsFocused();
  const [text, setText] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!isFocused) {
      setText('');
      setSaved(false);
    }
  }, [isFocused]);

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <BrandHeader
          title="Feedback"
          subtitle="Help us make VERDE better"
          onBack={() => navigation.navigate('Profile')}
          backLabel="Back to Profile"
        />
        {saved ? (
          <Card style={{ borderColor: palette.accent }}>
            <Text accessibilityLiveRegion="polite" style={[styles.title, { color: palette.text }]}>
              Saved. Thank you.
            </Text>
            <Body muted>Your note is kept on this phone for now. It will reach the VERDE team once the upload is switched on.</Body>
            <View style={{ marginTop: 12 }}>
              <Button label="Back to Profile" onPress={() => navigation.navigate('Profile')} />
            </View>
          </Card>
        ) : (
          <>
            <Body muted>What works, what doesn't, what would you add?</Body>
            <TextInput
              accessibilityLabel="Your feedback"
              value={text}
              onChangeText={setText}
              placeholder="Type here"
              placeholderTextColor={palette.textMuted}
              multiline
              style={[styles.input, { backgroundColor: palette.surfaceAlt, color: palette.text, borderColor: palette.border }]}
            />
            <Button
              label="Save feedback"
              disabled={!text.trim()}
              onPress={() => {
                addFeedbackNote(text);
                setSaved(true);
              }}
            />
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 20, gap: 12, paddingBottom: 40 },
  title: { fontSize: 16, fontWeight: '800', marginBottom: 6 },
  input: { minHeight: 140, borderRadius: 14, borderWidth: 1, paddingHorizontal: 14, paddingTop: 12, fontSize: 16, textAlignVertical: 'top' },
});
