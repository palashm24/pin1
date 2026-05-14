import { useState, useEffect, useCallback } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, RefreshControl, Alert } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { C } from '../../src/theme';
import api from '../../src/api';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeInDown } from 'react-native-reanimated';

type Req = any;

export default function Feed() {
  const router = useRouter();
  const [tab, setTab] = useState<'incoming' | 'mine' | 'active'>('incoming');
  const [items, setItems] = useState<Req[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const map: any = { incoming: '/requests/inbox', mine: '/requests/my', active: '/requests/active' };
      const { data } = await api.get(map[tab]);
      setItems(data);
    } catch {} finally { setRefreshing(false); }
  }, [tab]);

  useFocusEffect(useCallback(() => { load(); const i = setInterval(load, 5000); return () => clearInterval(i); }, [load]));

  const accept = async (id: string) => {
    try {
      await api.post('/requests/accept', { request_id: id });
      router.push(`/task/${id}`);
    } catch (e: any) {
      Alert.alert('Could not accept', e?.response?.data?.detail || 'Already taken');
      load();
    }
  };

  const renderItem = ({ item, index }: { item: Req; index: number }) => {
    const age = (Date.now() - new Date(item.created_at).getTime()) / 1000;
    return (
      <Animated.View entering={FadeInDown.delay(index * 70).duration(380).springify().damping(16)}>
      <TouchableOpacity
        testID={`feed-item-${item.id}`}
        style={s.card}
        onPress={() => router.push(`/task/${item.id}`)}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={s.typeBadge}>
            <Ionicons name={item.media_type === 'video' ? 'videocam' : 'camera'} size={12} color={C.primary} />
            <Text style={s.typeText}>{item.media_type.toUpperCase()}</Text>
          </View>
          <Text style={s.status}>{item.status.toUpperCase()}</Text>
        </View>
        <Text style={s.from}>FROM <Text style={{ color: C.text }}>{item.source_username}</Text></Text>
        {item.note ? <Text style={s.note}>"{item.note}"</Text> : null}
        <View style={s.row}>
          <Text style={s.meta}><Ionicons name="flash" size={11} color={C.primary} /> +{item.reward} credits</Text>
          <Text style={s.meta}>{Math.floor(age)}s ago</Text>
        </View>
        {tab === 'incoming' && item.status === 'pending' && (
          <TouchableOpacity testID={`accept-task-button-${item.id}`} style={s.acceptBtn} onPress={() => accept(item.id)}>
            <Text style={s.acceptText}>ACCEPT TASK</Text>
          </TouchableOpacity>
        )}
      </TouchableOpacity>
      </Animated.View>
    );
  };

  return (
    <SafeAreaView style={s.container} edges={['top']}>
      <View style={{ padding: 16, paddingBottom: 0 }}>
        <Text style={s.h1}>TASKS</Text>
      </View>
      <View style={s.tabs}>
        {(['incoming', 'mine', 'active'] as const).map(t => (
          <TouchableOpacity key={t} testID={`tab-${t}`} onPress={() => setTab(t)} style={[s.tab, tab === t && s.tabActive]}>
            <Text style={[s.tabText, tab === t && s.tabTextActive]}>{t.toUpperCase()}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <FlatList
        data={items}
        keyExtractor={(i) => i.id}
        renderItem={renderItem}
        contentContainerStyle={{ padding: 16, gap: 12 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} tintColor={C.primary} />}
        ListEmptyComponent={<Text style={{ color: C.textMuted, textAlign: 'center', marginTop: 40 }}>No tasks yet</Text>}
      />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  h1: { color: C.text, fontSize: 28, fontWeight: '900', letterSpacing: -1 },
  tabs: { flexDirection: 'row', padding: 16, gap: 8 },
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: C.border },
  tabActive: { borderColor: C.primary, backgroundColor: 'rgba(204,255,0,0.1)' },
  tabText: { color: C.textMuted, fontSize: 11, fontWeight: '700', letterSpacing: 1 },
  tabTextActive: { color: C.primary },
  card: { backgroundColor: C.surface, padding: 16, borderRadius: 14, borderWidth: 1, borderColor: C.border, gap: 8 },
  typeBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(204,255,0,0.1)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  typeText: { color: C.primary, fontWeight: '800', fontSize: 10, letterSpacing: 1 },
  status: { color: C.textMuted, fontSize: 10, letterSpacing: 1.5 },
  from: { color: C.textMuted, letterSpacing: 1, fontSize: 11, fontWeight: '700', marginTop: 4 },
  note: { color: C.text, fontStyle: 'italic', fontSize: 14 },
  row: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  meta: { color: C.textMuted, fontSize: 12 },
  acceptBtn: { backgroundColor: C.primary, padding: 12, borderRadius: 999, alignItems: 'center', marginTop: 8 },
  acceptText: { color: '#FFFFFF', fontWeight: '900', letterSpacing: 1 },
});
