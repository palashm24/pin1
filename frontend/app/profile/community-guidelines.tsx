import React from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ScreenHeader from '../../src/ScreenHeader';
import { Ionicons } from '@expo/vector-icons';
import { C } from '../../src/theme';

const RULES = [
  { icon: 'shield-checkmark', title: 'Be authentic', body: 'All media must be captured live within the app. Pre-recorded, edited or stock content is not allowed.' },
  { icon: 'eye-off', title: 'Respect privacy', body: 'Never capture identifying information of strangers (faces, license plates, addresses) without consent. Blur or skip if needed.' },
  { icon: 'hand-left', title: 'No private spaces', body: 'Do not enter or capture inside private property, restrooms, locker rooms, or restricted areas.' },
  { icon: 'ban', title: 'No illegal content', body: 'Drugs, weapons, violence, harassment, hate speech, or sexual content are strictly prohibited. Violators are banned.' },
  { icon: 'time', title: 'Be timely', body: 'Accept tasks only if you can deliver within a reasonable time. Repeated abandonment lowers your reliability rating.' },
  { icon: 'star', title: 'Be honest', body: 'Rate fairly. Buying ratings, faking deliveries or coordinating with another user to game the system is not allowed.' },
  { icon: 'people', title: 'Be respectful', body: 'Pin1 is anonymous by design. Treat every source and agent with respect.' },
  { icon: 'flag', title: 'Report issues', body: 'Use Contact Us to report rule-breaking behaviour. We review every report within 48 hours.' },
];

export default function Community() {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['bottom']}>

      <ScreenHeader title="Community Guidelines" />
      <ScrollView style={s.container} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <View style={s.hero}>
          <Ionicons name="people-circle" size={36} color={C.primary} />
          <Text style={s.heroTitle}>Our Community</Text>
          <Text style={s.heroSub}>
            pin1 only works if everyone plays fair. By using the app you agree to these guidelines. Violations may result in warnings, suspension or permanent ban.
          </Text>
        </View>
        {RULES.map((r, i) => (
          <View key={i} style={s.rule}>
            <View style={s.iconWrap}><Ionicons name={r.icon as any} size={20} color={C.primary} /></View>
            <View style={{ flex: 1 }}>
              <Text style={s.title}>{r.title}</Text>
              <Text style={s.body}>{r.body}</Text>
            </View>
          </View>
        ))}
        <Text style={s.footer}>Last updated: Feb 2026</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  hero: { padding: 20, backgroundColor: C.primarySoft, borderRadius: 16, marginBottom: 16, borderWidth: 1, borderColor: C.primary },
  heroTitle: { color: C.text, fontSize: 20, fontWeight: '900', marginTop: 8 },
  heroSub: { color: C.textMuted, fontSize: 13, marginTop: 8, lineHeight: 19 },
  rule: { flexDirection: 'row', gap: 12, padding: 14, backgroundColor: C.surface, borderRadius: 14, marginBottom: 10, borderWidth: 1, borderColor: C.border },
  iconWrap: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border },
  title: { color: C.text, fontWeight: '800', fontSize: 14 },
  body: { color: C.textMuted, fontSize: 13, marginTop: 4, lineHeight: 18 },
  footer: { color: C.textDim, fontSize: 11, textAlign: 'center', marginTop: 20 },
});
