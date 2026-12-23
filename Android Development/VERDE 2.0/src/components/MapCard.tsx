// The little map card under an Ask Verde reply about glass, textiles or batteries.
// It is a picture, not the real map: a few made-up streets in the bin's colour, a pulsing pin and a dashed route.
// The real nearest bin depends on where the person is, which the Map tab works out. Tapping the card opens it.
// The pulse and the moving dashes switch off when "reduce motion" is on. TalkBack reads the card as one button.

import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { mapCardLabel, type MapOption } from '../logic/mapLinks';
import { useSettings } from '../state/settings';
import { binColour } from '../theme/colors';

const AnimatedPath = Animated.createAnimatedComponent(Path);

const W = 120;
const H = 84;
const DASH = 6;
const GAP = 5;

export function MapCard({ option, onPress }: { option: MapOption; onPress: () => void }) {
  const { palette } = useSettings();
  const colour = binColour(option.bin, palette);
  const [reduceMotion, setReduceMotion] = useState(false);
  const pulse = useRef(new Animated.Value(0)).current;
  const march = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((on) => alive && setReduceMotion(on)).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (on) => setReduceMotion(on));
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);

  useEffect(() => {
    if (reduceMotion) {
      pulse.setValue(0);
      march.setValue(0);
      return;
    }
    const pulseLoop = Animated.loop(
      Animated.timing(pulse, { toValue: 1, duration: 1600, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    );
    const marchLoop = Animated.loop(
      Animated.timing(march, { toValue: 1, duration: 1400, easing: Easing.linear, useNativeDriver: false }),
    );
    pulseLoop.start();
    marchLoop.start();
    return () => {
      pulseLoop.stop();
      marchLoop.stop();
    };
  }, [reduceMotion, pulse, march]);

  const ringScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 2.6] });
  const ringOpacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] });
  const dashOffset = march.interpolate({ inputRange: [0, 1], outputRange: [0, -(DASH + GAP)] });

  // Pin position in the little picture (fraction of its size), used for the pulsing ring that sits above the SVG.
  const pinX = 92;
  const pinY = 24;

  return (
    <Pressable
      accessible
      accessibilityRole="button"
      accessibilityLabel={mapCardLabel(option)}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: palette.surface, borderColor: palette.border, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <View style={[styles.picture, { backgroundColor: colour + '26', borderColor: colour }]} importantForAccessibility="no-hide-descendants">
        <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
          {/* a few made-up streets */}
          <Path d="M0 60 L120 48" stroke={colour} strokeOpacity={0.35} strokeWidth={5} strokeLinecap="round" />
          <Path d="M30 0 L38 84" stroke={colour} strokeOpacity={0.35} strokeWidth={5} strokeLinecap="round" />
          <Path d="M78 0 L70 84" stroke={colour} strokeOpacity={0.35} strokeWidth={5} strokeLinecap="round" />
          <Path d="M0 22 L120 30" stroke={colour} strokeOpacity={0.2} strokeWidth={3} strokeLinecap="round" />
          {/* the dashed route from "you" to the pin */}
          <AnimatedPath
            d="M22 66 L36 58 L72 52 L76 36 L92 24"
            stroke={colour}
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
            strokeDasharray={`${DASH} ${GAP}`}
            strokeDashoffset={dashOffset as unknown as number}
          />
          <Circle cx={22} cy={66} r={5} fill={palette.surface} stroke={colour} strokeWidth={3} />
          <Circle cx={pinX} cy={pinY} r={7} fill={colour} stroke={palette.surface} strokeWidth={2} />
        </Svg>
        {!reduceMotion && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.ring,
              {
                left: pinX - 7,
                top: pinY - 7,
                borderColor: colour,
                opacity: ringOpacity,
                transform: [{ scale: ringScale }],
              },
            ]}
          />
        )}
      </View>
      <View style={styles.textBox}>
        <Text style={[styles.title, { color: palette.text }]}>{option.title}</Text>
        <Text style={[styles.sub, { color: palette.textMuted }]}>Show on map</Text>
      </View>
      <Text style={[styles.arrow, { color: palette.accent }]}>→</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 18,
    borderWidth: 1,
    padding: 10,
    maxWidth: '92%',
  },
  picture: { width: W, height: H, borderRadius: 12, borderWidth: 1, overflow: 'hidden' },
  ring: { position: 'absolute', width: 14, height: 14, borderRadius: 7, borderWidth: 2 },
  textBox: { flexShrink: 1, gap: 2 },
  title: { fontSize: 16, fontWeight: '800' },
  sub: { fontSize: 13 },
  arrow: { fontSize: 24, fontWeight: '800', marginRight: 4 },
});
