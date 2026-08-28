import { useState, useCallback, useEffect } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, Alert, TextInput, Modal, Platform } from 'react-native';
import { useFocusEffect, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { useTranslation } from 'react-i18next';
import { C } from '../../src/theme';
import api from '../../src/api';
import { useAuth } from '../../src/auth';
import { usePricing } from '../../src/pricing';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';

// ---------- Payments feature flag ----------
// Test-mode keys are compliance-rejected on both stores. Flip this to true in
// /app/frontend/.env once LIVE Razorpay + Stripe keys are in place.
const PAYMENTS_ENABLED = process.env.EXPO_PUBLIC_PAYMENTS_ENABLED === 'true';

// ---------- Razorpay (T3 / India) packages — backend-defined ----------
const RZP_PACKAGES: { id: '50' | '200' | '500'; credits: number; price: string; tag?: string }[] = [
  { id: '50', credits: 50, price: '₹49' },
  { id: '200', credits: 200, price: '₹179', tag: 'POPULAR' },
  { id: '500', credits: 500, price: '₹399', tag: 'BEST VALUE' },
];

// ---------- Stripe (T1/T2) packages — backend authoritative ----------
type StripePack = { id: 'small' | 'medium' | 'large'; credits: number; amount_cents: number; label: string; tag?: string | null };

export default function Wallet() {
  const { refresh } = useAuth();
  const { t } = useTranslation();
  const pricing = usePricing();
  const tier = pricing?.tier;
  const useStripe = PAYMENTS_ENABLED && (tier === 'T1' || tier === 'T2');
  const useRazorpay = PAYMENTS_ENABLED && (tier === 'T3' || !tier); // default to Razorpay flow while pricing loads

  const [bal, setBal] = useState<any>({ promo_balance: 0, cash_balance: 0, upi_id: null });
  const [txns, setTxns] = useState<any[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [wdModal, setWdModal] = useState(false);
  const [upiInput, setUpiInput] = useState('');
  const [wdAmount, setWdAmount] = useState('');
  const [stripePacks, setStripePacks] = useState<StripePack[]>([]);

  const load = useCallback(async () => {
    try {
      const [{ data: b }, { data: t }] = await Promise.all([api.get('/wallet/balance'), api.get('/wallet/transactions')]);
      setBal(b); setTxns(t); setUpiInput(b.upi_id || '');
      await refresh();
    } catch {}
  }, [refresh]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  // Load stripe pricing when user is T1/T2
  useEffect(() => {
    if (!useStripe) return;
    let alive = true;
    api.get('/wallet/stripe/packages').then(r => { if (alive) setStripePacks(r.data.packages || []); }).catch(() => {});
    return () => { alive = false; };
  }, [useStripe]);

  // ---------- Razorpay flow (India) ----------
  const loadRazorpayScript = (): Promise<boolean> => new Promise(resolve => {
    if (Platform.OS !== 'web') return resolve(false);
    if (typeof document === 'undefined') return resolve(false);
    if ((window as any).Razorpay) return resolve(true);
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });

  const buyRzp = async (pkg: '50' | '200' | '500') => {
    setBusy(pkg);
    try {
      const { data: order } = await api.post('/wallet/topup', { package: pkg });
      if (Platform.OS === 'web') {
        const ok = await loadRazorpayScript();
        if (!ok) { Alert.alert('Razorpay unavailable', 'Could not load checkout. Check your internet connection.'); setBusy(null); return; }
        const RazorpayCtor = (window as any).Razorpay;
        const opts: any = {
          key: order.key_id, amount: order.amount, currency: order.currency,
          order_id: order.order_id, name: order.name, description: order.description,
          prefill: order.prefill, theme: { color: C.primary },
          handler: async (resp: any) => {
            try {
              const { data: ver } = await api.post('/wallet/topup/verify', {
                razorpay_order_id: resp.razorpay_order_id, razorpay_payment_id: resp.razorpay_payment_id,
                razorpay_signature: resp.razorpay_signature, package: pkg,
              });
              Alert.alert('Payment successful', `+₹${pkg} added. New balance ₹${ver.cash_balance}`);
              await load();
            } catch (e: any) {
              Alert.alert('Verification failed', e?.response?.data?.detail || 'Contact support if amount was debited.');
            }
          },
          modal: { ondismiss: () => setBusy(null) },
        };
        const rzp = new RazorpayCtor(opts);
        rzp.on('payment.failed', (resp: any) => { Alert.alert('Payment failed', resp?.error?.description || 'Try again'); setBusy(null); });
        rzp.open();
        return;
      }
      Alert.alert('Use a browser to pay', "In-app payments require the production build. For now, open pin1 in your phone's browser to top up.");
    } catch (e: any) {
      Alert.alert('Top-up failed', e?.response?.data?.detail || 'Try again');
    } finally {
      setTimeout(() => setBusy(null), 0);
    }
  };

  // ---------- Stripe flow (Global T1/T2) ----------
  const buyStripe = async (pkg: 'small' | 'medium' | 'large') => {
    setBusy(pkg);
    try {
      // origin lets backend build accurate return URLs that come back to THIS device's preview origin
      const origin = typeof window !== 'undefined' && window.location ? window.location.origin : undefined;
      const { data } = await api.post('/wallet/stripe/checkout', { package: pkg, origin });
      const url: string = data.checkout_url;
      if (!url) throw new Error('No checkout URL returned');

      if (Platform.OS === 'web') {
        // Same-tab redirect — Stripe will redirect back to /payment/success
        window.location.href = url;
        return;
      }
      // Native: open in in-app browser. When user returns we poll status.
      const result = await WebBrowser.openAuthSessionAsync(url, undefined);
      // After dismissal, route to success screen to confirm via backend polling
      router.push({ pathname: '/payment/success', params: { session_id: data.session_id } });
      void result; // suppress unused
    } catch (e: any) {
      Alert.alert('Top-up failed', e?.response?.data?.detail || e?.message || 'Try again');
    } finally {
      setTimeout(() => setBusy(null), 0);
    }
  };

  // ---------- Withdraw (India / Razorpay UPI — MOCKED) ----------
  const saveUpi = async () => {
    if (upiInput.trim().length < 3) { Alert.alert('Invalid UPI'); return; }
    try {
      await api.post('/wallet/bank', { upi_id: upiInput.trim() });
      Alert.alert('UPI saved', `Payouts will be sent to ${upiInput.trim()}`);
      await load();
    } catch (e: any) {
      Alert.alert('Save failed', e?.response?.data?.detail || 'Try again');
    }
  };

  const withdraw = async () => {
    const amt = parseInt(wdAmount, 10);
    if (!amt || amt < 50) { Alert.alert('Minimum ₹50'); return; }
    if (amt > bal.cash_balance) { Alert.alert('Insufficient cash balance', 'Only Cash balance can be withdrawn. Promo credits stay in-app.'); return; }
    if (!bal.upi_id) { Alert.alert('Add UPI first'); return; }
    try {
      const { data } = await api.post('/wallet/withdraw', { amount: amt });
      Alert.alert('Payout sent (MOCK)', `₹${data.amount} → ${data.upi_id}\nRef: ${data.payout_id}`);
      setWdAmount(''); setWdModal(false); await load();
    } catch (e: any) {
      Alert.alert('Failed', e?.response?.data?.detail || 'Try again');
    }
  };

  const sym = pricing?.symbol || '₹';
  const cashLabel = `${sym}${bal.cash_balance}`;

  return (
    <SafeAreaView style={s.container} edges={['top']}>
      <FlatList
        data={txns}
        keyExtractor={(t) => t.id}
        ListHeaderComponent={
          <View>
            {/* DUAL BALANCE CARDS */}
            <Animated.View entering={FadeInDown.duration(500)} style={s.dualWrap}>
              <View style={s.balCard}>
                <View style={s.balHeader}><Ionicons name="gift" size={14} color="#FFFFFF" /><Text style={s.balLabel}>{t('wallet.promo')}</Text></View>
                <Text style={s.balValue} testID="promo-balance">{bal.promo_balance}</Text>
                <Text style={s.balSub}>{t('wallet.inAppOnly')}</Text>
              </View>
              <View style={[s.balCard, { backgroundColor: C.secondary }]}>
                <View style={s.balHeader}><Ionicons name="cash" size={14} color="#FFFFFF" /><Text style={s.balLabel}>{t('wallet.cash')}</Text></View>
                <Text style={s.balValue} testID="cash-balance">{cashLabel}</Text>
                <Text style={s.balSub}>{t('wallet.withdrawable')}</Text>
              </View>
            </Animated.View>

            <View style={s.infoBanner}>
              <Ionicons name="information-circle" size={14} color={C.textMuted} />
              <Text style={s.infoText}>{t('wallet.info')}</Text>
            </View>

            {/* Payments-disabled banner — hides top-up + withdrawal when running with
                TEST payment keys (Apple / Play policy requires LIVE keys before shipping). */}
            {!PAYMENTS_ENABLED && (
              <View style={s.comingSoonCard} testID="payments-coming-soon">
                <View style={s.comingSoonIcon}>
                  <Ionicons name="hourglass" size={22} color={C.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.comingSoonTitle}>{t('wallet.comingSoonTitle')}</Text>
                  <Text style={s.comingSoonSub}>
                    {t('wallet.comingSoonSub')}
                  </Text>
                </View>
              </View>
            )}

            {/* TOP UP — Razorpay (T3 / India) */}
            {useRazorpay && (
              <>
                <Animated.Text entering={FadeInUp.delay(120).duration(500)} style={s.section}>{t('wallet.addCash')}</Animated.Text>
                <Animated.View entering={FadeInUp.delay(160).duration(500)} style={s.pkgs}>
                  {RZP_PACKAGES.map(p => (
                    <TouchableOpacity key={p.id} testID={`topup-package-${p.id}`} style={s.pkg} onPress={() => buyRzp(p.id)} disabled={busy !== null}>
                      {p.tag && <Text style={s.pkgTag}>{p.tag}</Text>}
                      <Text style={s.pkgCredits}>₹{p.credits}</Text>
                      <Text style={s.pkgCreditsLabel}>cash</Text>
                      <Text style={s.pkgPrice}>{busy === p.id ? '...' : p.price}</Text>
                    </TouchableOpacity>
                  ))}
                </Animated.View>
                <Text style={s.smallNote}>Powered by Razorpay · UPI · Cards · Net banking</Text>
              </>
            )}

            {/* TOP UP — Stripe (T1/T2 global) */}
            {useStripe && stripePacks.length > 0 && (
              <>
                <Animated.Text entering={FadeInUp.delay(120).duration(500)} style={s.section}>{t('wallet.addCash')}</Animated.Text>
                <Animated.View entering={FadeInUp.delay(160).duration(500)} style={s.pkgs}>
                  {stripePacks.map(p => (
                    <TouchableOpacity key={p.id} testID={`stripe-topup-${p.id}`} style={s.pkg} onPress={() => buyStripe(p.id)} disabled={busy !== null}>
                      {p.tag && <Text style={s.pkgTag}>{p.tag}</Text>}
                      <Text style={s.pkgCredits}>{p.credits}</Text>
                      <Text style={s.pkgCreditsLabel}>credits</Text>
                      <Text style={s.pkgPrice}>{busy === p.id ? '...' : p.label}</Text>
                    </TouchableOpacity>
                  ))}
                </Animated.View>
                <Text style={s.smallNote}>Powered by Stripe · Cards · Apple Pay · Google Pay</Text>
              </>
            )}

            {/* WITHDRAW — India only for now */}
            {useRazorpay && (
              <>
                <Text style={s.section}>{t('wallet.withdrawCash')}</Text>
                <View style={s.wdCard}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Ionicons name="card" size={20} color={C.primary} />
                    <View style={{ flex: 1 }}>
                      <Text style={s.wdTitle}>{t('wallet.upiId')}</Text>
                      <Text style={s.wdSub}>{bal.upi_id || t('wallet.notSet')}</Text>
                    </View>
                  </View>
                  <TextInput value={upiInput} onChangeText={setUpiInput} placeholder="yourname@upi" placeholderTextColor={C.textDim} style={s.wdInput} autoCapitalize="none" />
                  <TouchableOpacity style={s.wdSave} onPress={saveUpi}>
                    <Text style={s.wdSaveText}>{t('wallet.saveUpi')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity testID="open-withdraw" style={[s.btnPrimary, !bal.upi_id && { opacity: 0.5 }]} onPress={() => setWdModal(true)} disabled={!bal.upi_id || bal.cash_balance < 50}>
                    <Ionicons name="arrow-down-circle" size={18} color="#FFFFFF" />
                    <Text style={s.btnText}>{t('wallet.withdrawMin')}</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}

            {useStripe && (
              <>
                <Text style={s.section}>{t('wallet.withdrawCash')}</Text>
                <View style={s.wdCard}>
                  <Text style={{ color: C.textMuted, fontSize: 12, lineHeight: 18 }}>
                    Withdrawals for {pricing?.country_code} are coming soon. Your cash credits remain spendable inside pin1.
                  </Text>
                </View>
              </>
            )}

            <Text style={s.section}>{t('wallet.history')}</Text>
          </View>
        }
        renderItem={({ item }) => (
          <View style={s.txn}>
            <View style={{ flex: 1 }}>
              <Text style={s.txnType}>{item.type.replace(/_/g, ' ').toUpperCase()}</Text>
              <Text style={s.txnDate}>{new Date(item.created_at).toLocaleString()}</Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={[s.txnAmount, { color: item.amount >= 0 ? C.primary : C.danger }]}>
                {item.amount >= 0 ? '+' : ''}{item.amount}
              </Text>
              <Text style={s.txnBucket}>{(item.balance_type || 'promo').toUpperCase()}</Text>
            </View>
          </View>
        )}
        ListEmptyComponent={<Text style={{ color: C.textMuted, textAlign: 'center', padding: 24 }}>{t('wallet.noTransactions')}</Text>}
        contentContainerStyle={{ padding: 16 }}
      />

      <Modal visible={wdModal} animationType="slide" transparent onRequestClose={() => setWdModal(false)}>
        <View style={s.modalWrap}>
          <View style={s.modal}>
            <Text style={s.modalTitle}>{t('wallet.withdrawToUpi')}</Text>
            <Text style={s.modalSub}>{t('wallet.to', { upi: bal.upi_id })}</Text>
            <Text style={s.modalSub}>{t('wallet.available', { n: bal.cash_balance })}</Text>
            <TextInput value={wdAmount} onChangeText={setWdAmount} keyboardType="numeric" placeholder={t('wallet.amountPlaceholder')} placeholderTextColor={C.textDim} style={s.modalInput} />
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
              <TouchableOpacity style={[s.btnGhost, { flex: 1 }]} onPress={() => setWdModal(false)}>
                <Text style={s.btnGhostText}>{t('wallet.cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity testID="confirm-withdraw" style={[s.btnPrimary, { flex: 2 }]} onPress={withdraw}>
                <Text style={s.btnText}>{t('wallet.withdrawNow')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  dualWrap: { flexDirection: 'row', gap: 10 },
  balCard: { flex: 1, padding: 18, borderRadius: 18, backgroundColor: C.primary, gap: 6 },
  balHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  balLabel: { color: '#FFFFFF', fontSize: 10, letterSpacing: 2, fontWeight: '800' },
  balValue: { color: '#FFFFFF', fontSize: 36, fontWeight: '900', letterSpacing: -1 },
  balSub: { color: 'rgba(255,255,255,0.8)', fontSize: 10, letterSpacing: 1 },
  infoBanner: { flexDirection: 'row', gap: 8, padding: 10, marginTop: 12, backgroundColor: C.surface, borderRadius: 10, borderWidth: 1, borderColor: C.border },
  comingSoonCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 16, marginTop: 14, borderRadius: 14, backgroundColor: C.primarySoft, borderWidth: 1, borderColor: C.primary + '40' },
  comingSoonIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  comingSoonTitle: { color: C.text, fontSize: 14, fontWeight: '900', letterSpacing: 0.3 },
  comingSoonSub: { color: C.textMuted, fontSize: 12, lineHeight: 18, marginTop: 4 },
  infoText: { color: C.textMuted, fontSize: 11, flex: 1, lineHeight: 16 },
  section: { color: C.textMuted, fontSize: 11, letterSpacing: 2, fontWeight: '700', marginTop: 22, marginBottom: 10 },
  pkgs: { flexDirection: 'row', gap: 10 },
  pkg: { flex: 1, padding: 14, backgroundColor: C.surface, borderRadius: 14, borderWidth: 1, borderColor: C.border, alignItems: 'center' },
  pkgTag: { color: C.primary, fontSize: 9, fontWeight: '900', letterSpacing: 1, marginBottom: 4 },
  pkgCredits: { color: C.text, fontSize: 26, fontWeight: '900' },
  pkgCreditsLabel: { color: C.textMuted, fontSize: 10, letterSpacing: 1 },
  pkgPrice: { color: C.primary, fontSize: 16, fontWeight: '800', marginTop: 8 },
  smallNote: { color: C.textMuted, fontSize: 10, letterSpacing: 1, marginTop: 6, paddingHorizontal: 4 },
  wdCard: { padding: 14, backgroundColor: C.surface, borderRadius: 14, borderWidth: 1, borderColor: C.border, gap: 10 },
  wdTitle: { color: C.text, fontWeight: '800', fontSize: 13 },
  wdSub: { color: C.textMuted, fontSize: 12 },
  wdInput: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: C.border, padding: 12, borderRadius: 10, color: C.text },
  wdSave: { padding: 10, borderRadius: 999, borderWidth: 1, borderColor: C.secondary, alignItems: 'center' },
  wdSaveText: { color: C.secondary, fontWeight: '800', fontSize: 11, letterSpacing: 1 },
  btnPrimary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 14, borderRadius: 999, backgroundColor: C.primary },
  btnText: { color: '#FFFFFF', fontWeight: '900', letterSpacing: 1 },
  btnGhost: { padding: 14, borderRadius: 999, borderWidth: 1, borderColor: C.border, alignItems: 'center' },
  btnGhostText: { color: C.text, fontWeight: '800' },
  txn: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 14, backgroundColor: C.surface, borderRadius: 12, marginBottom: 8, borderWidth: 1, borderColor: C.border },
  txnType: { color: C.text, fontWeight: '700', fontSize: 12, letterSpacing: 0.5 },
  txnDate: { color: C.textMuted, fontSize: 11, marginTop: 2 },
  txnAmount: { fontSize: 18, fontWeight: '900' },
  txnBucket: { color: C.textDim, fontSize: 9, letterSpacing: 1, fontWeight: '800' },
  modalWrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modal: { backgroundColor: C.bg, padding: 24, borderTopLeftRadius: 20, borderTopRightRadius: 20, gap: 8 },
  modalTitle: { color: C.text, fontSize: 18, fontWeight: '900', letterSpacing: 0.5 },
  modalSub: { color: C.textMuted, fontSize: 12 },
  modalInput: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, padding: 14, borderRadius: 10, color: C.text, fontSize: 18, fontWeight: '800', marginTop: 12 },
});
