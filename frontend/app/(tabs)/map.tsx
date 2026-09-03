import { useEffect, useState, useCallback, useRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Alert, TextInput, FlatList, ActivityIndicator, Linking } from 'react-native';
import * as Location from 'expo-location';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../src/auth';
import { C } from '../../src/theme';
import api from '../../src/api';
import LiveLensMap, { type Bounty } from '../../src/LiveLensMap';
import { SafeAreaView } from 'react-native-safe-area-context';
import { triggerLocalBountyAlert } from '../../src/push';
import SpotSheet from '../../src/SpotSheet';
import type { SpotCluster } from '../../src/spot';
import AlertSheet from '../../src/AlertSheet';
import type { CommunityAlert } from '../../src/alerts';
import { syncBountyGeofences, getBackgroundLocationStatus } from '../../src/backgroundGeofence';

// Haversine distance in meters (small-scale approximation accurate enough <10km).
function distM(aLat: number, aLng: number, bLat: number, bLng: number) {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const lat1 = toRad(aLat);
  const lat2 = toRad(bLat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

type PlaceResult = { display_name: string; lat: string; lon: string };

export default function MapScreen() {
  const { user, refresh, isGuest } = useAuth();
  const { t } = useTranslation();
  const router = useRouter();
  const [region, setRegion] = useState({ latitude: 19.076, longitude: 72.8777, latitudeDelta: 0.003, longitudeDelta: 0.003 });
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null);
  const [permGranted, setPermGranted] = useState(false);
  const [bounties, setBounties] = useState<Bounty[]>([]);
  const [spots, setSpots] = useState<SpotCluster[]>([]);
  const [alerts, setAlerts] = useState<CommunityAlert[]>([]);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [mapHeight, setMapHeight] = useState(0);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [searching, setSearching] = useState(false);

  const search = async (q: string) => {
    if (q.trim().length < 3) { setResults([]); return; }
    setSearching(true);
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=6&q=${encodeURIComponent(q.trim())}`, {
        headers: { 'User-Agent': 'pin1-app/1.0' }
      });
      const data: PlaceResult[] = await res.json();
      setResults(data);
    } catch {} finally { setSearching(false); }
  };

  // Debounced auto-search as user types
  useEffect(() => {
    const t = setTimeout(() => search(query), 400);
    return () => clearTimeout(t);
  }, [query]);

  const pickPlace = (p: PlaceResult) => {
    const lat = parseFloat(p.lat); const lng = parseFloat(p.lon);
    setRegion({ latitude: lat, longitude: lng, latitudeDelta: 0.003, longitudeDelta: 0.003 });
    setPin({ lat, lng });
    setResults([]);
    setQuery(p.display_name.split(',')[0]);
  };

  // Track latest known device position separately from the draggable pin
  const [myPos, setMyPos] = useState<{ lat: number; lng: number } | null>(null);
  const [locState, setLocState] = useState<'checking' | 'granted' | 'denied' | 'blocked'>('checking');
  const watchSubRef = useRef<Location.LocationSubscription | null>(null);

  const startWatching = useCallback(async () => {
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    setRegion({ latitude: p.lat, longitude: p.lng, latitudeDelta: 0.003, longitudeDelta: 0.003 });
    setPin(p);
    setMyPos(p);
    await api.post('/user/location', p);

    // Foreground geofence watcher: each significant movement pings backend
    // (triggers server-side push) and the effect below also checks local
    // proximity for in-app notifications.
    watchSubRef.current = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.Balanced, distanceInterval: 25, timeInterval: 15000 },
      (loc) => {
        const np = { lat: loc.coords.latitude, lng: loc.coords.longitude };
        setMyPos(np);
        api.post('/user/location', np).catch(() => {});
      }
    );
  }, []);

  // Checks current permission state first (never blind-requests), then only
  // prompts the OS dialog if the user hasn't been asked / denied before.
  // Handles denied (can retry) vs permanently blocked (must use Settings)
  // per the app's permission-handling contract.
  const requestLocation = useCallback(async () => {
    setLocState('checking');
    try {
      let { status, canAskAgain } = await Location.getForegroundPermissionsAsync();
      if (status !== 'granted' && canAskAgain) {
        const res = await Location.requestForegroundPermissionsAsync();
        status = res.status;
        canAskAgain = res.canAskAgain;
      }
      if (status === 'granted') {
        setPermGranted(true);
        setLocState('granted');
        await startWatching();
      } else {
        setLocState(canAskAgain ? 'denied' : 'blocked');
      }
    } catch {
      setLocState('denied');
    }
  }, [startWatching]);

  useEffect(() => {
    requestLocation();
    return () => { watchSubRef.current?.remove(); };
    // Re-fetch fresh location whenever the logged-in identity changes (e.g.
    // sign out of one account and sign in as another in the same app session).
    // Without this, a screen that stays mounted/frozen across the auth switch
    // would keep serving the PREVIOUS user's stale position, and the new
    // user's server-side lat/lng would never update until they physically move.
  }, [requestLocation, user?.id, isGuest]);

  // Local geofence: whenever myPos or bounties change, alert for any bounty within 100m.
  useEffect(() => {
    if (!myPos || bounties.length === 0) return;
    for (const b of bounties) {
      if (distM(myPos.lat, myPos.lng, b.lat, b.lng) <= 100) {
        triggerLocalBountyAlert(b);
      }
    }
  }, [myPos, bounties]);

  useFocusEffect(useCallback(() => {
    refresh();
    const loadNearby = async () => {
      if (!pin) return;
      try {
        const [bRes, sRes, aRes] = await Promise.all([
          api.get(`/bounties/nearby?lat=${pin.lat}&lng=${pin.lng}`),
          api.get(`/spot/nearby?lat=${pin.lat}&lng=${pin.lng}`),
          api.get(`/alerts/nearby?lat=${pin.lat}&lng=${pin.lng}`),
        ]);
        setBounties(bRes.data);
        setSpots(sRes.data);
        setAlerts(aRes.data);
        // Sync background geofences to the nearest ~20 active bounties.
        // Silently no-ops if the user hasn't granted background location.
        const bgStatus = await getBackgroundLocationStatus();
        if (bgStatus === 'granted') {
          syncBountyGeofences(bRes.data, pin.lat, pin.lng).catch(() => {});
        }
      } catch {}
    };
    loadNearby();
    const i = setInterval(loadNearby, 15000);
    return () => clearInterval(i);
  }, [refresh, pin?.lat, pin?.lng]));

  const onRequest = () => {
    if (isGuest || !user) {
      Alert.alert(
        t('map.signupToRequest'),
        t('map.signupToRequestMsg'),
        [
          { text: t('map.maybeLater'), style: 'cancel' },
          { text: t('map.signUp'), onPress: () => router.replace('/(auth)/login') },
        ],
      );
      return;
    }
    if (!pin) { Alert.alert(t('map.pickSpot'), t('map.pickSpotMsg')); return; }
    router.push({ pathname: '/request-create', params: { lat: String(pin.lat), lng: String(pin.lng) } });
  };

  return (
    <SafeAreaView style={s.container} edges={['top']}>
      <View style={s.header}>
        <View>
          <Text style={s.label}>{isGuest ? t('map.guestBrowsing') : t('map.radarActive')}</Text>
          <Text style={s.username} testID="map-username">{user?.username || 'guest'}</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <TouchableOpacity
            testID="open-alerts"
            onPress={() => setAlertsOpen(true)}
            style={s.alertsPill}
          >
            <Ionicons name="megaphone" size={14} color={C.primary} />
            <Text style={s.alertsPillText}>{t('map.alerts')}</Text>
            {alerts.length > 0 && (
              <View style={s.alertsBadge}>
                <Text style={s.alertsBadgeText}>{alerts.length}</Text>
              </View>
            )}
          </TouchableOpacity>
          <View style={s.credits} testID="map-credits-pill">
            <Ionicons name="flash" size={14} color={C.primary} />
            <Text style={s.creditsText}>{(user as any)?.promo_balance ?? 0}</Text>
          </View>
        </View>
      </View>

      {(locState === 'denied' || locState === 'blocked') && (
        <View style={s.locBanner} testID="location-permission-banner">
          <Ionicons name="location-outline" size={16} color={C.textMuted} />
          <Text style={s.locBannerText}>{t('map.locationBanner')}</Text>
          {locState === 'blocked' ? (
            <TouchableOpacity testID="open-settings-btn" style={s.locBannerBtn} onPress={() => Linking.openSettings()}>
              <Text style={s.locBannerBtnText}>{t('map.openSettings')}</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity testID="retry-location-btn" style={s.locBannerBtn} onPress={requestLocation}>
              <Text style={s.locBannerBtnText}>{t('common.tryAgain')}</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      <View style={{ flex: 1 }} onLayout={(e) => setMapHeight(e.nativeEvent.layout.height)}>
        <LiveLensMap
          style={s.map}
          region={region}
          pin={pin}
          bounties={bounties}
          spots={spots}
          alerts={alerts}
          onRegionChange={setRegion}
          onPress={(lat, lng) => setPin({ lat, lng })}
          onBountyPress={(b) => router.push(`/task/${b.id}`)}
          onSpotPress={(c) => router.push({ pathname: '/spot/cluster', params: { lat: String(c.anchor_lat), lng: String(c.anchor_lng), label: c.location_name || '' } })}
          onAlertPress={() => setAlertsOpen(true)}
          showsUser={permGranted}
        />

        {/* Search bar — positioned relative to the MAP area (not the screen),
            so it always sits below the header regardless of notch/inset size */}
        <View style={s.searchBar}>
          <Ionicons name="search" size={18} color={C.textMuted} />
          <TextInput
            testID="map-search-input"
            value={query}
            onChangeText={setQuery}
            placeholder={t('map.searchPlaceholder')}
            placeholderTextColor={C.textDim}
            style={s.searchInput}
            returnKeyType="search"
          />
          {searching && <ActivityIndicator color={C.primary} size="small" />}
          {!searching && query.length > 0 && (
            <TouchableOpacity onPress={() => { setQuery(''); setResults([]); }}>
              <Ionicons name="close-circle" size={18} color={C.textMuted} />
            </TouchableOpacity>
          )}
        </View>
        {results.length > 0 && (
          <View style={s.results}>
            <FlatList
              data={results}
              keyExtractor={(r, i) => `${r.lat}-${r.lon}-${i}`}
              keyboardShouldPersistTaps="handled"
              renderItem={({ item }) => (
                <TouchableOpacity testID={`place-result-${item.lat}`} style={s.resultRow} onPress={() => pickPlace(item)}>
                  <Ionicons name="location" size={16} color={C.primary} />
                  <Text style={s.resultText} numberOfLines={2}>{item.display_name}</Text>
                </TouchableOpacity>
              )}
            />
          </View>
        )}

        {/* Spot Feed bottom sheet — lives on the map */}
        <SpotSheet
          containerHeight={mapHeight}
          myLat={pin?.lat ?? null}
          myLng={pin?.lng ?? null}
          onSpotOpen={(lat, lng, label) => router.push({ pathname: '/spot/cluster', params: { lat: String(lat), lng: String(lng), label: label || '' } })}
        />

        {/* Community alerts sheet — opens via the ALERTS pill in header */}
        <AlertSheet
          visible={alertsOpen}
          onClose={() => setAlertsOpen(false)}
          lat={pin?.lat ?? null}
          lng={pin?.lng ?? null}
          onAlertsLoaded={setAlerts}
        />
      </View>

      <View style={s.footer}>
        <Text style={s.hint}>{pin ? t('map.hintMove') : t('map.hintTap')}</Text>
        <TouchableOpacity testID="request-cta-button" style={s.cta} onPress={onRequest}>
          <Ionicons name="camera" size={20} color="#FFFFFF" />
          <Text style={s.ctaText}>{t('map.requestCta')}</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, paddingTop: 4 },
  label: { color: C.primary, fontSize: 10, letterSpacing: 2, fontWeight: '800' },
  username: { color: C.text, fontSize: 18, fontWeight: '900', marginTop: 2 },
  credits: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, gap: 6 },
  creditsText: { color: C.primary, fontWeight: '900', letterSpacing: 0.5 },
  alertsPill: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, gap: 5 },
  alertsPillText: { color: C.primary, fontWeight: '900', letterSpacing: 1, fontSize: 11 },
  alertsBadge: { backgroundColor: C.primary, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center', marginLeft: 2 },
  alertsBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900' },
  locBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginBottom: 8, padding: 10, backgroundColor: C.surface, borderRadius: 12, borderWidth: 1, borderColor: C.border },
  locBannerText: { flex: 1, color: C.textMuted, fontSize: 11, lineHeight: 15 },
  locBannerBtn: { backgroundColor: C.primary, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  locBannerBtnText: { color: '#FFFFFF', fontSize: 11, fontWeight: '900', letterSpacing: 0.5 },
  map: { flex: 1 },
  searchBar: { position: 'absolute', top: 72, left: 16, right: 16, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FFFFFF', paddingHorizontal: 14, paddingVertical: 12, borderRadius: 14, boxShadow: '0px 2px 8px rgba(0, 0, 0, 0.08)', elevation: 4, borderWidth: 1, borderColor: C.border },
  searchInput: { flex: 1, color: C.text, fontSize: 14 },
  results: { position: 'absolute', top: 130, left: 16, right: 16, backgroundColor: '#FFFFFF', borderRadius: 14, maxHeight: 280, borderWidth: 1, borderColor: C.border, boxShadow: '0px 2px 8px rgba(0, 0, 0, 0.08)', elevation: 6 },
  resultRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderBottomWidth: 1, borderBottomColor: C.border },
  resultText: { color: C.text, fontSize: 13, flex: 1 },
  footer: { padding: 16, backgroundColor: C.bg, borderTopWidth: 1, borderTopColor: C.border },
  hint: { color: C.textMuted, fontSize: 11, letterSpacing: 1, marginBottom: 12, textAlign: 'center' },
  cta: { backgroundColor: C.primary, padding: 16, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  ctaText: { color: '#FFFFFF', fontWeight: '900', letterSpacing: 1 },
});
