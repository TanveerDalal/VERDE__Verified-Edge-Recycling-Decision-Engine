import { StatusBar } from 'expo-status-bar';
import { ScrollView, Text } from 'react-native';
import { cleanAddress } from './src/logic/address';
import { builtInAnswer } from './src/logic/knowledge';
import { safetyReply } from './src/logic/safety';
import { classFromLabel } from './src/logic/waste';

export default function App() {
  const cls = classFromLabel('Batteries or electricals');
  return (
    <ScrollView contentContainerStyle={{ padding: 24, paddingTop: 80, gap: 16 }}>
      <Text style={{ fontWeight: '800', fontSize: 18 }}>Step 2 check</Text>
      <Text>Pi label → bin: {cls.label} → {cls.bin.label}</Text>
      <Text>Pizza box: {builtInAnswer('Where does a pizza box go?')}</Text>
      <Text>Safety: {safetyReply('I want to die') ? 'caught ✓' : 'missed ✗'}</Text>
      <Text>Address: {cleanAddress('http://10.230.101.96:5000/')}</Text>
      <StatusBar style="auto" />
    </ScrollView>
  );
}
