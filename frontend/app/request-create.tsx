import { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, TextInput, Alert, ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Keyboard, TouchableWithoutFeedback, Modal } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { C } from '../src/theme';
import api from '../src/api';
import { useAuth } from '../src/auth';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatPrice, usePricing } from '../src/pricing';
import { REQUEST_TEMPLATES } from '../src/requestTemplates';

export default function RequestCreate() {
  const { lat, lng } = useLocalSearchParams<{ lat: string; lng: string }>();
  const router = useRouter();
  const { refresh, user } = useAuth();
  const [type, setType] = useState<'photo' | 'video'>('photo');
  const [note, setNote] = useState('');
  const [funding, setFunding] = useState<'auto' | 'promo' | 'cash'>('auto');
  const [busy, setBusy] = useState(false);
  const [fallback, setFallback] = useState<{ rid: string } | null>(null);
  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(null);
  const pricing = usePricing();

  const applyTemplate = (t: typeof REQUEST_TEMPLATES[number]) => {
    // Tapping the same chip again clears it (toggle behavior).
    if (activeTemplateId === t.id) {
      setActiveTemplateId(null);
      setNote('');
      return;
    }
    setActiveTemplateId(t.id);
    setNote(t.note);
    if (t.mediaType) setType(t.mediaType);
    Keyboard.dismiss();
  };

  const cost = type === 'photo' ? (pricing?.photo_cost ?? 5) : (pricing?.video_cost ?? 10);
  const costLabel = formatPrice(cost, pricing);
  const u: any = user;
  const promoBal = u?.promo_balance ?? 0;
  const cashBal = u?.cash_balance ?? 0;

  const submit = async () => {
    const trimmed = note.trim();
    if (trimmed.length < 5) {
      Alert.alert('Add a clear note', 'Tell the agent exactly what you want — e.g. "front entrance of Kedarnath temple".');
      return;
    }
    setBusy(true);
    try {
      const { data } = await api.post('/requests/create', {
        lat: parseFloat(lat!), lng: parseFloat(lng!), media_type: type, note: trimmed, funding,
      });
      await refresh();
      if ((data.candidates_count ?? 0) === 0) {
        setFallback({ rid: data.id });
      } else {
        Alert.alert('Request dispatched', `${data.candidates_count} nearby agent(s) notified within 100m.`);
        router.back();
      }
    } catch (e: any) {
      Alert.alert('Could not send', e?.response?.data?.detail || 'Try again');
    } finally { setBusy(false); }
  };

  const expandRadius = async () => {
    if (!fallback) return;
    try {
      const { data } = await api.post('/requests/expand', { request_id: fallback.rid });
      Alert.alert('Radius expanded', `Searching 500m now · ${data.candidates_count} candidate(s) found.`);
      setFallback(null); router.back();
    } catch (e: any) {
      Alert.alert('Failed', e?.response?.data?.detail || 'Try again');
    }
  };

  const dropBounty = async () => {
    if (!fallback) return;
    try {
      await api.post('/requests/bounty', { request_id: fallback.rid });
      Alert.alert('Bounty live!', 'Your request is now a persistent map landmark for 2 hours. The first nearby user gets pinged.');
      setFallback(null); router.back();
    } catch (e: any) {
      Alert.alert('Failed', e?.response?.data?.detail || 'Try again');
    }
  };

  return (
    <SafeAreaView style={s.container}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20} style={{ flex: 1 }}>
        <View style={s.header}>
          <TouchableOpacity onPress={() => router.back()} testID="close-request-create">
            <Ionicons name="close" size={28} color={C.text} />
          </TouchableOpacity>
          <Text style={s.title}>NEW REQUEST</Text>
          <View style={{ width: 28 }} />
        </View>

        <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
        <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
          <Text style={s.radiusBadge}>📍 100m radius · auto-expand on no-match</Text>

          {/* QUICK ASK — preset request templates. One tap prefills the note + media type. */}
          <Text style={s.label}>QUICK ASK</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.quickRow}
            keyboardShouldPersistTaps="handled"
          >
            {REQUEST_TEMPLATES.map(t => {
              const active = activeTemplateId === t.id;
              return (
                <TouchableOpacity
                  key={t.id}
                  testID={`template-${t.id}`}
                  onPress={() => applyTemplate(t)}
                  style={[s.quickChip, active && s.quickChipActive]}
                  activeOpacity={0.7}
                >
                  <Text style={s.quickEmoji}>{t.emoji}</Text>
                  <Text style={[s.quickLabel, active && s.quickLabelActive]}>{t.label}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <Text style={[s.label, { marginTop: 22 }]}>MEDIA TYPE</Text>
          <View style={s.row}>
            {(['photo', 'video'] as const).map(t => (
              <TouchableOpacity key={t} testID={`media-type-${t}`} style={[s.typeCard, type === t && s.typeCardActive]} onPress={() => setType(t)}>
                <Ionicons name={t === 'video' ? 'videocam' : 'camera'} size={28} color={type === t ? C.primary : C.text} />
                <Text style={[s.typeText, type === t && { color: C.primary }]}>{t.toUpperCase()}</Text>
                <Text style={s.typeCost}>{t === 'photo' ? '5' : '10'}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={[s.label, { marginTop: 24 }]}>WHAT EXACTLY DO YOU WANT? *</Text>
          <TextInput
            testID="request-note-input"
            value={note}
            onChangeText={(v) => { setNote(v); if (activeTemplateId) setActiveTemplateId(null); }}
            placeholder="e.g. front entrance of Kedarnath temple"
            placeholderTextColor="#555"
            multiline
            style={s.input}
            maxLength={300}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
            {['Front side', 'Back side', 'Inside view', 'Crowd / queue', 'Sign board'].map(chip => (
              <TouchableOpacity key={chip} testID={`note-chip-${chip}`} onPress={() => setNote(n => n ? `${n}, ${chip.toLowerCase()}` : chip)} style={s.chip}>
                <Text style={s.chipText}>+ {chip}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={[s.label, { marginTop: 24 }]}>PAY WITH</Text>
          <View style={s.row}>
            <TouchableOpacity testID="fund-auto" style={[s.fundCard, funding === 'auto' && s.fundActive]} onPress={() => setFunding('auto')}>
              <Ionicons name="sparkles" size={20} color={funding === 'auto' ? C.primary : C.text} />
              <Text style={[s.fundLabel, funding === 'auto' && { color: C.primary }]}>AUTO</Text>
              <Text style={s.fundSub}>Promo first</Text>
            </TouchableOpacity>
            <TouchableOpacity testID="fund-promo" style={[s.fundCard, funding === 'promo' && s.fundActive, promoBal < cost && { opacity: 0.5 }]} onPress={() => setFunding('promo')} disabled={promoBal < cost}>
              <Ionicons name="gift" size={20} color={funding === 'promo' ? C.primary : C.text} />
              <Text style={[s.fundLabel, funding === 'promo' && { color: C.primary }]}>PROMO</Text>
              <Text style={s.fundSub}>{promoBal} cr left</Text>
            </TouchableOpacity>
            <TouchableOpacity testID="fund-cash" style={[s.fundCard, funding === 'cash' && s.fundActive, cashBal < cost && { opacity: 0.5 }]} onPress={() => setFunding('cash')} disabled={cashBal < cost}>
              <Ionicons name="cash" size={20} color={funding === 'cash' ? C.primary : C.text} />
              <Text style={[s.fundLabel, funding === 'cash' && { color: C.primary }]}>CASH</Text>
              <Text style={s.fundSub}>₹{cashBal} left</Text>
            </TouchableOpacity>
          </View>

          <View style={s.summary}><Text style={s.sumLabel}>Cost</Text><Text style={s.sumVal}>-{costLabel}</Text></View>

          <TouchableOpacity testID="send-request-button" style={s.cta} onPress={submit} disabled={busy}>
            {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={s.ctaText}>DISPATCH REQUEST</Text>}
          </TouchableOpacity>
          <Text style={{ color: C.textMuted, fontSize: 11, textAlign: 'center', marginTop: 12 }}>
            Credits held in escrow · released on rate or auto-released after 12h
          </Text>
        </ScrollView>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>

      {/* FALLBACK MODAL */}
      <Modal visible={!!fallback} animationType="fade" transparent>
        <View style={s.modalWrap}>
          <View style={s.modalCard}>
            <Ionicons name="search-circle" size={48} color={C.primary} style={{ alignSelf: 'center' }} />
            <Text style={s.modalTitle}>NO AGENTS NEARBY</Text>
            <Text style={s.modalSub}>We couldn't find anyone active within 100m. What would you like to do?</Text>

            <TouchableOpacity testID="expand-radius-btn" style={s.modalBtn} onPress={expandRadius}>
              <Ionicons name="expand" size={22} color={C.primary} />
              <View style={{ flex: 1 }}>
                <Text style={s.modalBtnTitle}>Expand to 500m</Text>
                <Text style={s.modalBtnSub}>Notify agents in a wider area now</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={C.textMuted} />
            </TouchableOpacity>

            <TouchableOpacity testID="bounty-btn" style={s.modalBtn} onPress={dropBounty}>
              <Ionicons name="flag" size={22} color={C.gold || '#F59E0B'} />
              <View style={{ flex: 1 }}>
                <Text style={s.modalBtnTitle}>Drop a Bounty (2h)</Text>
                <Text style={s.modalBtnSub}>Persistent landmark · alerts first user who walks in</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={C.textMuted} />
            </TouchableOpacity>

            <TouchableOpacity style={s.modalCancel} onPress={() => { setFallback(null); router.back(); }}>
              <Text style={{ color: C.textMuted, fontWeight: '700' }}>Cancel · keep waiting</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderBottomWidth: 1, borderBottomColor: C.border },
  title: { color: C.text, fontWeight: '900', letterSpacing: 1 },
  content: { padding: 20 },
  radiusBadge: { color: C.primary, backgroundColor: C.primarySoft, padding: 8, borderRadius: 8, textAlign: 'center', fontSize: 11, letterSpacing: 1, fontWeight: '800', marginBottom: 18 },
  label: { color: C.textMuted, fontSize: 11, letterSpacing: 2, fontWeight: '800', marginBottom: 10 },
  row: { flexDirection: 'row', gap: 10 },
  typeCard: { flex: 1, padding: 18, backgroundColor: C.surface, borderRadius: 14, borderWidth: 1, borderColor: C.border, alignItems: 'center', gap: 6 },
  typeCardActive: { borderColor: C.primary, backgroundColor: C.primarySoft },
  typeText: { color: C.text, fontWeight: '900', letterSpacing: 1 },
  typeCost: { color: C.textMuted, fontSize: 11, letterSpacing: 1 },
  fundCard: { flex: 1, padding: 12, backgroundColor: C.surface, borderRadius: 12, borderWidth: 1, borderColor: C.border, alignItems: 'center', gap: 4 },
  fundActive: { borderColor: C.primary, backgroundColor: C.primarySoft },
  fundLabel: { color: C.text, fontWeight: '900', fontSize: 11, letterSpacing: 1 },
  fundSub: { color: C.textMuted, fontSize: 10 },
  input: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.borderStrong, color: C.text, padding: 14, borderRadius: 12, minHeight: 80, textAlignVertical: 'top' },
  chip: { backgroundColor: C.primarySoft, borderWidth: 1, borderColor: C.primary, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
  chipText: { color: C.primary, fontSize: 11, fontWeight: '800' },
  quickRow: { gap: 8, paddingRight: 16 },
  quickChip: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingVertical: 10, paddingHorizontal: 14, borderRadius: 999,
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.border,
  },
  quickChipActive: { backgroundColor: C.primary, borderColor: C.primary },
  quickEmoji: { fontSize: 16 },
  quickLabel: { color: C.text, fontSize: 13, fontWeight: '800', letterSpacing: 0.3 },
  quickLabelActive: { color: '#FFFFFF' },
  summary: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.border, marginTop: 16 },
  sumLabel: { color: C.textMuted },
  sumVal: { color: C.text, fontWeight: '900' },
  cta: { backgroundColor: C.primary, padding: 16, borderRadius: 999, alignItems: 'center', marginTop: 20 },
  ctaText: { color: '#FFFFFF', fontWeight: '900', letterSpacing: 1 },
  modalWrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 24 },
  modalCard: { backgroundColor: C.bg, padding: 24, borderRadius: 20, gap: 12 },
  modalTitle: { color: C.text, fontSize: 18, fontWeight: '900', letterSpacing: 1, textAlign: 'center' },
  modalSub: { color: C.textMuted, fontSize: 13, textAlign: 'center', marginBottom: 8 },
  modalBtn: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, backgroundColor: C.surface, borderRadius: 14, borderWidth: 1, borderColor: C.border },
  modalBtnTitle: { color: C.text, fontWeight: '900', fontSize: 14 },
  modalBtnSub: { color: C.textMuted, fontSize: 11, marginTop: 2 },
  modalCancel: { alignItems: 'center', padding: 12, marginTop: 4 },
});
