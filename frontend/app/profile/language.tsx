import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ScreenHeader from '../../src/ScreenHeader';
import { Ionicons } from '@expo/vector-icons';
import { C } from '../../src/theme';

const LANGS = [
  { code: 'en', name: 'English', native: 'English' },
  { code: 'hi', name: 'Hindi', native: 'हिन्दी' },
  { code: 'bn', name: 'Bengali', native: 'বাংলা' },
  { code: 'ta', name: 'Tamil', native: 'தமிழ்' },
  { code: 'te', name: 'Telugu', native: 'తెలుగు' },
  { code: 'mr', name: 'Marathi', native: 'मराठी' },
  { code: 'gu', name: 'Gujarati', native: 'ગુજરાતી' },
  { code: 'kn', name: 'Kannada', native: 'ಕನ್ನಡ' },
  { code: 'ml', name: 'Malayalam', native: 'മലയാളം' },
  { code: 'pa', name: 'Punjabi', native: 'ਪੰਜਾਬੀ' },
];

export default function Language() {
  const [selected, setSelected] = useState('en');
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['bottom']}>

      <ScreenHeader title="App Language" />
      <ScrollView style={s.container} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Text style={s.section}>SELECT YOUR LANGUAGE</Text>
        {LANGS.map(l => (
          <TouchableOpacity key={l.code} style={[s.row, selected === l.code && s.rowActive]} onPress={() => setSelected(l.code)}>
            <View style={[s.flag, selected === l.code && { backgroundColor: C.primary }]}>
              <Text style={[s.flagText, selected === l.code && { color: '#FFFFFF' }]}>{l.code.toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.name}>{l.name}</Text>
              <Text style={s.native}>{l.native}</Text>
            </View>
            {selected === l.code && <Ionicons name="checkmark-circle" size={22} color={C.primary} />}
          </TouchableOpacity>
        ))}
        <Text style={{ color: C.textDim, fontSize: 11, marginTop: 12, textAlign: 'center' }}>
          More languages coming soon
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  section: { color: C.textMuted, fontSize: 11, letterSpacing: 2, fontWeight: '700', marginBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, backgroundColor: C.surface, borderRadius: 14, marginBottom: 8, borderWidth: 1, borderColor: C.border },
  rowActive: { borderColor: C.primary, backgroundColor: C.primarySoft },
  flag: { width: 44, height: 44, borderRadius: 10, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border },
  flagText: { color: C.textMuted, fontWeight: '900', fontSize: 12, letterSpacing: 0.5 },
  name: { color: C.text, fontWeight: '800', fontSize: 14 },
  native: { color: C.textMuted, fontSize: 12, marginTop: 2 },
});
