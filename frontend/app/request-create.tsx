import { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, TextInput, Alert, ActivityIndicator } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { C } from '../src/theme';
import api from '../src/api';
import { useAuth } from '../src/auth';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function RequestCreate() {
  const { lat, lng } = useLocalSearchParams<{ lat: string; lng: string }>();
  const router = useRouter();
  const { refresh, user } = useAuth();
  const [type, setType] = useState<'photo' | 'video'>('photo');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const cost = type === 'photo' ? 5 : 10;

  const submit = async () => {
    if ((user?.credits ?? 0) < cost) { Alert.alert('Low credits', `You need ${cost} credits. Top up first.`); return; }
    setBusy(true);
    try {
      const { data } = await api.post('/requests/create', {
        lat: parseFloat(lat!), lng: parseFloat(lng!), media_type: type, note,
      });
      await refresh();
      Alert.alert('Request dispatched', `Searching for ${data.candidates_tier1.length} nearby agents...`);
      router.back();
    } catch (e: any) {
      Alert.alert('Could not send', e?.response?.data?.detail || 'Try again');
    } finally { setBusy(false); }
  };

  return (
    <SafeAreaView style={s.container}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} testID="close-request-create">
          <Ionicons name="close" size={28} color={C.text} />
        </TouchableOpacity>
        <Text style={s.title}>NEW REQUEST</Text>
        <View style={{ width: 28 }} />
      </View>

      <View style={s.content}>
        <Text style={s.label}>MEDIA TYPE</Text>
        <View style={s.row}>
          {(['photo', 'video'] as const).map(t => (
            <TouchableOpacity
              key={t}
              testID={`media-type-${t}`}
              style={[s.typeCard, type === t && s.typeCardActive]}
              onPress={() => setType(t)}
            >
              <Ionicons name={t === 'video' ? 'videocam' : 'camera'} size={28} color={type === t ? C.primary : C.text} />
              <Text style={[s.typeText, type === t && { color: C.primary }]}>{t.toUpperCase()}</Text>
              <Text style={s.typeCost}>{t === 'photo' ? '5' : '10'} CR</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={[s.label, { marginTop: 24 }]}>NOTE (optional)</Text>
        <TextInput
          testID="request-note-input"
          value={note}
          onChangeText={setNote}
          placeholder="What do you want to see?"
          placeholderTextColor="#555"
          multiline
          style={s.input}
          maxLength={120}
        />

        <View style={s.summary}>
          <Text style={s.sumLabel}>Cost</Text>
          <Text style={s.sumVal}>-{cost} CR</Text>
        </View>
        <View style={s.summary}>
          <Text style={s.sumLabel}>Balance after</Text>
          <Text style={s.sumVal}>{Math.max(0, (user?.credits ?? 0) - cost)} CR</Text>
        </View>

        <TouchableOpacity testID="send-request-button" style={s.cta} onPress={submit} disabled={busy}>
          {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={s.ctaText}>DISPATCH REQUEST</Text>}
        </TouchableOpacity>
        <Text style={{ color: C.textMuted, fontSize: 11, textAlign: 'center', marginTop: 12 }}>
          {cost} credits held in escrow · released on accept
        </Text>
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderBottomWidth: 1, borderBottomColor: C.border },
  title: { color: C.text, fontWeight: '900', letterSpacing: 1 },
  content: { padding: 20 },
  label: { color: C.textMuted, fontSize: 11, letterSpacing: 2, fontWeight: '800', marginBottom: 10 },
  row: { flexDirection: 'row', gap: 10 },
  typeCard: { flex: 1, padding: 20, backgroundColor: C.surface, borderRadius: 14, borderWidth: 1, borderColor: C.border, alignItems: 'center', gap: 8 },
  typeCardActive: { borderColor: C.primary, backgroundColor: 'rgba(204,255,0,0.06)' },
  typeText: { color: C.text, fontWeight: '900', letterSpacing: 1 },
  typeCost: { color: C.textMuted, fontSize: 11, letterSpacing: 1 },
  input: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.borderStrong, color: C.text, padding: 14, borderRadius: 12, minHeight: 80, textAlignVertical: 'top' },
  summary: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.border, marginTop: 12 },
  sumLabel: { color: C.textMuted },
  sumVal: { color: C.text, fontWeight: '900' },
  cta: { backgroundColor: C.primary, padding: 16, borderRadius: 999, alignItems: 'center', marginTop: 24 },
  ctaText: { color: '#FFFFFF', fontWeight: '900', letterSpacing: 1 },
});
