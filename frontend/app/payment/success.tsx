import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { C } from '../../src/theme';
import api from '../../src/api';
import { useAuth } from '../../src/auth';

export default function PaymentSuccess() {
  const { session_id } = useLocalSearchParams<{ session_id?: string }>();
  const { refresh } = useAuth();
  const [status, setStatus] = useState<'checking' | 'paid' | 'pending'>('checking');
  const [credits, setCredits] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    let tries = 0;

    const check = async () => {
      if (!session_id) { setStatus('pending'); return; }
      try {
        const { data } = await api.get(`/wallet/stripe/session/${session_id}`);
        if (cancelled) return;
        if (data.status === 'paid') {
          setStatus('paid');
          setCredits(data.credits);
          await refresh();
          return;
        }
      } catch {}
      tries += 1;
      if (tries < 8 && !cancelled) setTimeout(check, 1500);
      else if (!cancelled) setStatus('pending');
    };

    check();
    return () => { cancelled = true; };
  }, [session_id, refresh]);

  const goBack = () => router.replace('/(tabs)/wallet');

  return (
    <SafeAreaView style={s.wrap}>
      <View style={s.card}>
        {status === 'checking' && (
          <>
            <ActivityIndicator color={C.primary} size="large" />
            <Text style={s.title}>Confirming payment…</Text>
            <Text style={s.sub}>Hang on while Stripe lets us know.</Text>
          </>
        )}
        {status === 'paid' && (
          <>
            <View style={s.iconWrap}>
              <Ionicons name="checkmark-circle" size={72} color={C.primary} />
            </View>
            <Text style={s.title}>Payment successful</Text>
            <Text style={s.sub}>
              {credits ? `+${credits} credits added to your cash wallet.` : 'Wallet updated.'}
            </Text>
          </>
        )}
        {status === 'pending' && (
          <>
            <Ionicons name="time" size={64} color={C.textMuted} />
            <Text style={s.title}>Almost there</Text>
            <Text style={s.sub}>
              Payment is still being processed. Your wallet will update automatically — usually within a minute.
            </Text>
          </>
        )}
        <TouchableOpacity style={s.btn} onPress={goBack}>
          <Text style={s.btnText}>BACK TO WALLET</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 420, padding: 28, borderRadius: 20, backgroundColor: C.surface, alignItems: 'center', gap: 12, borderWidth: 1, borderColor: C.border },
  iconWrap: { marginBottom: 4 },
  title: { color: C.text, fontSize: 22, fontWeight: '900', textAlign: 'center', marginTop: 8 },
  sub: { color: C.textMuted, fontSize: 13, textAlign: 'center', lineHeight: 20 },
  btn: { marginTop: 18, backgroundColor: C.primary, paddingVertical: 14, paddingHorizontal: 32, borderRadius: 999 },
  btnText: { color: '#FFFFFF', fontWeight: '900', letterSpacing: 1 },
});
