// Temporary placeholder. The real chat arrives in Step 6.

import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Body, H1, Screen } from '../components/ui';
import type { TabParams } from '../../App';

type Props = BottomTabScreenProps<TabParams, 'Ask'>;

export function AskScreen({ route }: Props) {
  return (
    <Screen style={styles.pad}>
      <H1>Ask Verde</H1>
      <View style={{ height: 8 }} />
      <Body muted>The chat is coming in the next step.</Body>
      {route.params?.prefill ? <Body>Your question: {route.params.prefill}</Body> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({ pad: { padding: 20, gap: 8 } });