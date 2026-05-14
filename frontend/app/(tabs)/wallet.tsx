import { useState, useCallback } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, Alert, ImageBackground, ActivityIndicator } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { C } from '../../src/theme';
import api from '../../src/api';
import { useAuth } from '../../src/auth';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';

const PACKAGES: { id: '50' | '200' | '500'; credits: number; price: string; tag?: string }[] = [
  { id: '50', credits: 50, price: '₹49' },
  { id: '200', credits: 200, price: '₹179', tag: 'POPULAR' },
  { id: '500', credits: 500, price: '₹399', tag: 'BEST VALUE' },
];

export default function Wallet() {
  const { user, refresh } = useAuth();
  const [txns, setTxns] = useState<any[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/wallet/transactions');
      setTxns(data);
      await refresh();
    } catch {}
  }, [refresh]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const buy = async (pkg: '50' | '200' | '500') => {
    setBusy(pkg);
    // MOCKED Razorpay - simulate gateway delay
    await new Promise(r => setTimeout(r, 1500));
    try {
      const { data } = await api.post('/wallet/topup', { package: pkg });
      Alert.alert('Payment successful (MOCK)', `+${pkg} credits added. Balance: ${data.credits}`);
      await load();
    } catch (e: any) {
      Alert.alert('Top-up failed', e?.response?.data?.detail || 'Try again');
    } finally { setBusy(null); }
  };

  return (
    <SafeAreaView style={s.container} edges={['top']}>
      <FlatList
        data={txns}
        keyExtractor={(t) => t.id}
        ListHeaderComponent={
          <View>
            <Animated.View entering={FadeInDown.duration(500)}>
            <ImageBackground
              source={{ uri: 'https://images.unsplash.com/photo-1762009365851-c5b5b1aae3b9?crop=entropy&cs=srgb&fm=jpg&ixid=M3w3NDQ2NDF8MHwxfHNlYXJjaHwyfHxkYXJrJTIwYWJzdHJhY3QlMjBuZW9uJTIwZ2VvbWV0cmljJTIwYmFja2dyb3VuZHxlbnwwfHx8fDE3Nzg2ODYyODh8MA&ixlib=rb-4.1.0&q=85' }}
              style={s.heroBg}
              imageStyle={{ opacity: 0.25, borderRadius: 22 }}
            >
              <View style={s.hero}>
                <Text style={s.heroLabel}>BALANCE</Text>
                <Text style={s.balance} testID="wallet-balance-value">{user?.credits ?? 0}</Text>
                <Text style={s.heroSub}>CREDITS</Text>
              </View>
            </ImageBackground>
            </Animated.View>

            <Animated.Text entering={FadeInUp.delay(150).duration(500)} style={s.section}>TOP UP</Animated.Text>
            <Animated.View entering={FadeInUp.delay(200).duration(500)} style={s.pkgs}>
              {PACKAGES.map(p => (
                <TouchableOpacity key={p.id} testID={`topup-package-${p.id}`} style={s.pkg} onPress={() => buy(p.id)} disabled={busy !== null}>
                  {p.tag && <Text style={s.pkgTag}>{p.tag}</Text>}
                  <Text style={s.pkgCredits}>{p.credits}</Text>
                  <Text style={s.pkgCreditsLabel}>credits</Text>
                  <Text style={s.pkgPrice}>{busy === p.id ? '...' : p.price}</Text>
                </TouchableOpacity>
              ))}
            </Animated.View>
            <Text style={{ color: C.textMuted, fontSize: 10, letterSpacing: 1, marginTop: 8, paddingHorizontal: 16 }}>
              * Razorpay integration is MOCKED in this build
            </Text>

            <Text style={s.section}>HISTORY</Text>
          </View>
        }
        renderItem={({ item }) => (
          <View style={s.txn}>
            <View>
              <Text style={s.txnType}>{item.type.replace('_', ' ').toUpperCase()}</Text>
              <Text style={s.txnDate}>{new Date(item.created_at).toLocaleString()}</Text>
            </View>
            <Text style={[s.txnAmount, { color: item.amount >= 0 ? C.primary : C.danger }]}>
              {item.amount >= 0 ? '+' : ''}{item.amount}
            </Text>
          </View>
        )}
        ListEmptyComponent={<Text style={{ color: C.textMuted, textAlign: 'center', padding: 24 }}>No transactions</Text>}
        contentContainerStyle={{ padding: 16 }}
      />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  heroBg: { height: 180, borderRadius: 20, overflow: 'hidden' },
  hero: { flex: 1, padding: 24, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(5,5,5,0.5)' },
  heroLabel: { color: C.primary, fontSize: 11, letterSpacing: 3, fontWeight: '800' },
  balance: { color: C.text, fontSize: 72, fontWeight: '900', letterSpacing: -3, marginTop: 8 },
  heroSub: { color: C.textMuted, fontSize: 12, letterSpacing: 2 },
  section: { color: C.textMuted, fontSize: 11, letterSpacing: 2, fontWeight: '800', marginTop: 24, marginBottom: 12 },
  pkgs: { flexDirection: 'row', gap: 10 },
  pkg: { flex: 1, padding: 14, backgroundColor: C.surface, borderRadius: 14, borderWidth: 1, borderColor: C.border, alignItems: 'center' },
  pkgTag: { color: C.primary, fontSize: 9, fontWeight: '900', letterSpacing: 1, marginBottom: 4 },
  pkgCredits: { color: C.text, fontSize: 26, fontWeight: '900' },
  pkgCreditsLabel: { color: C.textMuted, fontSize: 10, letterSpacing: 1 },
  pkgPrice: { color: C.primary, fontSize: 16, fontWeight: '800', marginTop: 8 },
  txn: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 14, backgroundColor: C.surface, borderRadius: 12, marginBottom: 8, borderWidth: 1, borderColor: C.border },
  txnType: { color: C.text, fontWeight: '700', fontSize: 12, letterSpacing: 0.5 },
  txnDate: { color: C.textMuted, fontSize: 11, marginTop: 2 },
  txnAmount: { fontSize: 18, fontWeight: '900' },
});
