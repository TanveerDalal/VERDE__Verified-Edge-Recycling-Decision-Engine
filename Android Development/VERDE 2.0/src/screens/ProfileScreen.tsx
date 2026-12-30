// Profile: the greeting is the page header (no "Profile" title, the tab already says it), the Account button top
// right, three tiles and a list of rows. Scan history, Activity score, Invite friends, Help and tips,
// "Wrong answer? Tell us" and feedback are real. Discounts and Inbox are labelled examples until there is data.

import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import React from 'react';
import { Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { Icon } from '../components/Icon';
import { NavRow, Tile } from '../components/Rows';
import { Screen } from '../components/ui';
import { greeting } from '../logic/greeting';
import { computeStats } from '../logic/history';
import { useHistory } from '../state/history';
import { useSettings } from '../state/settings';
import type { TabParams } from '../../App';

type Props = BottomTabScreenProps<TabParams, 'Profile'>;

const INVITE_TEXT =
  'I use VERDE to find out which bin things go in. Point your phone at an item and it tells you what to do with it.';

export function ProfileScreen({ navigation }: Props) {
  const { settings, palette } = useSettings();
  const { scans } = useHistory();
  const hello = greeting(new Date().getHours());
  const name = settings.userName.trim();
  const stats = computeStats(scans, Date.now());

  async function invite() {
    try {
      await Share.share({ message: INVITE_TEXT });
    } catch {
      // the share sheet was closed or isn't available
    }
  }

  const scoreLine = stats.total
    ? `${stats.thisMonth} scan${stats.thisMonth === 1 ? '' : 's'} this month · ${stats.streak} day streak`
    : 'Scan an item to start your streak';

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.header}>
          <View style={{ flexShrink: 1 }}>
            {name ? <Text style={{ color: palette.textMuted, fontSize: 13 }}>{hello}</Text> : null}
            <Text accessibilityRole="header" numberOfLines={2} style={[styles.hello, { color: palette.text }]}>
              {name || hello}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Account"
            onPress={() => navigation.navigate('Account')}
            style={({ pressed }) => [
              styles.account,
              { backgroundColor: palette.surface, borderColor: palette.border, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Icon name="gear" size={18} color={palette.text} />
            <Text style={{ color: palette.text, fontSize: 14, fontWeight: '700' }}>Account</Text>
          </Pressable>
        </View>

        <NavRow icon="plug" title="My devices" subtitle="Add or control your Verde devices" onPress={() => navigation.navigate('MyDevices')} />

        <View style={styles.tiles}>
          <Tile icon="history" label="Scan history" onPress={() => navigation.navigate('History')} />
          <Tile icon="tag" label="Discounts" example onPress={() => navigation.navigate('Example', { kind: 'discounts' })} />
          <Tile icon="bell" label="Inbox" example onPress={() => navigation.navigate('Example', { kind: 'inbox' })} />
        </View>

        <NavRow icon="heart" title="Activity score" subtitle={scoreLine} onPress={() => navigation.navigate('Score')} />
        <NavRow icon="gift" title="Invite friends" subtitle="Share VERDE with someone" onPress={invite} />
        <NavRow icon="help" title="Help and tips" subtitle="How to sort, hazardous items" onPress={() => navigation.navigate('Help')} />
        <NavRow icon="flag" title="Wrong answer? Tell us" subtitle="Flag a scan that was wrong" onPress={() => navigation.navigate('Report')} />
        <NavRow icon="list" title="Give us some feedback" subtitle="Help us make VERDE better" onPress={() => navigation.navigate('Feedback')} />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 20, gap: 10, paddingBottom: 30 },
  header: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10, marginBottom: 8 },
  hello: { fontSize: 30, fontWeight: '800', letterSpacing: -0.5 },
  account: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 20, borderWidth: 1, paddingHorizontal: 14, minHeight: 40, marginTop: 4 },
  tiles: { flexDirection: 'row', gap: 10, marginBottom: 4 },
});
