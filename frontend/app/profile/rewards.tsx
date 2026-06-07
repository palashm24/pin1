import React from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ScreenHeader from '../../src/ScreenHeader';
import { Ionicons } from '@expo/vector-icons';
import { C } from '../../src/theme';
import Animated, { FadeInDown } from 'react-native-reanimated';

export default function Rewards() {
  const tiers = [
    { icon: 'medal', name: 'BRONZE AGENT', desc: '0–9 tasks · base rates', active: true },
    { icon: 'medal-outline', name: 'SILVER AGENT', desc: '10–49 tasks · +10% per task', active: false },
    { icon: 'trophy-outline', name: 'GOLD AGENT', desc: '50+ tasks · +25% & priority dispatch', active: false },
  ];
  const offers = [
    { icon: 'gift', title: 'Welcome Bonus', sub: '+100 credits on signup', value: 'CLAIMED' },
    { icon: 'people', title: 'Refer a Friend', sub: 'You both earn +10 credits', value: '+10' },
    { icon: 'flame', title: '7-day Login Streak', sub: 'Open the app daily for a week', value: '+5' },
    { icon: 'star', title: '5-star Streak', sub: 'Get 5★ on 3 tasks in a row', value: '+3' },
    { icon: 'rocket', title: 'First Task Bonus', sub: 'Complete your first delivery', value: '+5' },
  ];
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['bottom']}>

      <ScreenHeader title="Rewards" />
      <ScrollView style={s.container} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Animated.View entering={FadeInDown.duration(400)} style={s.hero}>
          <Ionicons name="ribbon" size={32} color="#FFFFFF" />
          <Text style={s.heroTitle}>EARN MORE WITH PIN1</Text>
          <Text style={s.heroSub}>Complete tasks, refer friends, unlock tiers.</Text>
        </Animated.View>

        <Text style={s.section}>YOUR TIER</Text>
        {tiers.map((t, i) => (
          <Animated.View key={t.name} entering={FadeInDown.delay(60 * i).duration(400)} style={[s.row, t.active && s.rowActive]}>
            <View style={[s.iconWrap, t.active && { backgroundColor: C.primary }]}>
              <Ionicons name={t.icon as any} size={20} color={t.active ? '#FFFFFF' : C.textMuted} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[s.rowTitle, t.active && { color: C.primary }]}>{t.name}</Text>
              <Text style={s.rowSub}>{t.desc}</Text>
            </View>
            {t.active && <View style={s.tag}><Text style={s.tagText}>ACTIVE</Text></View>}
          </Animated.View>
        ))}

        <Text style={s.section}>WAYS TO EARN</Text>
        {offers.map((o, i) => (
          <Animated.View key={o.title} entering={FadeInDown.delay(60 * i).duration(400)} style={s.row}>
            <View style={s.iconWrap}><Ionicons name={o.icon as any} size={20} color={C.primary} /></View>
            <View style={{ flex: 1 }}>
              <Text style={s.rowTitle}>{o.title}</Text>
              <Text style={s.rowSub}>{o.sub}</Text>
            </View>
            <View style={[s.tag, o.value === 'CLAIMED' && { backgroundColor: C.surface }]}>
              <Text style={[s.tagText, o.value === 'CLAIMED' && { color: C.textMuted }]}>{o.value}</Text>
            </View>
          </Animated.View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  hero: { backgroundColor: C.primary, padding: 24, borderRadius: 20, alignItems: 'flex-start', gap: 8 },
  heroTitle: { color: '#FFFFFF', fontSize: 20, fontWeight: '900', letterSpacing: 0.5 },
  heroSub: { color: 'rgba(255,255,255,0.9)', fontSize: 13 },
  section: { color: C.textMuted, fontSize: 11, letterSpacing: 2, fontWeight: '700', marginTop: 24, marginBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: C.surface, padding: 14, borderRadius: 14, marginBottom: 10, borderWidth: 1, borderColor: C.border },
  rowActive: { borderColor: C.primary, backgroundColor: C.primarySoft },
  iconWrap: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border },
  rowTitle: { color: C.text, fontWeight: '800', fontSize: 14 },
  rowSub: { color: C.textMuted, fontSize: 12, marginTop: 2 },
  tag: { backgroundColor: C.primary, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  tagText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900', letterSpacing: 1 },
});
