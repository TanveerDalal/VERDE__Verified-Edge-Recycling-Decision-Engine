// The map itself: map pictures (or just street lines when offline), recycling pins, your spot and the route.
// Drag to pan. Taps on the empty map are reported to the screen (that is how you say where you are, until GPS is added).
// Everything sits on one layer that is a little bigger than the screen; dragging only slides that layer, and the new
// centre is set when you let go, so panning stays smooth.

import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, Image, type LayoutChangeEvent, PanResponder, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path, Polyline } from 'react-native-svg';
import type { LatLon } from '../logic/geo';
import { streetPath } from '../logic/mapLines';
import type { Chip, MapBin, MapGraph } from '../logic/mapData';
import { binTitle, takesText } from '../logic/mapText';
import { fromScreen, type MapView, panned, tilesFor, tileUrl, toScreen } from '../logic/mapView';
import { useSettings } from '../state/settings';
import { OVERSCAN, TILE_URL, TILE_USER_AGENT } from './config';
import { pinColour } from './pinColour';

export type MapMode = 'map' | 'lines';

export interface RouteLine {
  /** Along the streets. */
  line: LatLon[];
  /** The short dashed bits: from you to the first junction, and from the last junction to the bin. */
  legs: LatLon[][];
}

interface Props {
  centre: LatLon;
  zoom: number;
  mode: MapMode;
  chip: Chip;
  graph: MapGraph;
  bins: MapBin[];
  selectedId: string | null;
  me: LatLon | null;
  route: RouteLine | null;
  onCentre: (c: LatLon) => void;
  onTapMap: (c: LatLon) => void;
  onPickBin: (id: string) => void;
  onSize: (width: number, height: number) => void;
  onTileError: () => void;
  onTileOk: () => void;
  children?: React.ReactNode;
}

