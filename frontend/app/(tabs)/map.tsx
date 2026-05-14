import { useEffect, useState, useCallback } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import * as Location from 'expo-location';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../src/auth';
import { C } from '../../src/theme';
import api from '../../src/api';
import LiveLensMap from '../../src/LiveLensMap';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function MapScreen() {
  const { user, refresh } = useAuth();
  const router = useRouter();
  const [region, setRegion] = useState({ latitude: 19.076, longitude: 72.8777, latitudeDelta: 0.003, longitudeDelta: 0.003 });
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null);
  const [permGranted, setPermGranted] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') return;
        setPermGranted(true);
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        setRegion({ latitude: pos.coords.latitude, longitude: pos.coords.longitude, latitudeDelta: 0.003, longitudeDelta: 0.003 });
        setPin({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        await api.post('/user/location', { lat: pos.coords.latitude, lng: pos.coords.longitude });
      } catch {}
    })();
  }, []);

  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  const onRequest = () => {
    if (!pin) { Alert.alert('Pick a spot', 'Tap on map to place pin'); return; }
    router.push({ pathname: '/request-create', params: { lat: String(pin.lat), lng: String(pin.lng) } });
  };

  return (
    <SafeAreaView style={s.container} edges={['top']}>
      <View style={s.header}>
        <View>
          <Text style={s.label}>RADAR · ACTIVE</Text>
          <Text style={s.username} testID="map-username">{user?.username}</Text>
        </View>
        <View style={s.credits} testID="map-credits-pill">
          <Ionicons name="flash" size={14} color={C.primary} />
          <Text style={s.creditsText}>{user?.credits ?? 0}</Text>
        </View>
      </View>

      <LiveLensMap
        style={s.map}
        region={region}
        pin={pin}
        onRegionChange={setRegion}
        onPress={(lat, lng) => setPin({ lat, lng })}
        showsUser={permGranted}
      />

      <View style={s.footer}>
        <Text style={s.hint}>{pin ? 'Tap map to move pin · 50m radius' : 'Tap anywhere on map'}</Text>
        <TouchableOpacity testID="request-cta-button" style={s.cta} onPress={onRequest}>
          <Ionicons name="camera" size={20} color="#FFFFFF" />
          <Text style={s.ctaText}>REQUEST LIVE CAPTURE</Text>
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
  map: { flex: 1 },
  footer: { padding: 16, backgroundColor: C.bg, borderTopWidth: 1, borderTopColor: C.border },
  hint: { color: C.textMuted, fontSize: 11, letterSpacing: 1, marginBottom: 12, textAlign: 'center' },
  cta: { backgroundColor: C.primary, padding: 16, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  ctaText: { color: '#FFFFFF', fontWeight: '900', letterSpacing: 1 },
});
