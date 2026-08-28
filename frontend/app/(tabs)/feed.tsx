import { useState, useEffect, useCallback, useRef } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, RefreshControl, Alert, Pressable } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { C } from '../../src/theme';
import api from '../../src/api';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeInDown, FadeIn } from 'react-native-reanimated';

type Req = any;

const MAX_CONCURRENT = 3;

export default function Feed() {
  const router = useRouter();
  const { t } = useTranslation();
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
      Alert.alert(t('feed.couldNotAccept'), e?.response?.data?.detail || t('feed.alreadyTaken'));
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
        <Text style={s.from}>{t('feed.from')} <Text style={{ color: C.text }}>{item.source_username}</Text></Text>
        {item.note ? <Text style={s.note}>"{item.note}"</Text> : null}
        <View style={s.row}>
          <Text style={s.meta}><Ionicons name="flash" size={11} color={C.primary} /> {t('feed.creditsShort', { n: item.reward })}</Text>
          <Text style={s.meta}>{t('feed.secondsAgo', { n: Math.floor(age) })}</Text>
        </View>
        {tab === 'incoming' && item.status === 'pending' && (
          <TouchableOpacity testID={`accept-task-button-${item.id}`} style={s.acceptBtn} onPress={() => accept(item.id)}>
            <Text style={s.acceptText}>{t('feed.acceptTask')}</Text>
          </TouchableOpacity>
        )}
      </TouchableOpacity>
      </Animated.View>
    );
  };

  return (
    <SafeAreaView style={s.container} edges={['top']}>
      <View style={{ padding: 16, paddingBottom: 0 }}>
        <Text style={s.h1}>{t('feed.title')}</Text>
      </View>
      <View style={s.tabs}>
        {(['incoming', 'mine', 'active'] as const).map(tb => (
          <TouchableOpacity key={tb} testID={`tab-${tb}`} onPress={() => setTab(tb)} style={[s.tab, tab === tb && s.tabActive]}>
            <Text style={[s.tabText, tab === tb && s.tabTextActive]}>{t(`feed.${tb}`)}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <FlatList
        data={tab === 'active' ? [] : items}
        keyExtractor={(i) => i.id}
        renderItem={renderItem}
        contentContainerStyle={{ padding: 16, gap: 12 }}
        ListHeaderComponent={tab === 'active' && items.length > 0 ? <ActiveStack items={items} onOpen={(id) => router.push(`/task/${id}`)} /> : null}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} tintColor={C.primary} />}
        ListEmptyComponent={
          tab === 'active' && items.length === 0
            ? <Text style={{ color: C.textMuted, textAlign: 'center', marginTop: 40 }}>{t('feed.noActive')}</Text>
            : tab !== 'active'
              ? <Text style={{ color: C.textMuted, textAlign: 'center', marginTop: 40 }}>{t('feed.noTasks')}</Text>
              : null
        }
      />
    </SafeAreaView>
  );
}

