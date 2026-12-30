// Home's map card: a small, fixed picture of the Cambridge map (the same map and pins as the Map tab, but you can't
// drag it) with the nearest recycling point underneath, when the Map already knows where you are. Tapping it opens the
// Map tab. Real data only: no spot set means pins and a "Find nearest" button, never made-up distances.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { getMapData } from '../logic/cambridgeMap';
import type { LatLon } from '../logic/geo';
import { insideBox } from '../logic/locationFlow';
import { mapCardText, pinsForCard } from '../logic/homeCards';
import { binMatchesChip, type MapData } from '../logic/mapData';
import { CREDIT } from '../logic/mapText';
import { fitView } from '../logic/mapView';
import { nearestBins, pathCoordinates, shortestPath, snapToGraph } from '../logic/routing';
import { MapCanvas, type MapMode, type RouteLine } from '../map/MapCanvas';
import { MAX_ZOOM, MIN_ZOOM, START_CENTRE, START_ZOOM } from '../map/config';
import { useSettings } from '../state/settings';
import { Icon } from './Icon';
import { Card } from './ui';

const MAP_HEIGHT = 170;
const PINS_SHOWN = 30;
const TILE_ERRORS_BEFORE_LINES = 4;
const NOOP = () => {};

export function HomeMapCard({ spot: savedSpot, onOpen }: { spot: LatLon | null; onOpen: (go: boolean) => void }) {
  const { palette } = useSettings();
  const [data, setData] = useState<MapData | null>(null);
  const [mode, setMode] = useState<MapMode>('map');
  const [size, setSize] = useState({ width: 0, height: 0 });
  const tileErrors = useRef(0);

  // The map data is big. Read it just after Home has first appeared, so opening the app isn't held up by it.
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        setData(getMapData());
      } catch {
        // no map data in this build: the card keeps its plain placeholder
      }
    }, 400);
    return () => clearTimeout(timer);
  }, []);

  // A saved spot only counts if it is inside the map area we have (checked once the map data is read).
  const spot = useMemo(() => (savedSpot && data && insideBox(savedSpot, data.box) ? savedSpot : null), [savedSpot, data]);

  const found = useMemo(() => {
    if (!data || !spot) return null;
    const snap = snapToGraph(data.graph, spot.lat, spot.lon);
    if (!snap) return null;
    const hit = nearestBins(data.graph, snap.node, data.bins, (b) => binMatchesChip(b, 'recycling'), 1, snap.metres)[0];
    if (!hit) return null;
    const bin = data.bins[hit.index];
    const path = shortestPath(data.graph, snap.node, bin.node, true);
    return { bin, metres: hit.metres, path };
  }, [data, spot]);

  const route: RouteLine | null = useMemo(() => {
    if (!data || !spot || !found?.path) return null;
    const line = pathCoordinates(data.graph, found.path.nodes);
    if (line.length === 0) return null;
    return { line, legs: [[spot, line[0]], [line[line.length - 1], { lat: found.bin.lat, lon: found.bin.lon }]] };
  }, [data, spot, found]);

  const view = useMemo(() => {
    if (spot && found && size.width > 0) {
      return fitView([spot, { lat: found.bin.lat, lon: found.bin.lon }], size.width, size.height, 44, MIN_ZOOM, MAX_ZOOM);
    }
    if (spot) return { lat: spot.lat, lon: spot.lon, zoom: 16 };
    return { lat: START_CENTRE.lat, lon: START_CENTRE.lon, zoom: START_ZOOM };
  }, [spot, found, size.width, size.height]);

  const pins = useMemo(() => {
    if (!data) return [];
    const recycling = data.bins.filter((b) => binMatchesChip(b, 'recycling'));
    const shown = pinsForCard(recycling, { lat: view.lat, lon: view.lon }, PINS_SHOWN);
    return found && !shown.some((b) => b.id === found.bin.id) ? [...shown, found.bin] : shown;
  }, [data, view.lat, view.lon, found]);

  const text = mapCardText(found ? { bin: found.bin, metres: found.metres } : null);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${text.heading}. ${text.line}${text.detail ? ` ${text.detail}` : ''}. Opens the map.`}
      onPress={() => onOpen(false)}
    >
      <Card style={{ padding: 0, overflow: 'hidden' }}>
        <View style={{ height: MAP_HEIGHT, backgroundColor: palette.accentSoft }}>
          {data ? (
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <MapCanvas
                centre={{ lat: view.lat, lon: view.lon }}
                zoom={view.zoom}
                mode={mode}
                chip="recycling"
                graph={data.graph}
                bins={pins}
                selectedId={found?.bin.id ?? null}
                me={spot}
                route={route}
                onCentre={NOOP}
                onTapMap={NOOP}
                onPickBin={NOOP}
                onSize={(width, height) => setSize({ width, height })}
                onTileError={() => {
                  tileErrors.current += 1;
                  if (tileErrors.current === TILE_ERRORS_BEFORE_LINES) setMode('lines');
                }}
                onTileOk={() => (tileErrors.current = 0)}
              />
            </View>
          ) : (
            <View style={styles.placeholder}>
              <Icon name="pin" size={30} color={palette.accent} strokeWidth={2} />
            </View>
          )}
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="Map data copyright, OpenStreetMap contributors"
            onPress={() => Linking.openURL('https://www.openstreetmap.org/copyright')}
            style={[styles.credit, { backgroundColor: palette.surface, borderColor: palette.border }]}
          >
            <Text style={{ color: palette.textMuted, fontSize: 10 }}>{CREDIT}</Text>
          </Pressable>
        </View>
        <View style={styles.foot}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: palette.textMuted, fontSize: 11, fontWeight: '700' }}>{text.heading.toUpperCase()}</Text>
            <Text numberOfLines={2} style={[styles.line, { color: palette.text }]}>
              {text.line}
            </Text>
            {text.detail ? <Text style={{ color: palette.textMuted, fontSize: 13 }}>{text.detail}</Text> : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={found ? 'Go to the nearest recycling point' : 'Find the nearest recycling point'}
            onPress={() => onOpen(!!found)}
            style={[styles.go, { backgroundColor: palette.accent }]}
          >
            <Text style={{ color: palette.onAccent, fontWeight: '800' }}>{text.button}</Text>
          </Pressable>
        </View>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  placeholder: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  credit: { position: 'absolute', left: 8, bottom: 8, borderRadius: 8, borderWidth: 1, paddingHorizontal: 6, paddingVertical: 2 },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  line: { fontSize: 16, fontWeight: '800', marginTop: 2 },
  go: { borderRadius: 12, paddingHorizontal: 18, paddingVertical: 10 },
});
