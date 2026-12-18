import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { SettingsProvider, useSettings } from './src/state/settings';

function Root() {
  const { palette, loaded } = useSettings();
  if (!loaded) return null; // wait for the saved theme so it doesn't flash
  return (
    <>
      <StatusBar style={palette.isDark ? 'light' : 'dark'} />
      <SettingsScreen />
    </>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <SettingsProvider>
        <Root />
      </SettingsProvider>
    </SafeAreaProvider>
  );
}