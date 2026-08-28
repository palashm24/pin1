import { useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, KeyboardAvoidingView, Platform, Alert, ActivityIndicator } from 'react-native';
import { useRouter, Link } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../src/auth';
import { C } from '../../src/theme';
import { SafeAreaView } from 'react-native-safe-area-context';
import { detectCountry, flagEmoji } from '../../src/country';
import { formatPrice } from '../../src/pricing';
import api from '../../src/api';

export default function Signup() {
  const { signUp } = useAuth();
  const { t } = useTranslation();
  const router = useRouter();
  const [u, setU] = useState('');
  const [p, setP] = useState('');
  const [country, setCountry] = useState<string>('IN');
  const [loading, setLoading] = useState(false);
  const [tierInfo, setTierInfo] = useState<{ symbol: string; signup_bonus: number; credit_value: number; tier: string } | null>(null);

  // Auto-detect on mount, then peek at the pricing tier so welcome bonus matches
  useEffect(() => {
    const detected = detectCountry();
    setCountry(detected);
  }, []);

  useEffect(() => {
    let alive = true;
    // Lightweight peek: we don't have an auth'd user yet, but the backend's
    // /pricing/me with no auth defaults to T3. To preview the *new* user's
    // tier we just ask the backend by passing country in a header-free GET.
    // Cheapest path: hardcode tier preview client-side using same map shape.
    const T1 = new Set(['US','CA','GB','AU','NZ','JP','KR','SG','AE','SA','QA','KW','BH','OM','IE','DE','FR','IT','ES','NL','CH','SE','NO','DK','FI','AT','BE','PT','IS','LU','MT','CY','EE','LV','LT','SI','SK','GR','HR','IL','HK','TW']);
    const T2 = new Set(['BR','MX','AR','CL','CO','PE','UY','TR','ZA','MY','TH','PH','VN','ID','PL','CZ','HU','RO','BG','RS','RU','CN','KZ','UA','BY']);
    let tier: 'T1' | 'T2' | 'T3' = T1.has(country) ? 'T1' : T2.has(country) ? 'T2' : 'T3';
    const preview = {
      T1: { symbol: '$',  signup_bonus: 18,  credit_value: 0.50, tier: 'T1' },
      T2: { symbol: '$',  signup_bonus: 15,  credit_value: 0.05, tier: 'T2' },
      T3: { symbol: '₹',  signup_bonus: 100, credit_value: 1.00, tier: 'T3' },
    } as const;
    if (alive) setTierInfo(preview[tier]);
    return () => { alive = false; };
  }, [country]);

  const onSubmit = async () => {
    if (u.length < 3) { Alert.alert(t('signup.usernameShort'), t('signup.usernameShortMsg')); return; }
    if (p.length < 6) { Alert.alert(t('signup.passwordShort'), t('signup.passwordShortMsg')); return; }
    setLoading(true);
    try {
      await signUp(u.trim(), p, country);
      router.replace('/(tabs)/map');
    } catch (e: any) {
      Alert.alert(t('signup.signupFailed'), e?.response?.data?.detail || t('common.tryAgain'));
    } finally { setLoading(false); }
  };

  const onChangeCountry = () => {
    // Simple inline picker — covers the markets we support; "Other" falls back to IN
    const options = ['US', 'GB', 'CA', 'AU', 'DE', 'FR', 'AE', 'SG', 'JP', 'KR', 'BR', 'MX', 'PH', 'TH', 'ID', 'IN', 'PK', 'BD', 'NG', 'KE'];
    Alert.alert(
      t('signup.selectCountry'),
      t('signup.selectCountryMsg'),
      options.map(cc => ({ text: `${flagEmoji(cc)}  ${cc}`, onPress: () => setCountry(cc) })).concat([{ text: t('common.cancel'), onPress: () => {} }] as any),
    );
  };

  const bonusLabel = useMemo(() => {
    if (!tierInfo) return '+100 CREDITS';
    return `+${formatPrice(tierInfo.signup_bonus, { tier: tierInfo.tier as any, country_code: country, currency: tierInfo.symbol === '$' ? 'USD' : 'INR', symbol: tierInfo.symbol, credit_value: tierInfo.credit_value, photo_cost: 0, photo_reward: 0, video_cost: 0, video_reward: 0, min_topup_credits: 0, signup_bonus: 0, reaction_bonus: 0, bounty_ladder: [] })} ${t('signup.welcome')}`;
  }, [tierInfo, country, t]);

  return (
    <SafeAreaView style={s.container}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <View style={s.content}>
          <Text style={s.brand}>{t('signup.brand')}</Text>
          <Text style={s.tagline}>{t('signup.tagline')}</Text>

          {/* Country chip */}
          <TouchableOpacity testID="signup-country-chip" onPress={onChangeCountry} style={s.countryChip}>
            <Text style={{ fontSize: 18 }}>{flagEmoji(country)}</Text>
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={s.countryLabel}>{t('signup.country')}</Text>
              <Text style={s.countryValue}>{country} · {tierInfo?.tier || 'T3'}</Text>
            </View>
            <Text style={s.countryChange}>{t('signup.change')}</Text>
          </TouchableOpacity>

          <View style={s.bonus}>
            <Text style={{ color: C.primary, fontSize: 12, letterSpacing: 1.5, fontWeight: '800' }}>{bonusLabel}</Text>
            <Text style={{ color: C.textMuted, fontSize: 11, marginTop: 4 }}>{t('signup.welcomeBonusSub')}</Text>
          </View>

          <View style={s.form}>
            <Text style={s.label}>{t('signup.username')}</Text>
            <TextInput testID="signup-username-input" value={u} onChangeText={setU} autoCapitalize="none" placeholder={t('signup.usernamePlaceholder')} placeholderTextColor="#555" style={s.input} />
            <Text style={[s.label, { marginTop: 20 }]}>{t('signup.password')}</Text>
            <TextInput testID="signup-password-input" value={p} onChangeText={setP} secureTextEntry placeholder={t('signup.passwordPlaceholder')} placeholderTextColor="#555" style={s.input} />
            <TouchableOpacity testID="signup-submit-button" style={s.btn} onPress={onSubmit} disabled={loading}>
              {loading ? <ActivityIndicator color="#FFFFFF" /> : <Text style={s.btnText}>{t('signup.createAccount')}</Text>}
            </TouchableOpacity>
            <Text style={s.legalDisclaimer}>
              {t('signup.agreePrefix')}{' '}
              <Link href="/profile/terms" asChild><Text style={s.legalLink}>{t('signup.terms')}</Text></Link>
              {' '}{t('signup.and')}{' '}
              <Link href="/profile/privacy" asChild><Text style={s.legalLink}>{t('signup.privacy')}</Text></Link>.
            </Text>
            <Link href="/(auth)/login" asChild>
              <TouchableOpacity testID="go-to-login-link" style={{ marginTop: 20, alignItems: 'center' }}>
                <Text style={{ color: C.textMuted }}>{t('signup.haveOne')} <Text style={{ color: C.primary }}>{t('signup.signIn')}</Text></Text>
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
  countryChip: { marginTop: 20, flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: 12, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface },
  countryLabel: { color: C.textMuted, fontSize: 9, letterSpacing: 1.5, fontWeight: '700' },
  countryValue: { color: C.text, fontSize: 13, fontWeight: '800', marginTop: 2 },
  countryChange: { color: C.primary, fontSize: 11, fontWeight: '800' },
  bonus: { marginTop: 14, padding: 14, borderWidth: 1, borderColor: C.primary, borderRadius: 12, backgroundColor: 'rgba(22,163,74,0.06)' },
  form: { marginTop: 24 },
  label: { color: C.textMuted, fontSize: 11, letterSpacing: 2, fontWeight: '700' },
  input: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.borderStrong, color: C.text, padding: 14, borderRadius: 10, marginTop: 8, fontSize: 16 },
  btn: { backgroundColor: C.primary, padding: 16, borderRadius: 999, marginTop: 28, alignItems: 'center' },
  btnText: { color: '#FFFFFF', fontWeight: '900', letterSpacing: 1 },
  legalDisclaimer: { color: C.textMuted, fontSize: 11, textAlign: 'center', marginTop: 14, lineHeight: 17, paddingHorizontal: 8 },
  legalLink: { color: C.primary, fontWeight: '700', textDecorationLine: 'underline' },
});
