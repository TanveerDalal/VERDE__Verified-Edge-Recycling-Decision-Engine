// My devices (SCRUM-43), Add my device (SCRUM-44) and a device's own page. No hardware exists yet, so nothing here
// pretends a device is online: a device that was added shows "not connected yet". The controls page
// (bin mode, Come to me, Remote) is built on top of DeviceScreen next.

import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { BrandHeader } from '../components/BrandHeader';
import { Icon } from '../components/Icon';
import { Body, Button, Card, Screen } from '../components/ui';
import { findDevice, isValidCode, MAX_NAME, prettyCode, statusLine } from '../logic/devices';
import { useDevices } from '../state/devices';
import { useSettings } from '../state/settings';
import type { TabParams } from '../../App';

export function MyDevicesScreen({ navigation }: BottomTabScreenProps<TabParams, 'MyDevices'>) {
  const { palette } = useSettings();
  const { devices } = useDevices();

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.scroll}>
        <BrandHeader title="My devices" onBack={() => navigation.navigate('Profile')} backLabel="Back to Profile" />

        {devices.length === 0 ? (
          <Card>
            <Text style={[styles.title, { color: palette.text }]}>No device added yet</Text>
            <Body muted>If you have a Verde device, add it here.</Body>
          </Card>
        ) : (
          devices.map((d) => (
            <Pressable
              key={d.id}
              accessibilityRole="button"
              accessibilityLabel={`${d.name}. ${statusLine()}`}
              onPress={() => navigation.navigate('Device', { id: d.id })}
              style={({ pressed }) => [
                styles.row,
                { backgroundColor: palette.surface, borderColor: palette.border, opacity: pressed ? 0.85 : 1 },
              ]}
            >
              <Icon name="plug" size={24} color={palette.accent} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowTitle, { color: palette.text }]}>{d.name}</Text>
                <Text style={{ color: palette.textMuted, fontSize: 13, marginTop: 1 }}>{statusLine()}</Text>
              </View>
              <Icon name="next" size={20} color={palette.textMuted} />
            </Pressable>
          ))
        )}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add my device"
          onPress={() => navigation.navigate('AddDevice')}
          style={({ pressed }) => [
            styles.row,
            { backgroundColor: palette.accentSoft, borderColor: palette.accent, opacity: pressed ? 0.85 : 1 },
          ]}
        >
          <Icon name="plug" size={24} color={palette.accent} />
          <Text style={[styles.rowTitle, { color: palette.text, flex: 1 }]}>Add my device</Text>
          <Icon name="next" size={20} color={palette.textMuted} />
        </Pressable>
      </ScrollView>
    </Screen>
  );
}

export function AddDeviceScreen({ navigation }: BottomTabScreenProps<TabParams, 'AddDevice'>) {
  const { palette } = useSettings();
  const { add } = useDevices();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [problem, setProblem] = useState('');

  function submit() {
    const result = add(code, name);
    if (result.ok) {
      setCode('');
      setName('');
      setProblem('');
      navigation.navigate('MyDevices');
      return;
    }
    setProblem(
      result.reason === 'invalid-code'
        ? 'That code is not the right length. Check it against the box and try again.'
        : result.reason === 'duplicate'
          ? 'This device is already on your list.'
          : 'You have added as many devices as this phone can keep. Remove one first.',
    );
  }

  const input = [styles.input, { backgroundColor: palette.surfaceAlt, color: palette.text, borderColor: palette.border }];
  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <BrandHeader title="Add my device" onBack={() => navigation.navigate('MyDevices')} backLabel="Back to My devices" />
        <Text style={[styles.title, { color: palette.text }]}>Type the code</Text>
        <Body muted>It is on the box and on the device.</Body>
        <TextInput
          accessibilityLabel="Device code"
          value={code}
          onChangeText={(t) => {
            setCode(t);
            setProblem('');
          }}
          placeholder="ABCD-1234"
          placeholderTextColor={palette.textMuted}
          autoCapitalize="characters"
          autoCorrect={false}
          style={input}
        />
        {code.trim() && isValidCode(code) ? (
          <Text style={{ color: palette.textMuted, fontSize: 13 }}>Code: {prettyCode(code)}</Text>
        ) : null}
        <Text style={{ color: palette.textMuted, fontSize: 13, fontWeight: '700' }}>NAME (OPTIONAL)</Text>
        <TextInput
          accessibilityLabel="Device name"
          value={name}
          onChangeText={setName}
          placeholder="Kitchen bin"
          placeholderTextColor={palette.textMuted}
          maxLength={MAX_NAME}
          style={input}
        />
        {problem ? (
          <Text accessibilityLiveRegion="polite" style={{ color: palette.danger, fontSize: 14 }}>
            {problem}
          </Text>
        ) : null}
        <Button label="Add device" onPress={submit} disabled={!code.trim()} />
        <Body muted>Once added, the device button shows on Home.</Body>
        <Text style={{ color: palette.textMuted, fontSize: 12 }}>
          Scanning the QR code comes in a later update. There is no device to connect to yet, so adding one only saves it on this phone.
        </Text>
      </ScrollView>
    </Screen>
  );
}

export function DeviceScreen({ navigation, route }: BottomTabScreenProps<TabParams, 'Device'>) {
  const { palette } = useSettings();
  const { devices, remove } = useDevices();
  const device = findDevice(devices, route.params?.id);

  function confirmRemove() {
    if (!device) return;
    Alert.alert('Remove this device?', `${device.name} will be taken off this phone's list. You can add it again with its code.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          remove(device.id);
          navigation.navigate('MyDevices');
        },
      },
    ]);
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.scroll}>
        <BrandHeader
          title={device ? device.name : 'Device'}
          onBack={() => navigation.navigate('MyDevices')}
          backLabel="Back to My devices"
        />
        {device ? (
          <>
            <Card>
              <Text style={{ color: palette.textMuted, fontSize: 11, fontWeight: '700' }}>NOT CONNECTED YET</Text>
              <Text style={[styles.title, { color: palette.text }]}>{device.name}</Text>
              <Body muted>Code {prettyCode(device.code)}</Body>
              <Body muted>The controls appear here once the device can connect.</Body>
            </Card>
            <Button label="Remove this device" kind="secondary" onPress={confirmRemove} />
          </>
        ) : (
          <Card>
            <Text style={[styles.title, { color: palette.text }]}>This device is not on this phone</Text>
            <Body muted>It may have been removed.</Body>
            <View style={{ marginTop: 12 }}>
              <Button label="Back to My devices" onPress={() => navigation.navigate('MyDevices')} />
            </View>
          </Card>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 20, gap: 14, paddingBottom: 40 },
  title: { fontSize: 18, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, borderWidth: 1, padding: 14 },
  rowTitle: { fontSize: 16, fontWeight: '800' },
  input: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
});