// -------------------- ACTIVE STACK --------------------
// Shows up to 3 concurrent accepted tasks as a swipeable stacked-card UI
// with a header showing total reward to be earned upon delivery.
function ActiveStack({ items, onOpen }: { items: Req[]; onOpen: (id: string) => void }) {
  const { t } = useTranslation();
  const stack = items.slice(0, MAX_CONCURRENT);
  const [topIdx, setTopIdx] = useState(0);
  const intervalRef = useRef<any>(null);

  // Reset top when items change length
  useEffect(() => {
    if (topIdx >= stack.length) setTopIdx(0);
  }, [stack.length, topIdx]);

  const total = stack.reduce((sum, r) => sum + (r.reward || 0), 0);
  const top = stack[topIdx];
  if (!top) return null;

  const cycle = () => setTopIdx((i) => (i + 1) % stack.length);

  return (
    <Animated.View entering={FadeIn.duration(300)} style={stk.wrap}>
      {/* Summary header */}
      <View style={stk.header}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={stk.dot} />
          <Text style={stk.headerLabel}>{t('feed.concurrent')}</Text>
        </View>
        <View style={stk.headerRight}>
          <Text style={stk.count}>{stack.length}/{MAX_CONCURRENT}</Text>
          <View style={stk.totalPill}>
            <Ionicons name="flash" size={12} color="#FFFFFF" />
            <Text style={stk.totalText}>+{total} cr</Text>
          </View>
        </View>
      </View>

      {/* Stack cards: shadows behind, top card pressable */}
      <View style={stk.stackArea}>
        {/* Render behind-cards (from bottom up to top-1) */}
        {stack.map((it, i) => {
          if (i === topIdx) return null;
          const offset = ((i - topIdx + stack.length) % stack.length); // 1 or 2
          return (
            <View
              key={it.id}
              style={[
                stk.behindCard,
                {
                  top: offset * 8,
                  marginHorizontal: offset * 6,
                  opacity: 1 - offset * 0.18,
                  zIndex: 0 - offset,
                },
              ]}
              pointerEvents="none"
            />
          );
        })}

        {/* Top card */}
        <Pressable
          key={top.id}
          testID={`active-stack-top-${top.id}`}
          onPress={() => onOpen(top.id)}
          style={({ pressed }) => [stk.topCard, pressed && { opacity: 0.92 }]}
        >
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View style={stk.miniBadge}>
              <Ionicons name={top.media_type === 'video' ? 'videocam' : 'camera'} size={12} color={C.primary} />
              <Text style={stk.miniBadgeText}>{top.media_type?.toUpperCase()}</Text>
            </View>
            <Text style={stk.indexLabel}>{topIdx + 1} / {stack.length}</Text>
          </View>
          <Text style={stk.from} numberOfLines={1}>{t('feed.from')} <Text style={{ color: C.text }}>{top.source_username}</Text></Text>
          {top.note ? <Text style={stk.note} numberOfLines={2}>"{top.note}"</Text> : null}
          <View style={stk.reward}>
            <Ionicons name="flash" size={14} color={C.primary} />
            <Text style={stk.rewardText}>{t('feed.creditsOnDelivery', { n: top.reward })}</Text>
          </View>
          <View style={stk.actions}>
            <TouchableOpacity
              testID={`active-stack-cycle`}
              onPress={cycle}
              disabled={stack.length < 2}
              style={[stk.cycleBtn, stack.length < 2 && { opacity: 0.4 }]}
            >
              <Ionicons name="albums-outline" size={14} color={C.text} />
              <Text style={stk.cycleText}>{t('feed.next')}</Text>
            </TouchableOpacity>
            <View style={stk.deliverBtn}>
              <Text style={stk.deliverText}>{t('feed.openTask')}</Text>
              <Ionicons name="arrow-forward" size={14} color="#FFFFFF" />
            </View>
          </View>
        </Pressable>
      </View>

      {/* Per-task reward chips */}
      <View style={stk.chipsRow}>
        {stack.map((it, i) => (
          <TouchableOpacity
            key={it.id}
            onPress={() => setTopIdx(i)}
            style={[stk.chip, i === topIdx && stk.chipActive]}
          >
            <Text style={[stk.chipText, i === topIdx && stk.chipTextActive]}>
              #{i + 1} · +{it.reward}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
    </Animated.View>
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

const stk = StyleSheet.create({
  wrap: { marginBottom: 16 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.primary },
  headerLabel: { color: C.text, fontWeight: '900', letterSpacing: 1.5, fontSize: 11 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  count: { color: C.textMuted, fontWeight: '800', fontSize: 11, letterSpacing: 1 },
  totalPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: C.primary, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  totalText: { color: '#FFFFFF', fontWeight: '900', fontSize: 12, letterSpacing: 0.5 },

  stackArea: { position: 'relative', minHeight: 180 },
  behindCard: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 170,
    backgroundColor: C.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.border,
  },
  topCard: {
    backgroundColor: C.surface,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: C.primary,
    padding: 16,
    gap: 8,
    boxShadow: '0px 4px 12px rgba(22, 163, 74, 0.18)',
    elevation: 6,
    zIndex: 10,
  },
  miniBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(22,163,74,0.1)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  miniBadgeText: { color: C.primary, fontWeight: '900', fontSize: 10, letterSpacing: 1 },
  indexLabel: { color: C.textMuted, fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  from: { color: C.textMuted, fontSize: 11, fontWeight: '700', letterSpacing: 1, marginTop: 2 },
  note: { color: C.text, fontStyle: 'italic', fontSize: 14 },
  reward: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  rewardText: { color: C.text, fontSize: 13, fontWeight: '700' },
  actions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 },
  cycleBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: C.border, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 },
  cycleText: { color: C.text, fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  deliverBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.primary, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  deliverText: { color: '#FFFFFF', fontSize: 11, fontWeight: '900', letterSpacing: 1 },

  chipsRow: { flexDirection: 'row', gap: 6, marginTop: 12, flexWrap: 'wrap' },
  chip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface },
  chipActive: { borderColor: C.primary, backgroundColor: 'rgba(22,163,74,0.08)' },
  chipText: { color: C.textMuted, fontSize: 11, fontWeight: '700' },
  chipTextActive: { color: C.primary },
});
