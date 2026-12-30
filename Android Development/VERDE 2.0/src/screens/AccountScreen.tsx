// Account: opened from the button on the Profile page. Personal information (name and email, kept on this phone
// only because VERDE has no sign-in), every setting, and the legal and about pages. Each settings line opens
// its own page (SettingsScreen) so nothing is crowded onto one screen.

import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { BrandHeader } from '../components/BrandHeader';
import { Group, GroupItem, SectionTitle } from '../components/Rows';
import { Body, Screen } from '../components/ui';
import { ADDRESS_TEXT, formatPostcode, hasAddress, isUkPostcode } from '../logic/personalAddress';
import { type Settings, type SettingsSection, useSettings } from '../state/settings';
import type { TabParams } from '../../App';
import { APP_VERSION } from './InfoScreen';

type Props = BottomTabScreenProps<TabParams, 'Account'>;

const THEME_LINE = { system: 'Follows your phone', light: 'Light', dark: 'Dark' } as const;
const ASK_LINE = { phone: 'Phone · Llama 3.2 1B', pi: 'Pi · Llama 3.1 8B', builtin: 'Built-in answers' } as const;

function whatsappLine(s: Settings): string {
  if (s.whatsappBrain === 'pi') return 'Pi · Llama 3.1 8B';
  return s.phoneStopped ? 'Phone · stopped' : 'Phone · Llama 3.2 1B';
}

