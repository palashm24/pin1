import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput } from 'react-native';
import { Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { C } from '../../src/theme';

const FAQS = [
  { q: 'What is pin1?', a: 'pin1 is a location-based visual request network. Drop a pin on the map and a nearby agent will send you a live photo or video of that spot in real time.' },
  { q: 'How do credits work?', a: 'You get 100 credits at signup. Photos cost 5 credits, videos cost 10. Agents earn 3 (photo) or 5 (video) when their delivery is accepted.' },
  { q: 'Why can\'t I pick photos from my gallery?', a: 'pin1 is "live-only". Agents must capture media in-app to keep content authentic and real-time.' },
  { q: 'How is my privacy protected?', a: 'Usernames are anonymous. Phone numbers, real names and locations are never shared between users.' },
  { q: 'Why didn\'t I get a request?', a: 'You must be available (toggle ON in profile), within 50m of the source pin, and one of the top-rated agents in the area.' },
  { q: 'When do I get paid?', a: 'Credits are escrowed when the source dispatches a request and released to you when they rate the delivery (auto-released after 24h).' },
];

export default function HelpCenter() {
  const [open, setOpen] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const filtered = FAQS.filter(f => f.q.toLowerCase().includes(q.toLowerCase()) || f.a.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <Stack.Screen options={{ title: 'Help Center' }} />
      <ScrollView style={s.container} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <View style={s.search}>
          <Ionicons name="search" size={18} color={C.textMuted} />
          <TextInput value={q} onChangeText={setQ} placeholder="Search help…" placeholderTextColor={C.textDim} style={s.searchInput} />
        </View>
        <Text style={s.section}>FAQ</Text>
        {filtered.map((f, i) => (
          <TouchableOpacity key={i} style={s.row} onPress={() => setOpen(open === i ? null : i)} activeOpacity={0.8}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={s.q}>{f.q}</Text>
              <Ionicons name={open === i ? 'chevron-up' : 'chevron-down'} size={18} color={C.textMuted} />
            </View>
            {open === i && <Text style={s.a}>{f.a}</Text>}
          </TouchableOpacity>
        ))}
      </ScrollView>
    </>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.surface, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: C.border },
  searchInput: { flex: 1, color: C.text, fontSize: 14 },
  section: { color: C.textMuted, fontSize: 11, letterSpacing: 2, fontWeight: '700', marginTop: 20, marginBottom: 10 },
  row: { padding: 14, backgroundColor: C.surface, borderRadius: 12, marginBottom: 10, borderWidth: 1, borderColor: C.border },
  q: { color: C.text, fontWeight: '700', fontSize: 14, flex: 1, paddingRight: 10 },
  a: { color: C.textMuted, fontSize: 13, lineHeight: 19, marginTop: 10 },
});
