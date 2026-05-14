import { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, KeyboardAvoidingView, Platform, Alert, ActivityIndicator } from 'react-native';
import { useRouter, Link } from 'expo-router';
import { useAuth } from '../../src/auth';
import { C } from '../../src/theme';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function Signup() {
  const { signUp } = useAuth();
  const router = useRouter();
  const [u, setU] = useState('');
  const [p, setP] = useState('');
  const [loading, setLoading] = useState(false);

  const onSubmit = async () => {
    if (u.length < 3) { Alert.alert('Username too short', 'At least 3 characters'); return; }
    if (p.length < 6) { Alert.alert('Password too short', 'At least 6 characters'); return; }
    setLoading(true);
    try {
      await signUp(u.trim(), p);
      router.replace('/(tabs)/map');
    } catch (e: any) {
      Alert.alert('Signup failed', e?.response?.data?.detail || 'Try again');
    } finally { setLoading(false); }
  };

  return (
    <SafeAreaView style={s.container}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <View style={s.content}>
          <Text style={s.brand}>CREATE</Text>
          <Text style={s.tagline}>PICK A CALLSIGN. STAY ANONYMOUS.</Text>
          <View style={s.bonus}>
            <Text style={{ color: C.primary, fontSize: 12, letterSpacing: 1.5, fontWeight: '800' }}>+100 CREDITS</Text>
            <Text style={{ color: C.textMuted, fontSize: 11, marginTop: 4 }}>Welcome bonus on signup</Text>
          </View>

          <View style={s.form}>
            <Text style={s.label}>USERNAME</Text>
            <TextInput testID="signup-username-input" value={u} onChangeText={setU} autoCapitalize="none" placeholder="callsign" placeholderTextColor="#555" style={s.input} />
            <Text style={[s.label, { marginTop: 20 }]}>PASSWORD</Text>
            <TextInput testID="signup-password-input" value={p} onChangeText={setP} secureTextEntry placeholder="min 6 chars" placeholderTextColor="#555" style={s.input} />
            <TouchableOpacity testID="signup-submit-button" style={s.btn} onPress={onSubmit} disabled={loading}>
              {loading ? <ActivityIndicator color="#FFFFFF" /> : <Text style={s.btnText}>CREATE ACCOUNT</Text>}
            </TouchableOpacity>
            <Link href="/(auth)/login" asChild>
              <TouchableOpacity testID="go-to-login-link" style={{ marginTop: 20, alignItems: 'center' }}>
                <Text style={{ color: C.textMuted }}>Have one? <Text style={{ color: C.primary }}>Sign in</Text></Text>
              </TouchableOpacity>
            </Link>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  content: { flex: 1, paddingHorizontal: 24, justifyContent: 'center' },
  brand: { fontSize: 42, fontWeight: '900', color: C.text, letterSpacing: -1.5 },
  tagline: { color: C.primary, marginTop: 8, letterSpacing: 2, fontSize: 11, fontWeight: '700' },
  bonus: { marginTop: 24, padding: 14, borderWidth: 1, borderColor: C.primary, borderRadius: 12, backgroundColor: 'rgba(204,255,0,0.05)' },
  form: { marginTop: 32 },
  label: { color: C.textMuted, fontSize: 11, letterSpacing: 2, fontWeight: '700' },
  input: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.borderStrong, color: C.text, padding: 14, borderRadius: 10, marginTop: 8, fontSize: 16 },
  btn: { backgroundColor: C.primary, padding: 16, borderRadius: 999, marginTop: 32, alignItems: 'center' },
  btnText: { color: '#FFFFFF', fontWeight: '900', letterSpacing: 1 },
});
