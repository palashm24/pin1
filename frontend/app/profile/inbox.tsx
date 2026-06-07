import React from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { C } from '../../src/theme';
import ScreenHeader from '../../src/ScreenHeader';

const MESSAGES = [
  { id: '1', title: 'Welcome to pin1!', body: 'You got 100 free credits. Try requesting your first live photo around you.', time: 'Just now', unread: true, icon: 'sparkles' },
  { id: '2', title: 'New: Video requests', body: 'You can now request 10-second live videos for 10 credits.', time: '2d ago', unread: true, icon: 'videocam' },
  { id: '3', title: 'Be on time, earn more', body: 'Agents responding within 5 seconds get tier-1 priority. Stay sharp!', time: '5d ago', unread: false, icon: 'flash' },
];

export default function Inbox() {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['bottom']}>
      <ScreenHeader title="Inbox" />
      <ScrollView style={s.container} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {MESSAGES.map(m => (
          <View key={m.id} style={[s.card, m.unread && s.cardUnread]}>
            <View style={s.iconWrap}><Ionicons name={m.icon as any} size={20} color={C.primary} /></View>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={s.title}>{m.title}</Text>
                {m.unread && <View style={s.dot} />}
              </View>
              <Text style={s.body}>{m.body}</Text>
              <Text style={s.time}>{m.time}</Text>
            </View>
          </View>
        ))}
        <Text style={{ color: C.textMuted, fontSize: 11, textAlign: 'center', marginTop: 16 }}>
          That's everything for now
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  card: { flexDirection: 'row', gap: 12, padding: 14, backgroundColor: C.surface, borderRadius: 14, marginBottom: 10, borderWidth: 1, borderColor: C.border },
  cardUnread: { backgroundColor: C.primarySoft, borderColor: C.primary },
  iconWrap: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border },
  title: { color: C.text, fontWeight: '800', fontSize: 14 },
  body: { color: C.textMuted, fontSize: 13, marginTop: 4, lineHeight: 18 },
  time: { color: C.textDim, fontSize: 11, marginTop: 6 },
  dot: { width: 8, height: 8, borderRadius: 999, backgroundColor: C.primary },
});
