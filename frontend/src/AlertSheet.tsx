/**
 * AlertSheet — bottom sheet showing nearby Community Alerts.
 *
 * Pure community feature: text-only pins, no media, free to post.
 * Tap a pill to open the sheet; tap the "+ NEW ALERT" button to compose.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, FlatList, Modal, TextInput,
  ActivityIndicator, Alert, Platform, Keyboard,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { C } from './theme';
import {
  CommunityAlert, AlertCategory, AlertCategoryConfig,
  CATEGORY_COLORS, CATEGORY_FALLBACK,
  fetchAlertCategories, fetchNearbyAlerts, createAlert, voteAlert, deleteAlert,
  alertTimeAgo, alertDistanceLabel,
} from './alerts';
import { useAuth } from './auth';

const MAX_LEN = 200;

type Props = {
  lat: number | null;
  lng: number | null;
  /** Externally-driven open/close so a button on the map can toggle this sheet. */
  visible: boolean;
  onClose: () => void;
  /** Optional callback when the alert list refreshes — lets parent draw markers. */
  onAlertsLoaded?: (alerts: CommunityAlert[]) => void;
};

export default function AlertSheet({ lat, lng, visible, onClose, onAlertsLoaded }: Props) {
  const { isGuest } = useAuth();
  const [items, setItems] = useState<CommunityAlert[]>([]);
  const [loading, setLoading] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [categories, setCategories] = useState<AlertCategoryConfig[]>(CATEGORY_FALLBACK);

  const load = useCallback(async () => {
    if (lat == null || lng == null) return;
    setLoading(true);
    try {
      const data = await fetchNearbyAlerts(lat, lng);
      setItems(data);
      onAlertsLoaded?.(data);
    } catch {} finally { setLoading(false); }
  }, [lat, lng, onAlertsLoaded]);

  // Auto-refresh while the sheet is open
  useEffect(() => {
    if (!visible) return;
    load();
    const t = setInterval(load, 25000);
    return () => clearInterval(t);
  }, [visible, load]);

  // Load category config once
  useEffect(() => { fetchAlertCategories().then(setCategories).catch(() => {}); }, []);

  const onVote = async (a: CommunityAlert, dir: 'up' | 'down') => {
    if (isGuest) { Alert.alert('Sign up to vote', 'Create a free account to upvote/downvote community alerts.'); return; }
    if (a.is_mine) { Alert.alert("That's your alert", "You can't vote on your own alert."); return; }
    Haptics.selectionAsync().catch(() => {});
    const next = a.my_vote === dir ? 'clear' : dir;
    try {
      const updated = await voteAlert(a.id, next);
      setItems(prev => prev.map(it => (it.id === a.id ? { ...it, ...updated } : it)));
    } catch (e: any) {
      Alert.alert('Vote failed', e?.response?.data?.detail || 'Try again');
    }
  };

  const onDelete = (a: CommunityAlert) => {
    Alert.alert('Remove alert?', 'Only you will see this change immediately. Other users will stop seeing it within a minute.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove', style: 'destructive', onPress: async () => {
          try { await deleteAlert(a.id); setItems(prev => prev.filter(it => it.id !== a.id)); }
          catch (e: any) { Alert.alert('Failed', e?.response?.data?.detail || 'Try again'); }
        },
      },
    ]);
  };

  const onComposeOpen = () => {
    if (isGuest) {
      Alert.alert('Sign up to post', 'Create a free account to drop community alerts on the map.');
      return;
    }
    if (lat == null || lng == null) {
      Alert.alert('Drop a pin', 'Tap somewhere on the map first so we know where to anchor your alert.');
      return;
    }
    setComposeOpen(true);
  };

  return (
    <>
      <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
        <View style={s.backdrop}>
          <View style={s.sheet}>
            {/* Header */}
            <View style={s.handle} />
            <View style={s.header}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name="megaphone" size={20} color={C.primary} />
                <Text style={s.title}>COMMUNITY ALERTS</Text>
              </View>
              <TouchableOpacity onPress={onClose} testID="alerts-sheet-close">
                <Ionicons name="close" size={22} color={C.text} />
              </TouchableOpacity>
            </View>
            <Text style={s.sub}>Free, anonymous text pins within 5km. Auto-expires in 6h · upvote to extend.</Text>

            {/* Action row */}
            <TouchableOpacity testID="open-create-alert" style={s.composeBtn} onPress={onComposeOpen}>
              <Ionicons name="add-circle" size={20} color="#FFFFFF" />
              <Text style={s.composeText}>NEW ALERT</Text>
            </TouchableOpacity>

            {/* List */}
            {loading && items.length === 0 ? (
              <View style={s.loadingBox}><ActivityIndicator color={C.primary} /></View>
            ) : (
              <FlatList
                data={items}
                keyExtractor={(a) => a.id}
                contentContainerStyle={{ paddingBottom: 32 }}
                refreshing={loading}
                onRefresh={load}
                ListEmptyComponent={
                  <View style={s.empty}>
                    <Ionicons name="leaf-outline" size={32} color={C.textDim} />
                    <Text style={s.emptyTitle}>Quiet around here</Text>
                    <Text style={s.emptyText}>No community alerts nearby. Be the first — drop a free pin to share something useful.</Text>
                  </View>
                }
                renderItem={({ item }) => <AlertRow item={item} categories={categories} onVote={onVote} onDelete={onDelete} />}
              />
            )}
          </View>
        </View>
      </Modal>

      <ComposeModal
        visible={composeOpen}
        onClose={() => setComposeOpen(false)}
        onCreated={(a) => { setComposeOpen(false); setItems(prev => [a, ...prev]); }}
        lat={lat} lng={lng}
        categories={categories}
      />
    </>
  );
}

