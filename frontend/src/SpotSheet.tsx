import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator, Image, RefreshControl, Pressable, FlatList } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { useSharedValue, useAnimatedStyle, withSpring, withRepeat, withSequence, withTiming, Easing } from 'react-native-reanimated';
import { C } from './theme';
import api from './api';
import SpotCard from './SpotCard';
import { SpotPost, timeAgo, timeUntilVanish } from './spot';

const SHEET_PEEK = 120;     // collapsed height (header + carousel peek)
const SHEET_FULL_RATIO = 0.78;  // expanded height as ratio of screen height

/**
 * Bottom sheet living on the Radar/Map. Two states:
 *  - Collapsed (peek): shows "What's Live Now" horizontal carousel + summary
 *  - Expanded: full-screen feed of all spots
 */
export default function SpotSheet({
  containerHeight,
  myLat, myLng,
  onSpotOpen,
}: {
  containerHeight: number;
  myLat: number | null;
  myLng: number | null;
  onSpotOpen: (lat: number, lng: number, label?: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [liveNow, setLiveNow] = useState<SpotPost[]>([]);
  const [feed, setFeed] = useState<SpotPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<'nearby' | 'global'>('nearby');

  const peekHeight = Math.min(SHEET_PEEK, containerHeight * 0.25);
  const fullHeight = Math.max(280, containerHeight * SHEET_FULL_RATIO);
  const translateY = useSharedValue(fullHeight - peekHeight);
  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: withSpring(translateY.value, { damping: 22, stiffness: 180 }) }],
  }));

  useEffect(() => {
    translateY.value = expanded ? 0 : fullHeight - peekHeight;
  }, [expanded, fullHeight, peekHeight]);

  const load = useCallback(async () => {
    try {
      if (myLat == null || myLng == null) {
        // No location → global trending only
        const { data } = await api.get(`/spot/trending?limit=30`);
        setFeed(data); setLiveNow([]);
      } else {
        const [liveRes, feedRes] = await Promise.all([
          api.get(`/spot/live-now?lat=${myLat}&lng=${myLng}&limit=10`),
          api.get(`/spot/trending?limit=30`),
        ]);
        setLiveNow(liveRes.data);
        setFeed(feedRes.data);
      }
    } catch {} finally { setLoading(false); setRefreshing(false); }
  }, [myLat, myLng]);

  useEffect(() => { load(); }, [load]);
  // Auto-refresh every 30s for "live" feel
  useEffect(() => {
    const i = setInterval(load, 30000);
    return () => clearInterval(i);
  }, [load]);

  const onCardChange = (updated: SpotPost) => {
    setFeed(prev => prev.map(p => (p.id === updated.id ? updated : p)));
    setLiveNow(prev => prev.map(p => (p.id === updated.id ? updated : p)));
  };

  return (
    <Animated.View pointerEvents="box-none" style={[styles.wrapper, { height: fullHeight }, sheetStyle]}>
      {/* Drag handle / header — tap to toggle */}
      <Pressable onPress={() => setExpanded(e => !e)} style={styles.handleArea} testID="spot-sheet-toggle">
        <View style={styles.handle} />
        <View style={styles.headerRow}>
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {liveNow.length > 0 && <LivePulse />}
            <Text style={styles.title}>
              {liveNow.length > 0 ? `${liveNow.length} LIVE NOW` : 'SPOT FEED'}
            </Text>
            <Text style={styles.sub}>·  {feed.length} in last 24h</Text>
          </View>
          <Ionicons name={expanded ? 'chevron-down' : 'chevron-up'} size={20} color={C.textMuted} />
        </View>
      </Pressable>

      {/* What's Live Now — horizontal carousel (always visible) */}
      {liveNow.length > 0 && (
        <FlatList
          horizontal
          data={liveNow}
          keyExtractor={(p) => p.id}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.carouselContent}
          renderItem={({ item }) => (
            <TouchableOpacity
              activeOpacity={0.85}
              style={styles.liveTile}
              onPress={() => onSpotOpen(item.lat, item.lng, item.location_name)}
              testID={`live-tile-${item.id}`}
            >
              {item.media_type === 'photo' && item.media_base64 ? (
                <Image source={{ uri: item.media_base64 }} style={styles.liveTileImg} />
              ) : (
                <View style={[styles.liveTileImg, { backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }]}>
                  <Ionicons name="videocam" size={20} color="#FFFFFF" />
                </View>
              )}
              <View style={styles.liveTileBadge}>
                <View style={styles.liveTileDot} />
                <Text style={styles.liveTileBadgeText}>LIVE</Text>
              </View>
              <View style={styles.liveTileFooter}>
                <Text style={styles.liveTileTime}>{timeAgo(item.created_at)}</Text>
                <Text style={styles.liveTileTTL}>· {timeUntilVanish(item.expires_at)}</Text>
              </View>
            </TouchableOpacity>
          )}
        />
      )}

      {/* Tabs visible only when expanded */}
      {expanded && (
        <>
          <View style={styles.tabsRow}>
            <TouchableOpacity onPress={() => setTab('nearby')} style={[styles.tab, tab === 'nearby' && styles.tabActive]} testID="spot-tab-nearby">
              <Text style={[styles.tabText, tab === 'nearby' && styles.tabTextActive]}>📍 NEARBY · LIVE</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setTab('global')} style={[styles.tab, tab === 'global' && styles.tabActive]} testID="spot-tab-global">
              <Text style={[styles.tabText, tab === 'global' && styles.tabTextActive]}>🌍 TRENDING</Text>
            </TouchableOpacity>
          </View>

          {tab === 'global' && (
            <Text style={styles.tabHint}>Real moments from anywhere on Earth · last 24h</Text>
          )}

          {loading ? (
            <View style={styles.center}><ActivityIndicator color={C.primary} /></View>
          ) : (
            <ScrollView
              contentContainerStyle={{ padding: 14, paddingBottom: 60 }}
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={C.primary} />}
            >
              {tab === 'nearby' ? (
                liveNow.length === 0 ? (
                  <Empty title="Nothing live nearby" hint="Pull down to refresh, or check Trending to see what's happening worldwide." />
                ) : liveNow.map(p => (
                  <SpotCard key={p.id} post={p} onChange={onCardChange} onPress={() => onSpotOpen(p.lat, p.lng, p.location_name)} />
                ))
              ) : (
                feed.length === 0 ? (
                  <Empty title="The world is quiet — for now" hint="As more people share moments, this feed becomes a live window into the real world. Be one of the first to publish!" />
                ) : feed.map(p => (
                  <SpotCard key={p.id} post={p} onChange={onCardChange} onPress={() => onSpotOpen(p.lat, p.lng, p.location_name)} />
                ))
              )}
            </ScrollView>
          )}
        </>
      )}
    </Animated.View>
  );
}

