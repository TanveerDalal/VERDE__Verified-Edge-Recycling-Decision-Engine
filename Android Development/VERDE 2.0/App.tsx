import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DefaultTheme, NavigationContainer, Theme } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import React, { useMemo } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { TabBar } from './src/components/TabBar';
import { PhoneBrainProvider } from './src/phone/PhoneBrain';
import { AskScreen } from './src/screens/AskScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { LocalScanProvider } from './src/scan/LocalScan';
import { BinDaysScreen, MapScreen } from './src/screens/PlaceholderScreens';
import { ScanScreen } from './src/screens/ScanScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { SettingsProvider, useSettings } from './src/state/settings';
import { useRelayDefault } from './src/state/useRelayDefault';

// Home, Map, Bin days and Me are the four tabs in the bottom bar. Scan and Ask are opened from Home (they are
// screens in the same navigator, but the bar doesn't list them and keeps Home lit).
export type TabParams = {
  Home: undefined;
  Scan: undefined;
  Ask: { prefill?: string } | undefined;
  Map: undefined;
  BinDays: undefined;
  Me: undefined;
};

const Tab = createBottomTabNavigator<TabParams>();

function Shell() {
  const { palette, loaded } = useSettings();
  useRelayDefault();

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
        initialRouteName="Home"
        backBehavior="firstRoute"
        tabBar={(props) => <TabBar {...props} />}
        screenOptions={{ headerShown: false }}
      >
        <Tab.Screen name="Home" component={HomeScreen} />
        <Tab.Screen name="Scan" component={ScanScreen} />
        <Tab.Screen name="Ask" component={AskScreen} />
        <Tab.Screen name="Map" component={MapScreen} />
        <Tab.Screen name="BinDays" component={BinDaysScreen} />
        <Tab.Screen name="Me" component={SettingsScreen} />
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