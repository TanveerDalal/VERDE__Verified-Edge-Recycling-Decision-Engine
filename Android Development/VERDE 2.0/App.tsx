import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DefaultTheme, NavigationContainer, Theme } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import React, { useMemo } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { TabBar } from './src/components/TabBar';
import { PhoneBrainProvider } from './src/phone/PhoneBrain';
import { AccountScreen } from './src/screens/AccountScreen';
import { AskScreen } from './src/screens/AskScreen';
import { FeedbackScreen } from './src/screens/FeedbackScreen';
import { HelpScreen } from './src/screens/HelpScreen';
import { HistoryScreen } from './src/screens/HistoryScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { InfoScreen } from './src/screens/InfoScreen';
import type { Chip as MapChip } from './src/logic/mapData';
import { LocalScanProvider } from './src/scan/LocalScan';
import { BinDaysScreen } from './src/screens/BinDaysScreen';
import { ExampleScreen } from './src/screens/PlaceholderScreens';
import { MapScreen } from './src/screens/MapScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { ReportScreen } from './src/screens/ReportScreen';
import { AddDeviceScreen, DeviceScreen, MyDevicesScreen } from './src/screens/DeviceScreens';
import { ScanDetailScreen } from './src/screens/ScanDetailScreen';
import { ScanScreen } from './src/screens/ScanScreen';
import { ShopScreen } from './src/screens/ShopScreen';
import { ScoreScreen } from './src/screens/ScoreScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { DevicesProvider } from './src/state/devices';
import { HistoryProvider } from './src/state/history';
import { type SettingsSection, SettingsProvider, useSettings } from './src/state/settings';

// Home, Map, Shop, Bin days and Profile are the five tabs in the bottom bar. Every other screen is in the same navigator
// but the bar doesn't list it: Scan and Ask are opened from Home (Home stays lit), and Account, Settings, History,
// Score, Help, Report, Feedback, Example and Info are opened from Profile (Profile stays lit).
export type TabParams = {
  Home: undefined;
  Scan: undefined;
  Ask: { prefill?: string } | undefined;
  Map: { chip?: MapChip; go?: boolean } | undefined;
  Shop: undefined;
  BinDays: undefined;
  Profile: undefined;
  Account: undefined;
  Settings: { section?: SettingsSection } | undefined;
  History: undefined;
  ScanDetail: { id: string };
  Score: undefined;
  Help: undefined;
  Report: undefined;
  Feedback: undefined;
  Example: { kind: 'discounts' | 'inbox' };
  Info: { kind: 'legal' | 'about' };
  MyDevices: undefined;
  AddDevice: undefined;
  Device: { id: string };
};

const Tab = createBottomTabNavigator<TabParams>();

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
        initialRouteName="Home"
        backBehavior="history"
        tabBar={(props) => <TabBar {...props} />}
        screenOptions={{ headerShown: false }}
      >
        <Tab.Screen name="Home" component={HomeScreen} />
        <Tab.Screen name="Scan" component={ScanScreen} />
        <Tab.Screen name="Ask" component={AskScreen} />
        <Tab.Screen name="Map" component={MapScreen} />
        <Tab.Screen name="Shop" component={ShopScreen} />
        <Tab.Screen name="BinDays" component={BinDaysScreen} />
        <Tab.Screen name="Profile" component={ProfileScreen} />
        <Tab.Screen name="Account" component={AccountScreen} />
        <Tab.Screen name="Settings" component={SettingsScreen} />
        <Tab.Screen name="History" component={HistoryScreen} />
        <Tab.Screen name="ScanDetail" component={ScanDetailScreen} initialParams={{ id: '' }} />
        <Tab.Screen name="Score" component={ScoreScreen} />
        <Tab.Screen name="Help" component={HelpScreen} />
        <Tab.Screen name="Report" component={ReportScreen} />
        <Tab.Screen name="Feedback" component={FeedbackScreen} />
        <Tab.Screen name="Example" component={ExampleScreen} initialParams={{ kind: 'discounts' }} />
        <Tab.Screen name="Info" component={InfoScreen} initialParams={{ kind: 'about' }} />
        <Tab.Screen name="MyDevices" component={MyDevicesScreen} />
        <Tab.Screen name="AddDevice" component={AddDeviceScreen} />
        <Tab.Screen name="Device" component={DeviceScreen} initialParams={{ id: '' }} />
      </Tab.Navigator>
    </NavigationContainer>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <SettingsProvider>
        <HistoryProvider>
          <DevicesProvider>
          <LocalScanProvider>
            <PhoneBrainProvider>
              <Shell />
            </PhoneBrainProvider>
          </LocalScanProvider>
          </DevicesProvider>
        </HistoryProvider>
      </SettingsProvider>
    </SafeAreaProvider>
  );
}