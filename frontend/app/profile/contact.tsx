import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TextInput, TouchableOpacity, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ScreenHeader from '../../src/ScreenHeader';
import { Ionicons } from '@expo/vector-icons';
import { C } from '../../src/theme';

export default function ContactUs() {
  const [subject, setSubject] = useState('');
  const [msg, setMsg] = useState('');

  const send = () => {
    if (!subject || !msg) { Alert.alert('Missing fields', 'Please fill in both subject and message'); return; }
    Alert.alert('Message sent', 'Our team will respond within 48 hours.');
    setSubject(''); setMsg('');
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['bottom']}>

      <ScreenHeader title="Contact Us" />
      <ScrollView style={s.container} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Text style={s.section}>REACH OUT</Text>
        <View style={s.row}>
          <View style={s.iconWrap}><Ionicons name="mail" size={20} color={C.primary} /></View>
          <View style={{ flex: 1 }}>
            <Text style={s.rowTitle}>Email</Text>
            <Text style={s.rowSub}>pin1@crazylauncher.com</Text>
          </View>
        </View>
        <View style={s.row}>
          <View style={s.iconWrap}><Ionicons name="logo-whatsapp" size={20} color={C.primary} /></View>
          <View style={{ flex: 1 }}>
            <Text style={s.rowTitle}>WhatsApp</Text>
            <Text style={s.rowSub}>+91 80000 12345</Text>
          </View>
        </View>
        <View style={s.row}>
          <View style={s.iconWrap}><Ionicons name="time" size={20} color={C.primary} /></View>
          <View style={{ flex: 1 }}>
            <Text style={s.rowTitle}>Response time</Text>
            <Text style={s.rowSub}>Within 48 hours</Text>
          </View>
        </View>

        <Text style={s.section}>SEND A MESSAGE</Text>
        <TextInput value={subject} onChangeText={setSubject} placeholder="Subject" placeholderTextColor={C.textDim} style={s.input} />
        <TextInput value={msg} onChangeText={setMsg} placeholder="How can we help?" placeholderTextColor={C.textDim} style={[s.input, { minHeight: 120, textAlignVertical: 'top' }]} multiline />
        <TouchableOpacity style={s.btn} onPress={send}>
          <Ionicons name="send" size={18} color="#FFFFFF" />
          <Text style={s.btnText}>SEND</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  section: { color: C.textMuted, fontSize: 11, letterSpacing: 2, fontWeight: '700', marginTop: 16, marginBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, backgroundColor: C.surface, borderRadius: 14, marginBottom: 10, borderWidth: 1, borderColor: C.border },
  iconWrap: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border },
  rowTitle: { color: C.text, fontWeight: '800', fontSize: 14 },
  rowSub: { color: C.textMuted, fontSize: 13, marginTop: 2 },
  input: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, padding: 14, borderRadius: 12, color: C.text, fontSize: 15, marginBottom: 10 },
  btn: { flexDirection: 'row', gap: 8, backgroundColor: C.primary, padding: 16, borderRadius: 999, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  btnText: { color: '#FFFFFF', fontWeight: '900', letterSpacing: 1 },
});