function LivePulse() {
  const scale = useSharedValue(1);
  useEffect(() => {
    scale.value = withRepeat(withSequence(
      withTiming(1.4, { duration: 700, easing: Easing.inOut(Easing.ease) }),
      withTiming(1, { duration: 700, easing: Easing.inOut(Easing.ease) }),
    ), -1, false);
  }, []);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <View style={{ width: 10, height: 10, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={[{ position: 'absolute', width: 10, height: 10, borderRadius: 5, backgroundColor: 'rgba(220,38,38,0.35)' }, a]} />
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: '#DC2626' }} />
    </View>
  );
}

function Empty({ title, hint }: { title: string; hint?: string }) {
  return (
    <View style={{ alignItems: 'center', padding: 40, gap: 8 }}>
      <Ionicons name="time-outline" size={32} color={C.textDim} />
      <Text style={{ color: C.text, fontSize: 14, fontWeight: '700' }}>{title}</Text>
      {hint && <Text style={{ color: C.textMuted, fontSize: 12, textAlign: 'center' }}>{hint}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 0, right: 0, bottom: 0,
    backgroundColor: C.bg,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    borderColor: C.border,
    boxShadow: '0px -4px 12px rgba(0, 0, 0, 0.12)',
    elevation: 12,
  },
  handleArea: { paddingTop: 8, paddingBottom: 6 },
  handle: { alignSelf: 'center', width: 44, height: 5, borderRadius: 999, backgroundColor: C.border },
  headerRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 10 },
  title: { color: C.text, fontWeight: '900', fontSize: 13, letterSpacing: 1.5 },
  sub: { color: C.textMuted, fontSize: 11, fontWeight: '700' },

  carouselContent: { paddingHorizontal: 14, paddingVertical: 12, gap: 10 },
  liveTile: {
    width: 110, height: 132,
    backgroundColor: '#000', borderRadius: 14, overflow: 'hidden',
    marginRight: 10,
    borderWidth: 1.5, borderColor: '#DC2626',
  },
  liveTileImg: { width: '100%', height: 92 },
  liveTileBadge: { position: 'absolute', top: 6, left: 6, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#DC2626', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  liveTileDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#FFFFFF' },
  liveTileBadgeText: { color: '#FFFFFF', fontSize: 8, fontWeight: '900', letterSpacing: 1 },
  liveTileFooter: { padding: 6, flexDirection: 'row', alignItems: 'center', gap: 3 },
  liveTileTime: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
  liveTileTTL: { color: 'rgba(255,255,255,0.6)', fontSize: 9 },

  tabsRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingBottom: 4 },
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface },
  tabHint: { color: C.textMuted, fontSize: 11, fontStyle: 'italic', paddingHorizontal: 16, paddingTop: 6, paddingBottom: 2, letterSpacing: 0.3 },
  tabActive: { borderColor: C.primary, backgroundColor: C.primarySoft },
  tabText: { color: C.textMuted, fontSize: 10, fontWeight: '900', letterSpacing: 1.5 },
  tabTextActive: { color: C.primary },

  center: { padding: 40, alignItems: 'center' },
});