// ---------- Row ----------
function AlertRow({ item, categories, onVote, onDelete }: {
  item: CommunityAlert;
  categories: AlertCategoryConfig[];
  onVote: (a: CommunityAlert, dir: 'up' | 'down') => void;
  onDelete: (a: CommunityAlert) => void;
}) {
  const cat = categories.find(c => c.id === item.category) || { emoji: 'ℹ️', label: 'Info' };
  const color = CATEGORY_COLORS[item.category];
  return (
    <View style={[s.row, { borderLeftColor: color }]} testID={`alert-row-${item.id}`}>
      <View style={s.rowHeader}>
        <Text style={s.rowEmoji}>{cat.emoji}</Text>
        <Text style={[s.rowCat, { color }]} numberOfLines={1}>{cat.label.toUpperCase()}</Text>
        <Text style={s.rowMeta}>{alertDistanceLabel(item.distance_m)} · {alertTimeAgo(item.created_at)}</Text>
      </View>
      <Text style={s.rowText}>{item.text}</Text>
      <View style={s.rowFooter}>
        <View style={s.voteRow}>
          <TouchableOpacity
            testID={`alert-up-${item.id}`}
            onPress={() => onVote(item, 'up')}
            style={[s.voteBtn, item.my_vote === 'up' && { backgroundColor: '#DCFCE7', borderColor: C.primary }]}
            disabled={item.is_mine}
          >
            <Ionicons name={item.my_vote === 'up' ? 'arrow-up' : 'arrow-up-outline'} size={14} color={item.my_vote === 'up' ? C.primary : C.textMuted} />
            <Text style={[s.voteText, item.my_vote === 'up' && { color: C.primary, fontWeight: '900' }]}>{item.upvotes}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID={`alert-down-${item.id}`}
            onPress={() => onVote(item, 'down')}
            style={[s.voteBtn, item.my_vote === 'down' && { backgroundColor: '#FEE2E2', borderColor: C.danger }]}
            disabled={item.is_mine}
          >
            <Ionicons name={item.my_vote === 'down' ? 'arrow-down' : 'arrow-down-outline'} size={14} color={item.my_vote === 'down' ? C.danger : C.textMuted} />
            <Text style={[s.voteText, item.my_vote === 'down' && { color: C.danger, fontWeight: '900' }]}>{item.downvotes}</Text>
          </TouchableOpacity>
        </View>
        {item.is_mine && (
          <TouchableOpacity onPress={() => onDelete(item)} testID={`alert-delete-${item.id}`} style={s.deleteBtn}>
            <Ionicons name="trash-outline" size={14} color={C.danger} />
            <Text style={s.deleteText}>REMOVE</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

// ---------- Compose ----------
function ComposeModal({ visible, onClose, onCreated, lat, lng, categories }: {
  visible: boolean;
  onClose: () => void;
  onCreated: (a: CommunityAlert) => void;
  lat: number | null;
  lng: number | null;
  categories: AlertCategoryConfig[];
}) {
  const [category, setCategory] = useState<AlertCategory>('info');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const remaining = useMemo(() => MAX_LEN - text.length, [text]);

  const submit = async () => {
    if (text.trim().length < 3) { Alert.alert('Too short', 'Please add at least 3 characters.'); return; }
    if (lat == null || lng == null) { Alert.alert('Pin missing'); return; }
    setBusy(true);
    try {
      const a = await createAlert({ category, text: text.trim(), lat, lng });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setText(''); setCategory('info'); Keyboard.dismiss();
      onCreated(a);
    } catch (e: any) {
      Alert.alert('Could not post', e?.response?.data?.detail || 'Try again');
    } finally { setBusy(false); }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={s.backdrop}>
        <View style={s.composeSheet}>
          <View style={s.handle} />
          <View style={s.header}>
            <Text style={s.title}>NEW COMMUNITY ALERT</Text>
            <TouchableOpacity onPress={onClose} testID="compose-close"><Ionicons name="close" size={22} color={C.text} /></TouchableOpacity>
          </View>

          <Text style={s.subLabel}>CATEGORY</Text>
          <View style={s.catGrid}>
            {categories.map(c => {
              const active = category === c.id;
              const color = CATEGORY_COLORS[c.id];
              return (
                <TouchableOpacity
                  key={c.id}
                  testID={`cat-${c.id}`}
                  onPress={() => setCategory(c.id)}
                  style={[s.catChip, active && { backgroundColor: color, borderColor: color }]}
                >
                  <Text style={s.catEmoji}>{c.emoji}</Text>
                  <Text style={[s.catLabel, active && { color: '#FFFFFF' }]}>{c.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={s.subLabel}>MESSAGE</Text>
          <TextInput
            testID="alert-text-input"
            value={text}
            onChangeText={(v) => setText(v.slice(0, MAX_LEN))}
            placeholder="e.g. Waterlogging under metro bridge — avoid for next hour."
            placeholderTextColor={C.textDim}
            multiline
            style={s.input}
            autoFocus
            maxLength={MAX_LEN}
          />
          <Text style={[s.counter, remaining < 30 && { color: C.warning }]}>{remaining} chars left</Text>

          <Text style={s.hint}>📍 Anchored at your current pin · 6h auto-expiry · 5/hour limit</Text>

          <TouchableOpacity testID="submit-alert" style={[s.submit, busy && { opacity: 0.6 }]} onPress={submit} disabled={busy}>
            {busy ? <ActivityIndicator color="#FFFFFF" /> : (
              <>
                <Ionicons name="send" size={18} color="#FFFFFF" />
                <Text style={s.submitText}>POST ALERT</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: C.bg, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8, maxHeight: '88%' },
  composeSheet: { backgroundColor: C.bg, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 },
  handle: { width: 44, height: 4, borderRadius: 2, backgroundColor: C.border, alignSelf: 'center', marginBottom: 8 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  title: { color: C.text, fontWeight: '900', letterSpacing: 1.5, fontSize: 13 },
  sub: { color: C.textMuted, fontSize: 11, marginBottom: 12, lineHeight: 16 },
  composeBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: C.primary, paddingVertical: 12, borderRadius: 999, marginBottom: 12 },
  composeText: { color: '#FFFFFF', fontWeight: '900', letterSpacing: 1 },
  loadingBox: { padding: 32, alignItems: 'center' },
  empty: { padding: 32, alignItems: 'center', gap: 6 },
  emptyTitle: { color: C.text, fontSize: 14, fontWeight: '900', letterSpacing: 0.5, marginTop: 6 },
  emptyText: { color: C.textMuted, fontSize: 12, textAlign: 'center', lineHeight: 18, paddingHorizontal: 16 },
  row: { backgroundColor: C.surface, borderRadius: 12, padding: 12, marginBottom: 10, borderLeftWidth: 4, borderWidth: 1, borderColor: C.border, gap: 6 },
  rowHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowEmoji: { fontSize: 16 },
  rowCat: { fontSize: 10, letterSpacing: 1.5, fontWeight: '900' },
  rowMeta: { color: C.textMuted, fontSize: 10, marginLeft: 'auto', letterSpacing: 0.3 },
  rowText: { color: C.text, fontSize: 14, lineHeight: 20 },
  rowFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  voteRow: { flexDirection: 'row', gap: 8 },
  voteBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: C.bg, borderWidth: 1, borderColor: C.border, minWidth: 50, justifyContent: 'center' },
  voteText: { color: C.textMuted, fontSize: 12, fontWeight: '700' },
  deleteBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  deleteText: { color: C.danger, fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  subLabel: { color: C.textMuted, fontSize: 10, letterSpacing: 2, fontWeight: '800', marginTop: 14, marginBottom: 8 },
  catGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  catChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border },
  catEmoji: { fontSize: 14 },
  catLabel: { color: C.text, fontSize: 12, fontWeight: '700' },
  input: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, padding: 14, borderRadius: 12, color: C.text, fontSize: 14, minHeight: 90, textAlignVertical: 'top' },
  counter: { color: C.textMuted, fontSize: 11, alignSelf: 'flex-end', marginTop: 4 },
  hint: { color: C.textMuted, fontSize: 11, marginTop: 12, textAlign: 'center' },
  submit: { marginTop: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: C.primary, paddingVertical: 14, borderRadius: 999 },
  submitText: { color: '#FFFFFF', fontWeight: '900', letterSpacing: 1 },
});
