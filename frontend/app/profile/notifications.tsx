import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Switch } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ScreenHeader from '../../src/ScreenHeader';
import { Ionicons } from '@expo/vector-icons';
import { C } from '../../src/theme';

const ROWS = [
  { key: 'tasks', icon: 'flash', title: 'Incoming Tasks', sub: 'Get notified when you\'re a top candidate' },
  { key: 'updates', icon: 'pulse', title: 'Task Updates', sub: 'Status changes, deliveries, ratings' },
  { key: 'wallet', icon: 'wallet', title: 'Wallet Activity', sub: 'Credit purchases, escrow release, refunds' },
  { key: 'promos', icon: 'gift', title: 'Promotions & Rewards', sub: 'Tier upgrades, bonuses, contests' },
  { key: 'inbox', icon: 'mail', title: 'Pin1 Inbox', sub: 'Company news and announcements' },
  { key: 'community', icon: 'people', title: 'Community Updates', sub: 'New guidelines, policy changes' },
];

export default function Notifications() {
  const [state, setState] = useState<Record<string, boolean>>({ tasks: true, updates: true, wallet: true, promos: true, inbox: false, community: true });
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['bottom']}>

      <ScreenHeader title="Notifications" />
      <ScrollView style={s.container} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Text style={s.section}>PUSH NOTIFICATIONS</Text>
        {ROWS.map(r => (
          <View key={r.key} style={s.row}>
            <View style={s.iconWrap}><Ionicons name={r.icon as any} size={20} color={C.primary} /></View>
            <View style={{ flex: 1 }}>
              <Text style={s.title}>{r.title}</Text>
              <Text style={s.sub}>{r.sub}</Text>
            </View>
            <Switch
              value={state[r.key]}
              onValueChange={(v) => setState(s => ({ ...s, [r.key]: v }))}
              trackColor={{ true: C.primary, false: '#ccc' }}
              thumbColor="#fff"
            />
          </View>
        ))}
        <Text style={{ color: C.textDim, fontSize: 11, marginTop: 10, textAlign: 'center' }}>
          Manage system permissions in your phone Settings.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  section: { color: C.textMuted, fontSize: 11, letterSpacing: 2, fontWeight: '700', marginBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, backgroundColor: C.surface, borderRadius: 14, marginBottom: 10, borderWidth: 1, borderColor: C.border },
  iconWrap: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border },
  title: { color: C.text, fontWeight: '800', fontSize: 14 },
  sub: { color: C.textMuted, fontSize: 12, marginTop: 2 },
});
