/**
 * Terms of Service — in-app screen. Shows the highlights and opens the full
 * hosted terms in the device browser.
 */
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { C } from '../../src/theme';

const BASE = process.env.EXPO_PUBLIC_BACKEND_URL || '';
const FULL_URL = `${BASE}/api/legal/terms`;

export default function TermsScreen() {
  const router = useRouter();
  const open = () => WebBrowser.openBrowserAsync(FULL_URL).catch(() => {});

  return (
    <SafeAreaView style={s.wrap} edges={['top']}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} testID="terms-back"><Ionicons name="arrow-back" size={22} color={C.text} /></TouchableOpacity>
        <Text style={s.title}>TERMS OF SERVICE</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
        <View style={s.summary}>
          <Ionicons name="document-text" size={22} color={C.primary} />
          <Text style={s.summaryTitle}>The short version</Text>
          <Text style={s.p}>Be kind. Don't post anything illegal, sexual, harassing or dangerous. Use pin1 only for lawful purposes.</Text>
          <Text style={s.p}>We can suspend accounts that break these rules. Everything you post belongs to <Text style={s.strong}>you</Text> — you just grant us permission to display it in the app.</Text>
        </View>

        <Bullet icon="checkmark-circle" text="You must be 13+ (16+ in EU) to use pin1." />
        <Bullet icon="ban" text="No nudity, hate speech, threats, spam, or illegal content. AI moderation scans every upload." />
        <Bullet icon="flag" text="Users can report content or accounts. Reports reviewed within 24h." />
        <Bullet icon="wallet" text="Payments processed by Stripe / Razorpay. Promo credits are in-app only; Cash credits can be withdrawn." />
        <Bullet icon="time" text="Spot posts expire after 24h. Alerts expire after 6h (extended by upvotes to 24h max)." />
        <Bullet icon="trash" text="You can delete your account anytime. Deletion is irreversible." />

        <TouchableOpacity onPress={open} testID="open-full-terms" style={s.cta}>
          <Ionicons name="open-outline" size={18} color="#FFFFFF" />
          <Text style={s.ctaText}>OPEN FULL TERMS</Text>
        </TouchableOpacity>

        <Text style={s.small}>Full terms hosted at {FULL_URL.replace(/^https?:\/\//, '')}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function Bullet({ icon, text }: { icon: any; text: string }) {
  return (
    <View style={s.row}>
      <Ionicons name={icon} size={16} color={C.primary} />
      <Text style={s.rowText}>{text}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: C.bg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingBottom: 12, borderBottomWidth: 1, borderColor: C.border },
  title: { color: C.text, fontWeight: '900', letterSpacing: 1.5, fontSize: 13 },
  summary: { backgroundColor: C.primarySoft, borderRadius: 14, padding: 16, gap: 6, marginBottom: 18, borderWidth: 1, borderColor: C.primary + '40' },
  summaryTitle: { color: C.text, fontWeight: '900', letterSpacing: 0.5, fontSize: 14, marginTop: 4 },
  p: { color: C.text, fontSize: 13, lineHeight: 20 },
  strong: { fontWeight: '900', color: C.text },
  row: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 10, padding: 12, marginBottom: 8 },
  rowText: { color: C.text, fontSize: 13, flex: 1, lineHeight: 20 },
  cta: { marginTop: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: C.primary, paddingVertical: 14, borderRadius: 999 },
  ctaText: { color: '#FFFFFF', fontWeight: '900', letterSpacing: 1 },
  small: { color: C.textMuted, fontSize: 11, textAlign: 'center', marginTop: 12 },
});
