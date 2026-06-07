import { useEffect, useState, useCallback } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, ActivityIndicator, RefreshControl } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { C } from '../../src/theme';
import api from '../../src/api';
import SpotCard from '../../src/SpotCard';
import { SpotPost } from '../../src/spot';

export default function SpotCluster() {
  const { lat, lng, label } = useLocalSearchParams<{ lat: string; lng: string; label?: string }>();
  const router = useRouter();
  const [posts, setPosts] = useState<SpotPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!lat || !lng) return;
    try {
      const { data } = await api.get(`/spot/cluster?lat=${lat}&lng=${lng}`);
      setPosts(data);
    } catch {} finally { setLoading(false); setRefreshing(false); }
  }, [lat, lng]);

  useEffect(() => { load(); }, [load]);

  const onChange = (updated: SpotPost) => {
    setPosts(prev => prev.map(p => (p.id === updated.id ? updated : p)));
  };

  const hotCount = posts.filter(p => p.is_hot).length;

  return (
    <SafeAreaView style={s.container} edges={['top']}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} style={s.backBtn}>
          <Ionicons name="chevron-back" size={24} color={C.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={s.label}>SPOT TIMELINE</Text>
          <Text style={s.title} numberOfLines={1}>{label || `${parseFloat(lat || '0').toFixed(4)}, ${parseFloat(lng || '0').toFixed(4)}`}</Text>
        </View>
        {hotCount > 0 && (
          <View style={s.liveBadge}>
            <View style={s.liveDot} />
            <Text style={s.liveText}>{hotCount} LIVE</Text>
          </View>
        )}
      </View>

      {loading ? (
        <View style={s.center}><ActivityIndicator color={C.primary} /></View>
      ) : (
        <FlatList
          data={posts}
          keyExtractor={(p) => p.id}
          renderItem={({ item }) => <SpotCard post={item} onChange={onChange} />}
          contentContainerStyle={{ padding: 14, paddingBottom: 32 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={C.primary} />}
          ListEmptyComponent={
            <View style={s.empty}>
              <Ionicons name="time-outline" size={36} color={C.textDim} />
              <Text style={s.emptyText}>No live posts here right now</Text>
              <Text style={s.emptySub}>Posts vanish after 24h — check back later</Text>
            </View>
          }
          ListHeaderComponent={
            <View style={s.summary}>
              <Text style={s.summaryNum}>{posts.length}</Text>
              <Text style={s.summaryLabel}>posts at this spot in the last 24h</Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderBottomWidth: 1, borderBottomColor: C.border },
  backBtn: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: C.surface, borderWidth: 1, borderColor: C.border },
  label: { color: C.primary, fontSize: 10, letterSpacing: 2, fontWeight: '900' },
  title: { color: C.text, fontSize: 16, fontWeight: '900', marginTop: 2 },
  liveBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#DC2626', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#FFFFFF' },
  liveText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', padding: 60, gap: 8 },
  emptyText: { color: C.text, fontSize: 14, fontWeight: '700', marginTop: 8 },
  emptySub: { color: C.textMuted, fontSize: 12, textAlign: 'center' },
  summary: { padding: 14, marginBottom: 8, alignItems: 'center' },
  summaryNum: { color: C.primary, fontSize: 32, fontWeight: '900', letterSpacing: -1 },
  summaryLabel: { color: C.textMuted, fontSize: 11, letterSpacing: 1, marginTop: 2 },
});
