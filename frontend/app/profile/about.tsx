import React from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ScreenHeader from '../../src/ScreenHeader';
import { Ionicons } from '@expo/vector-icons';
import { C } from '../../src/theme';

export default function About() {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['bottom']}>

      <ScreenHeader title="About" />
      <ScrollView style={s.container} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <View style={s.hero}>
          <View style={s.logo}><Text style={s.logoText}>p1</Text></View>
          <Text style={s.brand}>pin1</Text>
          <Text style={s.tag}>SEE WHAT'S HAPPENING. NOW.</Text>
          <Text style={s.version}>v1.0.0 (build 100)</Text>
        </View>

        <Text style={s.section}>OUR MISSION</Text>
        <View style={s.card}>
          <Text style={s.body}>
            pin1 connects people who want to see a place right now with people who are already there. No stock photos, no edits — just real, live moments captured on demand.
          </Text>
        </View>

        <Text style={s.section}>LEGAL</Text>
        <TouchableOpacity style={s.link}>
          <Ionicons name="document-text-outline" size={18} color={C.text} />
          <Text style={s.linkText}>Terms of Service</Text>
          <Ionicons name="chevron-forward" size={18} color={C.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity style={s.link}>
          <Ionicons name="lock-closed-outline" size={18} color={C.text} />
          <Text style={s.linkText}>Privacy Policy</Text>
          <Ionicons name="chevron-forward" size={18} color={C.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity style={s.link} onPress={() => Linking.openURL('https://pin1.app')}>
          <Ionicons name="globe-outline" size={18} color={C.text} />
          <Text style={s.linkText}>Website</Text>
          <Ionicons name="chevron-forward" size={18} color={C.textMuted} />
        </TouchableOpacity>

        <Text style={s.footer}>© 2026 pin1 Labs Pvt. Ltd. · Made with 💚 in India</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  hero: { alignItems: 'center', padding: 24, backgroundColor: C.primarySoft, borderRadius: 20, marginBottom: 16 },
  logo: { width: 72, height: 72, borderRadius: 20, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center' },
  logoText: { color: '#FFFFFF', fontSize: 32, fontWeight: '900', letterSpacing: -1 },
  brand: { color: C.text, fontSize: 36, fontWeight: '900', marginTop: 12, letterSpacing: -1 },
  tag: { color: C.primary, fontSize: 11, letterSpacing: 2, fontWeight: '700', marginTop: 4 },
  version: { color: C.textMuted, fontSize: 12, marginTop: 14 },
  section: { color: C.textMuted, fontSize: 11, letterSpacing: 2, fontWeight: '700', marginTop: 12, marginBottom: 10 },
  card: { padding: 16, backgroundColor: C.surface, borderRadius: 14, borderWidth: 1, borderColor: C.border },
  body: { color: C.text, fontSize: 14, lineHeight: 21 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, backgroundColor: C.surface, borderRadius: 12, marginBottom: 8, borderWidth: 1, borderColor: C.border },
  linkText: { flex: 1, color: C.text, fontWeight: '700', fontSize: 14 },
  footer: { color: C.textDim, fontSize: 11, textAlign: 'center', marginTop: 24 },
});
