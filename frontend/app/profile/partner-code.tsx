import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TextInput, TouchableOpacity, Alert, Share } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ScreenHeader from '../../src/ScreenHeader';
import { Ionicons } from '@expo/vector-icons';
import { C } from '../../src/theme';
import { useAuth } from '../../src/auth';

export default function PartnerCode() {
  const { user } = useAuth();
  const myCode = (user?.username || 'PIN1').toUpperCase().slice(0, 8);
  const [code, setCode] = useState('');

  const apply = () => {
    if (code.length < 4) { Alert.alert('Invalid code', 'Partner code must be at least 4 characters'); return; }
    Alert.alert('Code applied', `Partner code "${code.toUpperCase()}" linked. You'll earn +5% on every task.`);
    setCode('');
  };

  const share = async () => {
    try {
      await Share.share({ message: `Join me on pin1! Use my code ${myCode} for +50 bonus credits. https://pin1.app/invite/${myCode}` });
    } catch {}
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['bottom']}>

      <ScreenHeader title="Partner Code" />
      <ScrollView style={s.container} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <View style={s.hero}>
          <Ionicons name="people" size={28} color="#FFFFFF" />
          <Text style={s.heroTitle}>YOUR PARTNER CODE</Text>
          <View style={s.codeBox}>
            <Text style={s.code}>{myCode}</Text>
          </View>
          <TouchableOpacity style={s.shareBtn} onPress={share}>
            <Ionicons name="share-social" size={16} color={C.primary} />
            <Text style={s.shareText}>SHARE & EARN +50</Text>
          </TouchableOpacity>
        </View>

        <Text style={s.section}>HAVE A CODE?</Text>
        <View style={s.inputWrap}>
          <Ionicons name="pricetag-outline" size={18} color={C.textMuted} />
          <TextInput
            value={code}
            onChangeText={(t) => setCode(t.toUpperCase())}
            placeholder="ENTER PARTNER CODE"
            placeholderTextColor={C.textDim}
            autoCapitalize="characters"
            style={s.input}
          />
        </View>
        <TouchableOpacity style={s.btn} onPress={apply}>
          <Text style={s.btnText}>APPLY CODE</Text>
        </TouchableOpacity>

        <Text style={s.section}>HOW IT WORKS</Text>
        <View style={s.card}>
          <Text style={s.step}>• Share your code with friends → they get +50 credits at signup</Text>
          <Text style={s.step}>• You earn +50 credits when they complete their first task</Text>
          <Text style={s.step}>• Apply someone else's code to get +5% on every task you accept</Text>
          <Text style={s.step}>• Only one partner code can be active at a time</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  hero: { backgroundColor: C.primary, padding: 24, borderRadius: 20, alignItems: 'center', gap: 12 },
  heroTitle: { color: '#FFFFFF', fontSize: 11, letterSpacing: 2, fontWeight: '700' },
  codeBox: { backgroundColor: '#FFFFFF', paddingHorizontal: 24, paddingVertical: 14, borderRadius: 12 },
  code: { color: C.primary, fontSize: 28, fontWeight: '900', letterSpacing: 3 },
  shareBtn: { flexDirection: 'row', gap: 8, backgroundColor: '#FFFFFF', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999 },
  shareText: { color: C.primary, fontWeight: '900', letterSpacing: 1, fontSize: 12 },
  section: { color: C.textMuted, fontSize: 11, letterSpacing: 2, fontWeight: '700', marginTop: 24, marginBottom: 10 },
  inputWrap: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.surface, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: C.border },
  input: { flex: 1, color: C.text, fontSize: 16, fontWeight: '700', letterSpacing: 2 },
  btn: { backgroundColor: C.primary, padding: 14, borderRadius: 999, alignItems: 'center', marginTop: 12 },
  btnText: { color: '#FFFFFF', fontWeight: '900', letterSpacing: 1 },
  card: { padding: 16, backgroundColor: C.surface, borderRadius: 14, gap: 8, borderWidth: 1, borderColor: C.border },
  step: { color: C.text, fontSize: 13, lineHeight: 19 },
});
