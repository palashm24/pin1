import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Switch, Alert, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ScreenHeader from '../../src/ScreenHeader';
import { Ionicons } from '@expo/vector-icons';
import { C } from '../../src/theme';

export default function Security() {
  const [biometric, setBiometric] = useState(false);
  const [authenticator, setAuthenticator] = useState(false);
  const [pin, setPin] = useState(true);

  const toggleBio = (v: boolean) => {
    setBiometric(v);
    Alert.alert(v ? 'Biometric enabled' : 'Biometric disabled', v ? 'Use Face ID / Fingerprint to unlock pin1.' : 'Biometric login turned off.');
  };
  const toggleAuth = (v: boolean) => {
    setAuthenticator(v);
    Alert.alert(v ? 'Authenticator linked' : 'Authenticator removed', v ? 'Set up your authenticator app (Google Authenticator, Authy) on the next screen.' : 'TOTP 2FA disabled.');
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['bottom']}>

      <ScreenHeader title="Security" />
      <ScrollView style={s.container} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Text style={s.section}>UNLOCK</Text>
        <View style={s.row}>
          <View style={s.iconWrap}><Ionicons name="finger-print" size={20} color={C.primary} /></View>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>Biometric Lock</Text>
            <Text style={s.sub}>Use Face ID or Fingerprint</Text>
          </View>
          <Switch value={biometric} onValueChange={toggleBio} trackColor={{ true: C.primary, false: '#ccc' }} thumbColor="#fff" />
        </View>
        <View style={s.row}>
          <View style={s.iconWrap}><Ionicons name="keypad" size={20} color={C.primary} /></View>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>App PIN</Text>
            <Text style={s.sub}>4-digit code on launch</Text>
          </View>
          <Switch value={pin} onValueChange={setPin} trackColor={{ true: C.primary, false: '#ccc' }} thumbColor="#fff" />
        </View>

        <Text style={s.section}>TWO-FACTOR AUTHENTICATION</Text>
        <View style={s.row}>
          <View style={s.iconWrap}><Ionicons name="shield-checkmark" size={20} color={C.primary} /></View>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>Authenticator App</Text>
            <Text style={s.sub}>Google Authenticator, Authy, 1Password</Text>
          </View>
          <Switch value={authenticator} onValueChange={toggleAuth} trackColor={{ true: C.primary, false: '#ccc' }} thumbColor="#fff" />
        </View>

        <Text style={s.section}>SESSIONS</Text>
        <TouchableOpacity style={s.row}>
          <View style={s.iconWrap}><Ionicons name="phone-portrait" size={20} color={C.primary} /></View>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>Active Devices</Text>
            <Text style={s.sub}>1 device · this phone</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={C.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity style={s.row} onPress={() => Alert.alert('Password change', 'Feature coming soon')}>
          <View style={s.iconWrap}><Ionicons name="key" size={20} color={C.primary} /></View>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>Change Password</Text>
            <Text style={s.sub}>Last changed: never</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={C.textMuted} />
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
  title: { color: C.text, fontWeight: '800', fontSize: 14 },
  sub: { color: C.textMuted, fontSize: 12, marginTop: 2 },
});
