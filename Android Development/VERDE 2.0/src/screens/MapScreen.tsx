// Map tab: recycling points around Cambridge from OpenStreetMap, with walking distances and routes along real streets.
// You say where you are by tapping the map. In a build that includes the location module, "Use my location" works too.
// Data (c) OpenStreetMap contributors.

import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { BrandHeader } from '../components/BrandHeader';
import { Body, Button, Card, Screen } from '../components/ui';
import { Icon } from '../components/Icon';
import { distanceMetres, formatDistance, type LatLon, walkText } from '../logic/geo';
import { getMapData } from '../logic/cambridgeMap';
import { type Chip as ChipId, type MapBin, type MapData } from '../logic/mapData';
import { buttonText, isFiltered, matchesFilter } from '../logic/mapFilters';
import { fitView, clampZoom } from '../logic/mapView';
import {
  accessText,
  batteryNote,
  binTitle,
  CREDIT,
  hoursText,
  reportUrl,
  SET_SPOT_HINT,
  sourceText,
  takesText,
} from '../logic/mapText';
import { describeBenchmark, routeBenchmark } from '../logic/routeBenchmark';
import { nearestBins, pathCoordinates, shortestPath, snapToGraph } from '../logic/routing';
import { afterAsk, firstStep, judgePosition, LOCATION_TEXT } from '../logic/locationFlow';
import { askPermission, currentPosition, locationAvailable, locationIsPretend, permissionNow } from '../map/location';
import { MapFilterPanel } from '../map/MapFilterPanel';
import { MapCanvas, type MapMode, type RouteLine } from '../map/MapCanvas';
import { loadLastSpot, saveLastSpot } from '../map/lastSpot';
import { MAX_ZOOM, MIN_ZOOM, START_CENTRE, START_ZOOM } from '../map/config';
import { pinColour } from '../map/pinColour';
import { useSettings } from '../state/settings';
import type { TabParams } from '../../App';

/** How many map pictures can fail in a row before we switch to the offline street lines. */
const TILE_ERRORS_BEFORE_LINES = 4;
/** A tapped spot further than this from any street we have is probably not on the map. */
const MAX_SNAP_METRES = 400;

export function MapScreen({ route, navigation }: BottomTabScreenProps<TabParams, 'Map'>) {
  const { palette } = useSettings();
  const loaded = useMemo<{ data: MapData } | { error: string }>(() => {
    try {
      return { data: getMapData() };
    } catch (e) {
      return { error: e instanceof Error ? e.message : 'unknown error' };
    }
  }, []);

  if ('error' in loaded) {
    return (
      <Screen>
        <View style={styles.pad}>
          <BrandHeader title="Map" subtitle="Recycling points near you" />
          <Card style={{ marginTop: 14 }}>
            <Body>The map data is not in this build of the app.</Body>
            <Body muted>{loaded.error}</Body>
          </Card>
        </View>
      </Screen>
    );
  }
  // The scan result and Ask Verde open this tab with a bin type already chosen. We use it once, then clear it,
  // so coming back to the tab later keeps whatever the person picked.
  const wantedChip = route.params?.chip;
  const wantedGo = route.params?.go;
  return (
    <MapBody
      data={loaded.data}
      palette={palette}
      wantedChip={wantedChip}
      onWantedUsed={() => navigation.setParams({ chip: undefined })}
      wantedGo={wantedGo}
      onGoUsed={() => navigation.setParams({ go: undefined })}
    />
  );
}

