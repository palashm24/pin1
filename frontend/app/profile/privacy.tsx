/**
 * Privacy Policy — in-app screen. Shows a brief summary and opens the full
 * hosted policy in the device browser. Also linked at signup.
 */
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { C } from '../../src/theme';

const BASE = process.env.EXPO_PUBLIC_BACKEND_URL || '';
const FULL_URL = `${BASE}/api/legal/privacy`;

export default function PrivacyScreen() {
  const router = useRouter();
  const open = () => WebBrowser.openBrowserAsync(FULL_URL).catch(() => {});

  return (
    <SafeAreaView style={s.wrap} edges={['top']}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} testID="privacy-back"><Ionicons name="arrow-back" size={22} color={C.text} /></TouchableOpacity>
        <Text style={s.title}>PRIVACY POLICY</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
        <View style={s.summary}>
          <Ionicons name="shield-checkmark" size={22} color={C.primary} />
          <Text style={s.summaryTitle}>Quick summary</Text>
          <Text style={s.p}>We only collect what we need to run pin1: your account details, your location (when you use the map), any photos or videos you take with pin1, and payment info handled by our payment providers (Stripe / Razorpay).</Text>
          <Text style={s.p}><Text style={s.strong}>We do not sell your data.</Text> You can delete your account anytime from Profile → Delete Account.</Text>
        </View>

        <Bullet icon="person-circle" text="Account: username, hashed password, optional email (Google Sign-In)." />
        <Bullet icon="location" text="Location: only while you use the map. Background alerts are opt-in and processed on-device." />
        <Bullet icon="camera" text="Media: photos/videos you take are AI-moderated for safety before delivery. Public Spot posts auto-expire in 24h." />
        <Bullet icon="card" text="Payments: Stripe / Razorpay handle card and UPI details — pin1 never sees them." />
        <Bullet icon="stats-chart" text="Analytics: only in-app counters (streaks, badges). No third-party ad trackers." />
        <Bullet icon="trash" text="Deletion: Profile → Delete Account. Instant PII scrub, irreversible." />

        <TouchableOpacity onPress={open} testID="open-full-privacy" style={s.cta}>
          <Ionicons name="open-outline" size={18} color="#FFFFFF" />
          <Text style={s.ctaText}>OPEN FULL POLICY</Text>
        </TouchableOpacity>

        <Text style={s.small}>Full policy hosted at {FULL_URL.replace(/^https?:\/\//, '')}</Text>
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
