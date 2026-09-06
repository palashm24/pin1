import { useCallback, useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, TextInput, ActivityIndicator, Alert, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import ScreenHeader from '../../src/ScreenHeader';
import { C } from '../../src/theme';
import api from '../../src/api';
import { useAuth } from '../../src/auth';

type Filter = 'pending' | 'approved' | 'denied' | 'all';

const STATUS_LABEL: Record<string, string> = {
  rejected: 'REQUESTER REJECTED',
  rejected_safety: 'AI SAFETY BLOCK',
  rejected_quality: 'AI QUALITY BLOCK',
};

function AppealCard({ item, onResolved }: { item: any; onResolved: () => void }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'approve' | 'deny' | null>(null);
  const appeal = item.appeal || {};

  const resolve = async (decision: 'approve' | 'deny') => {
    setBusy(decision);
    try {
      await api.post(`/admin/appeals/${item.id}/resolve`, { decision, note: note.trim() });
      onResolved();
    } catch (e: any) {
      Alert.alert('Failed', e?.response?.data?.detail || 'Try again');
    } finally { setBusy(null); }
  };

  return (
    <View style={s.card}>
      <View style={s.row}>
        <View style={s.badge}><Text style={s.badgeText}>{STATUS_LABEL[item.status] || item.status?.toUpperCase()}</Text></View>
        <Text style={s.reward}>{item.reward} CR</Text>
      </View>
      <Text style={s.parties}>Requester: <Text style={s.bold}>{item.source_username}</Text> · Agent: <Text style={s.bold}>{item.accepted_by_username}</Text></Text>
      {item.reject_reason ? <Text style={s.detail}>Reject reason: “{item.reject_reason}”</Text> : null}
      {item.moderation?.reason ? <Text style={s.detail}>AI flagged: “{item.moderation.reason}”</Text> : null}
      <View style={s.appealQuote}>
        <Ionicons name="megaphone-outline" size={14} color={C.primary} />
        <Text style={s.appealText}>“{appeal.reason}”</Text>
      </View>

      {appeal.status === 'pending' ? (
        <>
          <TextInput
            testID={`admin-note-${item.id}`}
            value={note}
            onChangeText={setNote}
            placeholder="Optional note to the agent…"
            placeholderTextColor={C.textDim}
            style={s.noteInput}
            multiline
          />
          <View style={s.actions}>
            <TouchableOpacity testID={`admin-deny-${item.id}`} style={s.denyBtn} onPress={() => resolve('deny')} disabled={!!busy}>
              {busy === 'deny' ? <ActivityIndicator color={C.danger} size="small" /> : <Text style={s.denyText}>DENY</Text>}
            </TouchableOpacity>
            <TouchableOpacity testID={`admin-approve-${item.id}`} style={s.approveBtn} onPress={() => resolve('approve')} disabled={!!busy}>
              {busy === 'approve' ? <ActivityIndicator color="#FFFFFF" size="small" /> : <Text style={s.approveText}>APPROVE</Text>}
            </TouchableOpacity>
          </View>
        </>
      ) : (
        <View style={[s.resolvedTag, appeal.status === 'approved' ? s.resolvedApproved : s.resolvedDenied]}>
          <Text style={[s.resolvedText, { color: appeal.status === 'approved' ? C.primary : C.danger }]}>
            {appeal.status?.toUpperCase()}{appeal.admin_note ? ` · ${appeal.admin_note}` : ''}
          </Text>
        </View>
      )}
    </View>
  );
}

export default function AdminAppeals() {
  const { user } = useAuth();
  const [filter, setFilter] = useState<Filter>('pending');
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (f: Filter) => {
    try {
      const { data } = await api.get('/admin/appeals', { params: { status: f } });
      setItems(data);
    } catch {
      setItems([]);
    } finally { setLoading(false); setRefreshing(false); }
  }, []);

  useFocusEffect(useCallback(() => { setLoading(true); load(filter); }, [filter, load]));

  if (!user?.is_admin) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['bottom']}>
        <ScreenHeader title="Appeal Review" />
        <View style={s.center}>
          <Ionicons name="lock-closed-outline" size={32} color={C.textMuted} />
          <Text style={s.muted}>Admin access required.</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['bottom']}>
      <ScreenHeader title="Appeal Review" subtitle="Receiver disputes — manual resolution" />
      <View style={s.tabs}>
        {(['pending', 'approved', 'denied', 'all'] as Filter[]).map(f => (
          <TouchableOpacity key={f} testID={`admin-filter-${f}`} onPress={() => setFilter(f)} style={[s.tab, filter === f && s.tabActive]}>
            <Text style={[s.tabText, filter === f && s.tabTextActive]}>{f.toUpperCase()}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {loading ? (
        <View style={s.center}><ActivityIndicator color={C.primary} /></View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(i) => i.id}
          contentContainerStyle={{ padding: 16, gap: 12 }}
          renderItem={({ item }) => <AppealCard item={item} onResolved={() => load(filter)} />}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(filter); }} tintColor={C.primary} />}
          ListEmptyComponent={<Text style={[s.muted, { textAlign: 'center', marginTop: 40 }]}>No {filter !== 'all' ? filter : ''} appeals.</Text>}
        />
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  muted: { color: C.textMuted, fontSize: 13 },
  tabs: { flexDirection: 'row', padding: 16, paddingBottom: 8, gap: 8 },
  tab: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: C.border },
  tabActive: { borderColor: C.primary, backgroundColor: C.primarySoft },
  tabText: { color: C.textMuted, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  tabTextActive: { color: C.primary },
  card: { backgroundColor: C.surface, padding: 16, borderRadius: 14, borderWidth: 1, borderColor: C.border, gap: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  badge: { backgroundColor: C.dangerSoft, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  badgeText: { color: C.danger, fontWeight: '800', fontSize: 10, letterSpacing: 0.5 },
  reward: { color: C.text, fontWeight: '900', fontSize: 13 },
  parties: { color: C.textMuted, fontSize: 12 },
  bold: { color: C.text, fontWeight: '700' },
  detail: { color: C.textMuted, fontSize: 12, fontStyle: 'italic' },
  appealQuote: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, padding: 10, backgroundColor: C.primarySoft, borderRadius: 10 },
  appealText: { color: C.text, fontSize: 13, flex: 1 },
  noteInput: { borderWidth: 1, borderColor: C.border, borderRadius: 10, padding: 10, color: C.text, minHeight: 40, backgroundColor: '#FFFFFF' },
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  denyBtn: { flex: 1, padding: 12, borderRadius: 999, borderWidth: 1, borderColor: C.danger, alignItems: 'center' },
  denyText: { color: C.danger, fontWeight: '900', fontSize: 12, letterSpacing: 1 },
  approveBtn: { flex: 1, padding: 12, borderRadius: 999, backgroundColor: C.primary, alignItems: 'center' },
  approveText: { color: '#FFFFFF', fontWeight: '900', fontSize: 12, letterSpacing: 1 },
  resolvedTag: { padding: 10, borderRadius: 10, alignItems: 'center' },
  resolvedApproved: { backgroundColor: C.primarySoft },
  resolvedDenied: { backgroundColor: C.dangerSoft },
  resolvedText: { fontWeight: '800', fontSize: 12 },
});
