import { useState, useEffect } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, KeyboardAvoidingView, Platform, Alert, ActivityIndicator } from 'react-native';
import { useRouter, Link } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as AppleAuthentication from 'expo-apple-authentication';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../src/auth';
import { C } from '../../src/theme';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';

export default function Login() {
  const { signIn, signInWithGoogle, signInWithApple, continueAsGuest } = useAuth();
  const { t } = useTranslation();
  const router = useRouter();
  const [u, setU] = useState('');
  const [p, setP] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [appleLoading, setAppleLoading] = useState(false);
  const [showPwd, setShowPwd] = useState(false);
  const [appleAvailable, setAppleAvailable] = useState(false);

  useEffect(() => {
    if (Platform.OS === 'ios') {
      AppleAuthentication.isAvailableAsync().then(setAppleAvailable).catch(() => {});
    }
  }, []);

  const onSubmit = async () => {
    if (!u || !p) { Alert.alert(t('login.missingFields'), t('login.missingFieldsMsg')); return; }
    setLoading(true);
    try {
      await signIn(u.trim(), p);
      router.replace('/(tabs)/map');
    } catch (e: any) {
      Alert.alert(t('login.loginFailed'), e?.response?.data?.detail || t('common.tryAgain'));
    } finally { setLoading(false); }
  };

  const onGoogle = async () => {
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
      // On mobile we land back here; on web we are redirected away
      router.replace('/(tabs)/map');
    } catch (e: any) {
      Alert.alert(t('login.googleFailed'), e?.message || t('common.tryAgain'));
    } finally { setGoogleLoading(false); }
  };

  const onApple = async () => {
    setAppleLoading(true);
    try {
      await signInWithApple();
      router.replace('/(tabs)/map');
    } catch (e: any) {
      if (e?.code !== 'ERR_REQUEST_CANCELED') {
        Alert.alert(t('login.appleFailed'), e?.response?.data?.detail || e?.message || t('common.tryAgain'));
      }
    } finally { setAppleLoading(false); }
  };

  const onGuest = () => {
    continueAsGuest();
    router.replace('/(tabs)/map');
  };

  return (
    <SafeAreaView style={s.container}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <View style={s.content}>
          <Animated.Text entering={FadeInDown.duration(500)} style={s.brand} testID="brand-title">pin1</Animated.Text>
          <Animated.Text entering={FadeInDown.delay(80).duration(500)} style={s.tagline}>{t('login.tagline')}</Animated.Text>

          <Animated.View entering={FadeInUp.delay(200).duration(500)} style={s.form}>

            {/* Primary: Google sign-in */}
            <TouchableOpacity
              testID="google-signin-button"
              style={s.googleBtn}
              onPress={onGoogle}
              disabled={googleLoading || loading}
            >
              {googleLoading ? (
                <ActivityIndicator color={C.text} />
              ) : (
                <>
                  <View style={s.googleIcon}>
                    <Text style={{ fontSize: 16, fontWeight: '900', color: '#4285F4' }}>G</Text>
                  </View>
                  <Text style={s.googleText}>{t('login.google')}</Text>
                </>
              )}
            </TouchableOpacity>

            {/* Sign in with Apple (iOS only — App Store requirement 4.8) */}
            {appleAvailable && (
              appleLoading ? (
                <View style={s.appleLoadingBox}>
                  <ActivityIndicator color="#FFFFFF" />
                </View>
              ) : (
                <AppleAuthentication.AppleAuthenticationButton
                  testID="apple-signin-button"
                  buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
                  buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
                  cornerRadius={999}
                  style={s.appleBtn}
                  onPress={onApple}
                />
              )
            )}

            {/* Secondary: Browse as guest */}
            <TouchableOpacity
              testID="guest-mode-button"
              style={s.guestBtn}
              onPress={onGuest}
              disabled={loading || googleLoading}
            >
              <Ionicons name="eye-outline" size={18} color={C.text} />
              <Text style={s.guestText}>{t('login.guest')}</Text>
            </TouchableOpacity>

            <Text style={s.guestHint}>
              {t('login.guestHint')}
            </Text>

            {/* Divider */}
            <View style={s.dividerRow}>
              <View style={s.dividerLine} />
              <Text style={s.dividerText}>{t('login.orUsername')}</Text>
              <View style={s.dividerLine} />
            </View>

            <Text style={s.label}>{t('login.username')}</Text>
            <TextInput
              testID="login-username-input"
              value={u}
              onChangeText={setU}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="agent_007"
              placeholderTextColor={C.textDim}
              style={s.input}
            />
            <Text style={[s.label, { marginTop: 16 }]}>{t('login.password')}</Text>
            <View style={{ position: 'relative' }}>
              <TextInput
                testID="login-password-input"
                value={p}
                onChangeText={setP}
                secureTextEntry={!showPwd}
                placeholder="••••••••"
                placeholderTextColor={C.textDim}
                style={s.input}
              />
              <TouchableOpacity onPress={() => setShowPwd(v => !v)} style={s.pwdToggle} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <Ionicons name={showPwd ? 'eye-off-outline' : 'eye-outline'} size={18} color={C.textMuted} />
              </TouchableOpacity>
            </View>

            <TouchableOpacity testID="login-submit-button" style={s.btn} onPress={onSubmit} disabled={loading || googleLoading}>
              {loading ? <ActivityIndicator color="#FFFFFF" /> : <Text style={s.btnText}>{t('login.signInBtn')}</Text>}
            </TouchableOpacity>
            <Link href="/(auth)/signup" asChild>
              <TouchableOpacity testID="go-to-signup-link" style={{ marginTop: 16, alignItems: 'center' }}>
                <Text style={{ color: C.textMuted }}>{t('login.noAccount')} <Text style={{ color: C.primary, fontWeight: '800' }}>{t('login.createOne')}</Text></Text>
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
  form: { marginTop: 32 },

  googleBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12,
    backgroundColor: '#FFFFFF',
    paddingVertical: 14, paddingHorizontal: 18,
    borderRadius: 999,
    borderWidth: 1, borderColor: C.borderStrong,
    boxShadow: '0px 1px 4px rgba(0, 0, 0, 0.05)', elevation: 2,
  },
  googleIcon: { width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: '#FFFFFF' },
  googleText: { color: C.text, fontWeight: '900', letterSpacing: 1, fontSize: 13 },

  appleBtn: { height: 48, marginTop: 12 },
  appleLoadingBox: {
    height: 48, marginTop: 12, borderRadius: 999,
    backgroundColor: '#000000', alignItems: 'center', justifyContent: 'center',
  },

  guestBtn: {
    marginTop: 12,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingVertical: 12,
    borderRadius: 999,
    borderWidth: 1, borderColor: C.border,
    backgroundColor: 'transparent',
  },
  guestText: { color: C.text, fontWeight: '800', letterSpacing: 1, fontSize: 12 },
  guestHint: { color: C.textMuted, fontSize: 11, textAlign: 'center', marginTop: 10 },

  dividerRow: { flexDirection: 'row', alignItems: 'center', marginVertical: 22, gap: 10 },
  dividerLine: { flex: 1, height: 1, backgroundColor: C.border },
  dividerText: { color: C.textMuted, fontSize: 10, letterSpacing: 1.5, fontWeight: '700' },

  label: { color: C.textMuted, fontSize: 11, letterSpacing: 2, fontWeight: '700' },
  input: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.borderStrong, color: C.text, padding: 14, borderRadius: 10, marginTop: 8, fontSize: 16 },
  pwdToggle: { position: 'absolute', right: 12, top: 18 },
  btn: { backgroundColor: C.primary, padding: 16, borderRadius: 999, marginTop: 24, alignItems: 'center' },
  btnText: { color: '#FFFFFF', fontWeight: '900', letterSpacing: 1 },
});