function MapBody({
  data,
  palette,
  wantedChip,
  onWantedUsed,
  wantedGo,
  onGoUsed,
}: {
  data: MapData;
  palette: ReturnType<typeof useSettings>['palette'];
  wantedChip?: ChipId;
  onWantedUsed: () => void;
  /** Home's "Go": once your spot is known, pick the nearest point and show the route. */
  wantedGo?: boolean;
  onGoUsed: () => void;
}) {
  const graph = data.graph;
  const [chip, setChip] = useState<ChipId>('recycling');
  const [publicOnly, setPublicOnly] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [mode, setMode] = useState<MapMode>('map');
  const [centre, setCentre] = useState<LatLon>({ lat: START_CENTRE.lat, lon: START_CENTRE.lon });
  const [zoom, setZoom] = useState(START_ZOOM);
  const [me, setMe] = useState<LatLon | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [routeOn, setRouteOn] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [explainOpen, setExplainOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  // The button only shows in a build that has the location module. Otherwise the map works by tapping, as before.
  const canLocate = useMemo(() => locationAvailable(), []);
  const size = useRef({ width: 0, height: 0 });
  const tileErrors = useRef(0);

  // Development builds only: once, a little after the screen opens, race A* against Dijkstra on 100 bin-to-bin trips
  // and print the totals in the Metro window. These are the numbers for the project report.
  useEffect(() => {
    if (!__DEV__) return;
    const timer = setTimeout(() => {
      const result = routeBenchmark(graph, data.bins.map((b) => b.node), 100, () => performance.now());
      console.log(describeBenchmark(result));
    }, 2000);
    return () => clearTimeout(timer);
  }, [graph, data.bins]);

  useEffect(() => {
    if (!wantedChip) return;
    setChip(wantedChip);
    setPublicOnly(false);
    setRouteOn(false);
    setSelectedId(null);
    setNotice(null);
    onWantedUsed();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantedChip]);

  // The spot you set last time comes back, and each new spot is kept, so Home can show the nearest recycling point.
  const [spotChecked, setSpotChecked] = useState(false);
  const meNow = useRef<LatLon | null>(null);
  meNow.current = me;
  useEffect(() => {
    let alive = true;
    loadLastSpot(data.box).then((p) => {
      if (!alive) return;
      if (p && meNow.current === null) {
        setMe(p);
        setCentre(p);
      }
      setSpotChecked(true);
    });
    return () => {
      alive = false;
    };
  }, [data.box]);
  useEffect(() => {
    if (me) saveLastSpot(me);
  }, [me]);

  const shown = useMemo(() => data.bins.filter((b) => matchesFilter(b, chip, publicOnly)), [data.bins, chip, publicOnly]);
  const selected: MapBin | null = useMemo(() => shown.find((b) => b.id === selectedId) ?? null, [shown, selectedId]);

  const meSnap = useMemo(() => (me ? snapToGraph(graph, me.lat, me.lon) : null), [graph, me]);

  const nearest = useMemo(() => {
    if (!meSnap) return [];
    return nearestBins(graph, meSnap.node, data.bins, (b) => matchesFilter(b, chip, publicOnly), 3, meSnap.metres);
  }, [graph, data.bins, chip, publicOnly, meSnap]);

  // Walking distance and route to the chosen bin. In development builds it also logs how long A* and Dijkstra took.
  const info = useMemo(() => {
    if (!selected || !meSnap) return null;
    const t0 = performance.now();
    const astar = shortestPath(graph, meSnap.node, selected.node, true);
    const t1 = performance.now();
    if (__DEV__) {
      const dijkstra = shortestPath(graph, meSnap.node, selected.node, false);
      const t2 = performance.now();
      console.log(
        `[map] A*: ${(t1 - t0).toFixed(2)} ms, ${astar?.expanded ?? 0} junctions looked at. Dijkstra: ${(t2 - t1).toFixed(2)} ms, ${dijkstra?.expanded ?? 0} junctions.`,
      );
    }
    return astar ? { metres: meSnap.metres + astar.metres + selected.nodeMetres, path: astar } : { metres: null, path: null };
  }, [graph, selected, meSnap]);

  const route: RouteLine | null = useMemo(() => {
    if (!routeOn || !me || !selected || !info?.path) return null;
    const line = pathCoordinates(graph, info.path.nodes);
    const first = line[0];
    const last = line[line.length - 1];
    return {
      line,
      legs: [
        [me, first],
        [last, { lat: selected.lat, lon: selected.lon }],
      ],
    };
  }, [routeOn, me, selected, info, graph]);

  function showOnMap(points: LatLon[]) {
    const { width, height } = size.current;
    if (width === 0 || points.length === 0) return;
    const f = fitView(points, width, height, 60, MIN_ZOOM, MAX_ZOOM);
    setZoom(f.zoom);
    setCentre({ lat: f.lat, lon: f.lon });
  }

  function pickBin(id: string, withRoute = false) {
    const b = data.bins.find((x) => x.id === id);
    setSelectedId(id);
    setRouteOn(withRoute);
    setNotice(null);
    if (b && withRoute && me) showOnMap([me, { lat: b.lat, lon: b.lon }]);
  }

  function pickNearest() {
    const hit = nearest[0];
    if (!hit) {
      setNotice('No recycling point of that kind found on the streets we have.');
      return;
    }
    pickBin(data.bins[hit.index].id, true);
  }

  // Home's "Go" button: wait until the saved spot has been read, then pick the nearest point with its route.
  useEffect(() => {
    if (!wantedGo || !spotChecked) return;
    if (me && nearest[0]) pickNearest();
    onGoUsed();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantedGo, spotChecked, me, nearest]);

  function chooseChip(next: ChipId) {
    setChip(next);
    setRouteOn(false);
    const stillThere = selected && matchesFilter(selected, next, publicOnly);
    if (!stillThere) setSelectedId(null);
  }

  function tapMap(p: LatLon) {
    const [south, west, north, east] = data.box;
    if (p.lat < south || p.lat > north || p.lon < west || p.lon > east) {
      setNotice('That spot is outside the Cambridge area this map covers.');
      return;
    }
    const snap = snapToGraph(graph, p.lat, p.lon);
    if (!snap || snap.metres > MAX_SNAP_METRES) {
      setNotice('That spot is a long way from any street we have. Try a spot nearer a street.');
      return;
    }
    setNotice(null);
    setMe(p);
  }

  // "Use my location": explain once, ask the phone, find the position. Tapping the map always still works.
  async function findMe() {
    if (locating) return;
    setNotice(null);
    const step = firstStep(await permissionNow());
    if (step === 'blocked') return setNotice(LOCATION_TEXT.blocked);
    if (step === 'explain') return setExplainOpen(true);
    await locateNow();
  }

  async function explainYes() {
    setExplainOpen(false);
    const after = afterAsk(await askPermission());
    if (after === 'blocked') return setNotice(LOCATION_TEXT.blocked);
    if (after === 'declined') return setNotice(LOCATION_TEXT.declined);
    await locateNow();
  }

  async function locateNow() {
    setLocating(true);
    const here = judgePosition(await currentPosition(), data.box);
    setLocating(false);
    if (here.kind === 'unavailable') return setNotice(LOCATION_TEXT.unavailable);
    if (here.kind === 'outside') return setNotice(LOCATION_TEXT.outside);
    // Test mode (development builds without the location module): say so, so nobody mistakes it for real GPS.
    setNotice(locationIsPretend() ? 'Test mode: this is a pretend spot in Cambridge city centre. This build has no real location yet.' : null);
    setMe(here.at);
    setCentre(here.at);
  }

  function moveCentre(c: LatLon) {
    const [south, west, north, east] = data.box;
    setCentre({ lat: Math.min(north, Math.max(south, c.lat)), lon: Math.min(east, Math.max(west, c.lon)) });
  }

  function tileFailed() {
    tileErrors.current += 1;
    if (tileErrors.current === TILE_ERRORS_BEFORE_LINES && mode === 'map') {
      setMode('lines');
      setNotice("Can't load the map pictures, so you're seeing street lines instead. They work offline.");
    }
  }

  const now = new Date();
  const small = (label: string, on: boolean, onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={[styles.seg, { backgroundColor: on ? palette.accent : palette.surface, borderColor: palette.border }]}
    >
      <Text style={{ color: on ? palette.onAccent : palette.text, fontWeight: '700', fontSize: 13 }}>{label}</Text>
    </Pressable>
  );

  return (
    <Screen>
      <View style={styles.pad}>
        <BrandHeader title="Map" subtitle="Recycling points near you" />
      </View>
      <View style={styles.mapWrap}>
        <MapCanvas
          centre={centre}
          zoom={zoom}
          mode={mode}
          chip={chip}
          graph={graph}
          bins={shown}
          selectedId={selected?.id ?? null}
          me={me}
          route={route}
          onCentre={moveCentre}
          onTapMap={tapMap}
          onPickBin={(id) => pickBin(id)}
          onSize={(width, height) => (size.current = { width, height })}
          onTileError={tileFailed}
          onTileOk={() => (tileErrors.current = 0)}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${buttonText(chip, publicOnly)}. Opens the filter.`}
            onPress={() => setFilterOpen(true)}
            style={[
              styles.filterBtn,
              {
                backgroundColor: isFiltered(chip, publicOnly) ? palette.accent : palette.surface,
                borderColor: isFiltered(chip, publicOnly) ? palette.accent : palette.border,
              },
            ]}
          >
            <Icon name="list" size={16} color={isFiltered(chip, publicOnly) ? palette.onAccent : palette.text} />
            <Text
              numberOfLines={1}
              style={{ color: isFiltered(chip, publicOnly) ? palette.onAccent : palette.text, fontWeight: '700', fontSize: 13, flexShrink: 1 }}
            >
              {buttonText(chip, publicOnly)}
            </Text>
          </Pressable>
          <View style={styles.modeSwitch}>
            {small('Map', mode === 'map', () => {
              tileErrors.current = 0;
              setMode('map');
            })}
            {small('Lines', mode === 'lines', () => setMode('lines'))}
          </View>
          <View style={styles.zoom}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Zoom in"
              onPress={() => setZoom((z) => clampZoom(z + 1, MIN_ZOOM, MAX_ZOOM))}
              style={[styles.zoomBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}
            >
              <Text style={{ color: palette.text, fontSize: 22, fontWeight: '700' }}>+</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Zoom out"
              onPress={() => setZoom((z) => clampZoom(z - 1, MIN_ZOOM, MAX_ZOOM))}
              style={[styles.zoomBtn, { backgroundColor: palette.surface, borderColor: palette.border }]}
            >
              <Text style={{ color: palette.text, fontSize: 22, fontWeight: '700' }}>−</Text>
            </Pressable>
          </View>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="Map data copyright, OpenStreetMap contributors"
            onPress={() => Linking.openURL('https://www.openstreetmap.org/copyright')}
            style={[styles.credit, { backgroundColor: palette.surface, borderColor: palette.border }]}
          >
            <Text style={{ color: palette.textMuted, fontSize: 11 }}>{CREDIT}</Text>
          </Pressable>
        </MapCanvas>
      </View>

      <MapFilterPanel
        visible={filterOpen}
        bins={data.bins}
        chip={chip}
        publicOnly={publicOnly}
        onChip={chooseChip}
        onPublicOnly={setPublicOnly}
        onReset={() => {
          chooseChip('recycling');
          setPublicOnly(false);
        }}
        onClose={() => setFilterOpen(false)}
      />

      <ScrollView style={styles.panel} contentContainerStyle={styles.panelContent}>
        {notice ? (
          <View style={[styles.note, { backgroundColor: palette.accentSoft, borderColor: palette.border }]}>
            <Text style={{ color: palette.text, fontSize: 13 }}>{notice}</Text>
          </View>
        ) : null}

        {explainOpen ? (
          <Card>
            <Text style={[styles.heading, { color: palette.text }]}>{LOCATION_TEXT.explainTitle}</Text>
            <Body>{LOCATION_TEXT.explainBody}</Body>
            <View style={{ height: 10 }} />
            <Button label={LOCATION_TEXT.explainYes} onPress={explainYes} />
            <View style={{ height: 8 }} />
            <Button kind="secondary" label={LOCATION_TEXT.explainNo} onPress={() => setExplainOpen(false)} />
          </Card>
        ) : null}

        {!me ? (
          <Card>
            <Body>{SET_SPOT_HINT}</Body>
            <Body muted>Then you will see the nearest recycling points and how far it is to walk.</Body>
            {canLocate && !explainOpen ? (
              <>
                <View style={{ height: 10 }} />
                <Button kind="secondary" label={LOCATION_TEXT.button} loading={locating} onPress={findMe} />
              </>
            ) : null}
          </Card>
        ) : (
          <Card>
            <Text style={[styles.heading, { color: palette.text }]}>Nearest to you</Text>
            {nearest.length === 0 ? (
              <Body muted>None of this kind found on the streets we have.</Body>
            ) : (
              nearest.map((hit) => {
                const b = data.bins[hit.index];
                return (
                  <Pressable
                    key={b.id}
                    accessibilityRole="button"
                    onPress={() => pickBin(b.id)}
                    style={[styles.row, { borderColor: palette.border }]}
                  >
                    <View style={[styles.dot, { backgroundColor: pinColour(b, chip, palette) }]} />
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={{ color: palette.text, fontWeight: '700', fontSize: 15 }}>
                        {binTitle(b)}
                      </Text>
                      <Text numberOfLines={1} style={{ color: palette.textMuted, fontSize: 13 }}>
                        {takesText(b)}
                      </Text>
                    </View>
                    <Text style={{ color: palette.text, fontSize: 13, fontWeight: '600' }}>{walkText(hit.metres)}</Text>
                  </Pressable>
                );
              })
            )}
            <View style={{ height: 10 }} />
            <Button label="Pick the nearest for me" onPress={pickNearest} />
            {canLocate && !explainOpen ? (
              <>
                <View style={{ height: 8 }} />
                <Button kind="secondary" label={LOCATION_TEXT.button} loading={locating} onPress={findMe} />
              </>
            ) : null}
          </Card>
        )}

        {selected ? (
          <Card>
            <View style={styles.cardTop}>
              <Text style={[styles.title, { color: palette.text }]}>{binTitle(selected)}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} onPress={() => { setSelectedId(null); setRouteOn(false); }}>
                <Text style={{ color: palette.textMuted, fontSize: 22 }}>×</Text>
              </Pressable>
            </View>
            <Body>{takesText(selected)}</Body>
            {me ? (
              <Body style={{ fontWeight: '700' }}>
                {info?.metres != null
                  ? walkText(info.metres)
                  : `About ${formatDistance(distanceMetres(me.lat, me.lon, selected.lat, selected.lon))} in a straight line (no walking route found)`}
              </Body>
            ) : (
              <Body muted>Tap the map to show where you are, and I will work out the walk.</Body>
            )}
            {hoursText(selected, now) ? <Body>{hoursText(selected, now)}</Body> : null}
            {accessText(selected) ? <Text style={{ color: palette.warning, fontSize: 14, fontWeight: '700' }}>{accessText(selected)}</Text> : null}
            {batteryNote(selected) ? <Text style={{ color: palette.warning, fontSize: 14 }}>{batteryNote(selected)}</Text> : null}
            <Text style={{ color: palette.textMuted, fontSize: 12 }}>{sourceText(selected)}</Text>
            <View style={{ height: 6 }} />
            <Button
              label={routeOn ? 'Hide the route' : 'Show the route'}
              disabled={!me || info?.path == null}
              onPress={() => {
                if (routeOn) setRouteOn(false);
                else {
                  setRouteOn(true);
                  if (me) showOnMap([me, { lat: selected.lat, lon: selected.lon }]);
                }
              }}
            />
            <Pressable accessibilityRole="link" onPress={() => Linking.openURL(reportUrl(selected))} style={{ paddingTop: 8 }}>
              <Text style={{ color: palette.accent, fontWeight: '700', fontSize: 14 }}>Report a missing or wrong bin</Text>
            </Pressable>
          </Card>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: 20, paddingTop: 8 },
  mapWrap: { flex: 1, minHeight: 260 },
  panel: { maxHeight: '42%' },
  panelContent: { padding: 16, gap: 12, paddingBottom: 24 },
  note: { borderRadius: 12, borderWidth: 1, padding: 10 },
  heading: { fontSize: 16, fontWeight: '800', marginBottom: 4 },
  title: { fontSize: 18, fontWeight: '800', flexShrink: 1 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth },
  dot: { width: 14, height: 14, borderRadius: 7 },
  modeSwitch: { position: 'absolute', top: 10, left: 10, flexDirection: 'row', gap: 6 },
  filterBtn: { position: 'absolute', top: 10, right: 10, maxWidth: 210, minHeight: 34, paddingHorizontal: 12, borderRadius: 17, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  seg: { minHeight: 34, paddingHorizontal: 14, borderRadius: 17, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  zoom: { position: 'absolute', right: 10, bottom: 34, gap: 8 },
  zoomBtn: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  credit: { position: 'absolute', left: 8, bottom: 8, borderRadius: 8, borderWidth: 1, paddingHorizontal: 8, paddingVertical: 3 },
});
