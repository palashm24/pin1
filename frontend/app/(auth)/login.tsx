import { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, KeyboardAvoidingView, Platform, Alert, ActivityIndicator } from 'react-native';
import { useRouter, Link } from 'expo-router';
import { useAuth } from '../../src/auth';
import { C } from '../../src/theme';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';

export default function Login() {
  const { signIn } = useAuth();
  const router = useRouter();
  const [u, setU] = useState('');
  const [p, setP] = useState('');
  const [loading, setLoading] = useState(false);

  const onSubmit = async () => {
    if (!u || !p) { Alert.alert('Missing fields', 'Enter username and password'); return; }
    setLoading(true);
    try {
      await signIn(u.trim(), p);
      router.replace('/(tabs)/map');
    } catch (e: any) {
      Alert.alert('Login failed', e?.response?.data?.detail || 'Try again');
    } finally { setLoading(false); }
  };

  return (
    <SafeAreaView style={s.container}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <View style={s.content}>
          <Animated.Text entering={FadeInDown.duration(500)} style={s.brand} testID="brand-title">LIVELENS</Animated.Text>
          <Animated.Text entering={FadeInDown.delay(80).duration(500)} style={s.tagline}>SEE WHAT'S HAPPENING. NOW.</Animated.Text>

          <Animated.View entering={FadeInUp.delay(200).duration(500)} style={s.form}>
            <Text style={s.label}>USERNAME</Text>
            <TextInput
              testID="login-username-input"
              value={u}
              onChangeText={setU}
              autoCapitalize="none"
              placeholder="agent_007"
              placeholderTextColor="#555"
              style={s.input}
            />
            <Text style={[s.label, { marginTop: 20 }]}>PASSWORD</Text>
            <TextInput
              testID="login-password-input"
              value={p}
              onChangeText={setP}
              secureTextEntry
              placeholder="••••••••"
              placeholderTextColor="#555"
              style={s.input}
            />
            <TouchableOpacity testID="login-submit-button" style={s.btn} onPress={onSubmit} disabled={loading}>
              {loading ? <ActivityIndicator color="#FFFFFF" /> : <Text style={s.btnText}>SIGN IN</Text>}
            </TouchableOpacity>
            <Link href="/(auth)/signup" asChild>
              <TouchableOpacity testID="go-to-signup-link" style={{ marginTop: 20, alignItems: 'center' }}>
                <Text style={{ color: C.textMuted }}>No account? <Text style={{ color: C.primary }}>Create one</Text></Text>
              </TouchableOpacity>
            </Link>
          </Animated.View>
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
  form: { marginTop: 48 },
  label: { color: C.textMuted, fontSize: 11, letterSpacing: 2, fontWeight: '700' },
  input: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.borderStrong, color: C.text, padding: 14, borderRadius: 10, marginTop: 8, fontSize: 16 },
  btn: { backgroundColor: C.primary, padding: 16, borderRadius: 999, marginTop: 32, alignItems: 'center' },
  btnText: { color: '#FFFFFF', fontWeight: '900', letterSpacing: 1 },
});
