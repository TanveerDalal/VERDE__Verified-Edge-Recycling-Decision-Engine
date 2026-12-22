import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DefaultTheme, NavigationContainer, Theme } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import React, { useMemo } from 'react';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PhoneBrainProvider } from './src/phone/PhoneBrain';
import { AskScreen } from './src/screens/AskScreen';
import { LocalScanProvider } from './src/scan/LocalScan';
import { ScanScreen } from './src/screens/ScanScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { SettingsProvider, useSettings } from './src/state/settings';

export type TabParams = {
  Scan: undefined;
  Ask: { prefill?: string } | undefined;
  Settings: undefined;
};

const Tab = createBottomTabNavigator<TabParams>();

const ICONS: Record<keyof TabParams, string> = { Scan: '📷', Ask: '💬', Settings: '⚙️' };

function Shell() {
  const { palette, loaded } = useSettings();

  const navTheme = useMemo<Theme>(
    () => ({
      ...DefaultTheme,
      dark: palette.isDark,
      colors: {
        ...DefaultTheme.colors,
        primary: palette.accent,
        background: palette.bg,
        card: palette.surface,
        text: palette.text,
        border: palette.border,
        notification: palette.accent,
      },
    }),
    [palette],
  );

  if (!loaded) return null; // wait for the saved theme so it doesn't flash

  return (
    <NavigationContainer theme={navTheme}>
      <StatusBar style={palette.isDark ? 'light' : 'dark'} />
      <Tab.Navigator
        screenOptions={({ route }) => ({
          headerShown: false,
          tabBarActiveTintColor: palette.accent,
          tabBarInactiveTintColor: palette.textMuted,
          tabBarStyle: { backgroundColor: palette.surface, borderTopColor: palette.border, height: 64, paddingBottom: 8 },
          tabBarLabelStyle: { fontSize: 12, fontWeight: '700' },
          tabBarIcon: () => <Text style={{ fontSize: 20 }}>{ICONS[route.name]}</Text>,
        })}
      >
        <Tab.Screen name="Scan" component={ScanScreen} />
        <Tab.Screen name="Ask" component={AskScreen} />
        <Tab.Screen name="Settings" component={SettingsScreen} />
      </Tab.Navigator>
    </NavigationContainer>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <SettingsProvider>
        <PhoneBrainProvider>
          <LocalScanProvider>
            <Shell />
          </LocalScanProvider>
        </PhoneBrainProvider>
      </SettingsProvider>
    </SafeAreaProvider>
  );
}