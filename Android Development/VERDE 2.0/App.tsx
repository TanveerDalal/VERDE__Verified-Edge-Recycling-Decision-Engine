import { StatusBar } from 'expo-status-bar';
import { Pressable, Text, View } from 'react-native';
import { SettingsProvider, ThemeMode, useSettings } from './src/state/settings';
import { binColour } from './src/theme/colors';

function ThemeTest() {
  const { settings, palette, update, loaded } = useSettings();
  if (!loaded) return null;

  const modes: ThemeMode[] = ['system', 'light', 'dark'];
  return (
    <View style={{ flex: 1, backgroundColor: palette.bg, padding: 24, paddingTop: 90, gap: 16 }}>
      <StatusBar style={palette.isDark ? 'light' : 'dark'} />
      <Text style={{ color: palette.text, fontSize: 24, fontWeight: '800' }}>Step 3 check</Text>
      <Text style={{ color: palette.textMuted }}>
        Theme setting: {settings.themeMode} (showing {palette.isDark ? 'dark' : 'light'})
      </Text>

      <View style={{ flexDirection: 'row', gap: 8 }}>
        {modes.map((m) => (
          <Pressable
            key={m}
            onPress={() => update({ themeMode: m })}
            style={{
              paddingVertical: 12,
              paddingHorizontal: 18,
              borderRadius: 20,
              borderWidth: 1,
              borderColor: settings.themeMode === m ? palette.accent : palette.border,
              backgroundColor: settings.themeMode === m ? palette.accentSoft : palette.surfaceAlt,
            }}
          >
            <Text style={{ color: palette.text, fontWeight: '700' }}>{m}</Text>
          </Pressable>
        ))}
      </View>

      <View style={{ backgroundColor: palette.surface, borderColor: palette.border, borderWidth: 1, borderRadius: 20, padding: 16, gap: 10 }}>
        <Text style={{ color: palette.text, fontWeight: '700' }}>Bin colours</Text>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {(['recycling', 'glass', 'food', 'special', 'textile', 'general'] as const).map((b) => (
            <View key={b} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: binColour(b, palette) }} />
          ))}
        </View>
      </View>
    </View>
  );
}

export default function App() {
  return (
    <SettingsProvider>
      <ThemeTest />
    </SettingsProvider>
  );
}