export function AccountScreen({ navigation }: Props) {
  const { settings, update, palette } = useSettings();
  const [name, setName] = useState(settings.userName);
  const [email, setEmail] = useState(settings.userEmail);
  const [line1, setLine1] = useState(settings.addressLine1);
  const [line2, setLine2] = useState(settings.addressLine2);
  const [town, setTown] = useState(settings.addressTown);
  const [county, setCounty] = useState(settings.addressCounty);
  const [postcode, setPostcode] = useState(settings.addressPostcode);
  const [confirmClear, setConfirmClear] = useState(false);

  // Settings load from storage after the first render, so copy them into the inputs once.
  useEffect(() => {
    setName(settings.userName);
    setEmail(settings.userEmail);
    setLine1(settings.addressLine1);
    setLine2(settings.addressLine2);
    setTown(settings.addressTown);
    setCounty(settings.addressCounty);
    setPostcode(settings.addressPostcode);
  }, [
    settings.userName,
    settings.userEmail,
    settings.addressLine1,
    settings.addressLine2,
    settings.addressTown,
    settings.addressCounty,
    settings.addressPostcode,
  ]);

  const save = () => update({ userName: name.trim(), userEmail: email.trim() });
  const saveAddress = () => {
    const pc = formatPostcode(postcode);
    setPostcode(pc);
    update({
      addressLine1: line1.trim(),
      addressLine2: line2.trim(),
      addressTown: town.trim(),
      addressCounty: county.trim(),
      addressPostcode: pc,
    });
  };
  const clearAddress = () => {
    if (!confirmClear) return setConfirmClear(true);
    setConfirmClear(false);
    update({ addressLine1: '', addressLine2: '', addressTown: '', addressCounty: '', addressPostcode: '' });
  };
  const postcodeBad = postcode.trim() !== '' && !isUkPostcode(postcode);
  const filled = hasAddress({ line1, line2, town, county, postcode });
  const open = (section: SettingsSection) => navigation.navigate('Settings', { section });

  const input = [styles.input, { color: palette.text }];

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <BrandHeader title="Account" onBack={() => navigation.navigate('Profile')} backLabel="Back to Profile" />

        <SectionTitle>Personal information</SectionTitle>
        <Group>
          <View style={styles.field}>
            <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>Name</Text>
            <TextInput
              accessibilityLabel="Name"
              value={name}
              onChangeText={setName}
              onBlur={save}
              placeholder="Your first name"
              placeholderTextColor={palette.textMuted}
              autoCapitalize="words"
              style={input}
            />
          </View>
          <View style={styles.field}>
            <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>Email (optional)</Text>
            <TextInput
              accessibilityLabel="Email, optional"
              value={email}
              onChangeText={setEmail}
              onBlur={save}
              placeholder="Not added"
              placeholderTextColor={palette.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              style={input}
            />
          </View>
          {(
            [
              ['Address line 1', line1, setLine1, ADDRESS_TEXT.line1Hint, 'street-address', 'words'],
              ['Address line 2 (optional)', line2, setLine2, ADDRESS_TEXT.line2Hint, 'off', 'words'],
              ['Town or city', town, setTown, ADDRESS_TEXT.townHint, 'off', 'words'],
              ['County (optional)', county, setCounty, ADDRESS_TEXT.countyHint, 'off', 'words'],
            ] as const
          ).map(([label, value, setter, hint, , caps]) => (
            <View key={label} style={styles.field}>
              <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>{label}</Text>
              <TextInput
                accessibilityLabel={label}
                value={value}
                onChangeText={setter}
                onBlur={saveAddress}
                placeholder={hint}
                placeholderTextColor={palette.textMuted}
                autoCapitalize={caps}
                style={input}
              />
            </View>
          ))}
          <View style={styles.field}>
            <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>Postcode</Text>
            <TextInput
              accessibilityLabel="Postcode"
              value={postcode}
              onChangeText={setPostcode}
              onBlur={saveAddress}
              placeholder={ADDRESS_TEXT.postcodeHint}
              placeholderTextColor={palette.textMuted}
              autoCapitalize="characters"
              autoCorrect={false}
              style={input}
            />
            {postcodeBad ? (
              <Text accessibilityLiveRegion="polite" style={{ color: palette.danger, fontSize: 13, paddingBottom: 6 }}>
                {ADDRESS_TEXT.postcodeBad}
              </Text>
            ) : null}
          </View>
        </Group>
        <Body muted style={{ fontSize: 13 }}>
          VERDE has no sign-in, so your name, email and address stay on this phone. The name is used for the greeting on Profile.
        </Body>
        <Body muted style={{ fontSize: 13 }}>
          {ADDRESS_TEXT.privacy}
        </Body>
        {filled ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={confirmClear ? ADDRESS_TEXT.clearConfirm : ADDRESS_TEXT.clear}
            onPress={clearAddress}
            hitSlop={8}
          >
            <Text style={{ color: palette.danger, fontSize: 14, fontWeight: '700' }}>
              {confirmClear ? ADDRESS_TEXT.clearConfirm : ADDRESS_TEXT.clear}
            </Text>
          </Pressable>
        ) : null}

        <SectionTitle>Settings</SectionTitle>
        <Group>
          <GroupItem title="Theme" subtitle={THEME_LINE[settings.themeMode]} onPress={() => open('theme')} />
          <GroupItem
            title="Scan"
            subtitle={`${settings.cameraSource === 'phone' ? 'Phone camera' : 'Pi camera'}, ${settings.modelSource === 'phone' ? 'phone model' : 'Pi model'}`}
            onPress={() => open('scan')}
          />
          <GroupItem title="Ask Verde" subtitle={ASK_LINE[settings.engine]} onPress={() => open('ask')} />
          <GroupItem title="WhatsApp answers" subtitle={whatsappLine(settings)} onPress={() => open('whatsapp')} />
          <GroupItem title="Switchboard" subtitle={settings.switchboardAddress ? 'Connected address saved' : 'Not set yet'} onPress={() => open('switchboard')} />
          <GroupItem title="Raspberry Pi" subtitle={settings.piAddress || 'Address not set yet'} onPress={() => open('pi')} />
        </Group>

        <SectionTitle>Other</SectionTitle>
        <Group>
          <GroupItem title="Legal and privacy" onPress={() => navigation.navigate('Info', { kind: 'legal' })} />
          <GroupItem title="About VERDE" subtitle={`Version ${APP_VERSION}`} onPress={() => navigation.navigate('Info', { kind: 'about' })} />
        </Group>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 20, gap: 10, paddingBottom: 40 },
  field: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 6 },
  fieldLabel: { fontSize: 12, fontWeight: '700' },
  input: { fontSize: 16, minHeight: 40, paddingHorizontal: 0 },
});