export function MapCanvas(props: Props) {
  const { palette } = useSettings();
  const { centre, zoom, mode, chip, graph, bins, selectedId, me, route } = props;
  const [size, setSize] = useState({ width: 0, height: 0 });
  const drag = useRef(new Animated.ValueXY()).current;

  const view: MapView = useMemo(
    () => ({ lat: centre.lat, lon: centre.lon, zoom, width: size.width, height: size.height }),
    [centre.lat, centre.lon, zoom, size.width, size.height],
  );

  // The drag handler is made once, so it reads the latest view through a ref.
  const latest = useRef({ view, onCentre: props.onCentre });
  latest.current = { view, onCentre: props.onCentre };
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 4 || Math.abs(g.dy) > 4,
      onPanResponderMove: Animated.event([null, { dx: drag.x, dy: drag.y }], { useNativeDriver: false }),
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_e, g) => finishDrag(g.dx, g.dy),
      onPanResponderTerminate: (_e, g) => finishDrag(g.dx, g.dy),
    }),
  ).current;
  function finishDrag(dx: number, dy: number) {
    const { view: v, onCentre } = latest.current;
    if (v.width > 0) onCentre(panned(v, dx, dy));
  }
  // The new centre and the reset of the slide happen before the screen is drawn, so nothing jumps.
  useLayoutEffect(() => {
    drag.setValue({ x: 0, y: 0 });
  }, [centre.lat, centre.lon, zoom, drag]);

  function onLayout(e: LayoutChangeEvent) {
    const { width, height } = e.nativeEvent.layout;
    setSize({ width, height });
    props.onSize(width, height);
  }

  const ready = size.width > 0 && size.height > 0;
  const tiles = useMemo(() => (ready && mode === 'map' ? tilesFor(view, OVERSCAN) : []), [ready, mode, view]);
  const streets = useMemo(
    () => (ready && mode === 'lines' ? streetPath(graph, view, OVERSCAN, OVERSCAN) : ''),
    [ready, mode, graph, view],
  );

  const layerW = size.width + 2 * OVERSCAN;
  const layerH = size.height + 2 * OVERSCAN;
  const at = (p: LatLon) => {
    const s = toScreen(view, p.lat, p.lon);
    return { x: s.x + OVERSCAN, y: s.y + OVERSCAN };
  };
  const points = (list: LatLon[]) =>
    list
      .map((p) => {
        const s = at(p);
        return `${s.x.toFixed(1)},${s.y.toFixed(1)}`;
      })
      .join(' ');

  const background = mode === 'lines' ? palette.bg : palette.surfaceAlt;
  const streetWidth = zoom >= 17 ? 2.4 : zoom >= 16 ? 1.8 : 1.3;

  // Pins: the selected one is drawn last so it sits on top.
  const ordered = useMemo(() => {
    const rest = bins.filter((b) => b.id !== selectedId);
    const chosen = bins.filter((b) => b.id === selectedId);
    return [...rest, ...chosen];
  }, [bins, selectedId]);

  return (
    <View style={[styles.frame, { backgroundColor: background }]} onLayout={onLayout} {...pan.panHandlers}>
      {ready && (
        <Animated.View
          style={{ position: 'absolute', left: -OVERSCAN, top: -OVERSCAN, width: layerW, height: layerH, transform: drag.getTranslateTransform() }}
        >
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            {tiles.map((t) => (
              <Image
                key={t.key}
                source={{ uri: tileUrl(TILE_URL, t.z, t.x, t.y), headers: { 'User-Agent': TILE_USER_AGENT } }}
                style={{ position: 'absolute', left: t.left + OVERSCAN, top: t.top + OVERSCAN, width: 256, height: 256 }}
                fadeDuration={0}
                onError={props.onTileError}
                onLoad={props.onTileOk}
              />
            ))}
            {mode === 'lines' && (
              <Svg width={layerW} height={layerH}>
                <Path d={streets} stroke={palette.textMuted} strokeOpacity={0.75} strokeWidth={streetWidth} strokeLinecap="round" strokeLinejoin="round" fill="none" />
              </Svg>
            )}
          </View>

          {/* A tap on empty map says "I am here". */}
          <Pressable
            accessibilityLabel="Map"
            accessibilityHint="Tap to show where you are"
            style={StyleSheet.absoluteFill}
            onPress={(e) => props.onTapMap(fromScreen(view, e.nativeEvent.locationX - OVERSCAN, e.nativeEvent.locationY - OVERSCAN))}
          />

          {route && (
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Svg width={layerW} height={layerH}>
                {route.legs.map((leg, i) => (
                  <Polyline key={i} points={points(leg)} stroke={palette.accent} strokeWidth={3} strokeDasharray="2,6" strokeLinecap="round" fill="none" />
                ))}
                <Polyline points={points(route.line)} stroke={palette.bg} strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                <Polyline points={points(route.line)} stroke={palette.accent} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" fill="none" />
              </Svg>
            </View>
          )}

          {ordered.map((b) => {
            const s = at({ lat: b.lat, lon: b.lon });
            const selected = b.id === selectedId;
            const r = selected ? 15 : 11;
            return (
              <Pressable
                key={b.id}
                accessibilityRole="button"
                accessibilityLabel={`${binTitle(b)}. ${takesText(b)}`}
                hitSlop={8}
                onPress={() => props.onPickBin(b.id)}
                style={{
                  position: 'absolute',
                  left: s.x - r,
                  top: s.y - r,
                  width: 2 * r,
                  height: 2 * r,
                  borderRadius: r,
                  backgroundColor: pinColour(b, chip, palette),
                  borderWidth: selected ? 4 : 2,
                  borderColor: selected ? palette.text : '#FFFFFF',
                }}
              />
            );
          })}

          {me && (
            <View pointerEvents="none" style={{ position: 'absolute', left: at(me).x - 14, top: at(me).y - 14, width: 28, height: 28 }}>
              <Svg width={28} height={28}>
                <Circle cx={14} cy={14} r={13} fill="#1A73E8" fillOpacity={0.25} />
                <Circle cx={14} cy={14} r={7} fill="#1A73E8" stroke="#FFFFFF" strokeWidth={3} />
              </Svg>
            </View>
          )}
        </Animated.View>
      )}
      {props.children}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, overflow: 'hidden' },
});
