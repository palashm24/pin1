/**
 * Delete Account — Apple App Store 5.1.1(v) requirement.
 * Users can permanently delete their account from within the app.
 */
import { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, TextInput, Alert, ActivityIndicator, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { C } from '../../src/theme';
import api from '../../src/api';
import { useAuth } from '../../src/auth';

const CONFIRM_PHRASE = 'delete my account';

export default function DeleteAccount() {
  const router = useRouter();
  const { signOut, user, isGuest } = useAuth();
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (confirmation.trim().toLowerCase() !== CONFIRM_PHRASE) {
      Alert.alert('Type the phrase exactly', `Please type "${CONFIRM_PHRASE}" to confirm.`);
      return;
    }
    Alert.alert(
      'Delete account permanently?',
      "This is irreversible. Your account, saved locations, availability, and all promo credits will be removed. Historical spot posts stay in other users' feeds but will show as posted by a deleted user.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete forever', style: 'destructive', onPress: async () => {
            setBusy(true);
            try {
              const { data } = await api.post('/user/delete-account', { confirmation: CONFIRM_PHRASE });
              Alert.alert('Account deleted', data.message || 'Your account has been deleted.', [
                { text: 'OK', onPress: async () => { await signOut(); router.replace('/(auth)/login'); } },
              ]);
            } catch (e: any) {
              Alert.alert('Could not delete', e?.response?.data?.detail || 'Try again');
            } finally { setBusy(false); }
          },
        },
      ],
    );
  };

  return (
    <SafeAreaView style={s.wrap} edges={['top']}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} testID="delete-account-back"><Ionicons name="arrow-back" size={22} color={C.text} /></TouchableOpacity>
        <Text style={s.title}>DELETE ACCOUNT</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 20 }}>
        <View style={s.iconWrap}>
          <Ionicons name="warning" size={44} color={C.danger} />
        </View>
        <Text style={s.heading}>This action cannot be undone</Text>
        <Text style={s.sub}>
          You are about to permanently delete{'\n'}
          <Text style={s.username}>{user?.username || 'your account'}</Text>
        </Text>

        <View style={s.card}>
          <Text style={s.cardTitle}>What will happen</Text>
          <Row icon="close-circle" color={C.danger} text="Your username, email, and login will be permanently erased." />
          <Row icon="close-circle" color={C.danger} text="All promo credits will be forfeited (they are not withdrawable)." />
          <Row icon="close-circle" color={C.danger} text="Your location, availability, and UPI details are wiped." />
          <Row icon="close-circle" color={C.danger} text="You'll be signed out of all devices immediately." />
          <View style={s.divider} />
          <Row icon="alert-circle-outline" color={C.warning} text="Photo & video posts you've published stay live for the rest of their 24h window but will show as posted by a deleted user." />
          <Row icon="alert-circle-outline" color={C.warning} text="Transaction history is retained (7 years) for legal & tax compliance, but anonymized." />
          <View style={s.divider} />
          <Row icon="information-circle-outline" color={C.textMuted} text="If your Cash Wallet has a positive balance, please withdraw it first. Deletion will be blocked until the balance is zero." />
        </View>

        {!isGuest && (
          <>
            <Text style={s.label}>Type "<Text style={{ fontWeight: '900', color: C.danger }}>{CONFIRM_PHRASE}</Text>" below to enable the delete button.</Text>
            <TextInput
              testID="delete-confirmation-input"
              value={confirmation}
              onChangeText={setConfirmation}
              placeholder={CONFIRM_PHRASE}
              placeholderTextColor={C.textDim}
              style={s.input}
              autoCapitalize="none"
              autoCorrect={false}
            />
          </>
        )}

        <TouchableOpacity
          testID="delete-account-submit"
          disabled={busy || confirmation.trim().toLowerCase() !== CONFIRM_PHRASE}
          onPress={submit}
          style={[s.deleteBtn, (busy || confirmation.trim().toLowerCase() !== CONFIRM_PHRASE) && { opacity: 0.4 }]}
        >
          {busy ? <ActivityIndicator color="#FFFFFF" /> : (
            <>
              <Ionicons name="trash" size={18} color="#FFFFFF" />
              <Text style={s.deleteText}>DELETE MY ACCOUNT FOREVER</Text>
            </>
          )}
        </TouchableOpacity>

        <TouchableOpacity onPress={() => router.back()} style={s.cancelBtn}>
          <Text style={s.cancelText}>Actually, keep my account</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({ icon, color, text }: { icon: any; color: string; text: string }) {
  return (
    <View style={s.row}>
      <Ionicons name={icon} size={16} color={color} />
      <Text style={s.rowText}>{text}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: C.bg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingBottom: 12, borderBottomWidth: 1, borderColor: C.border },
  title: { color: C.text, fontWeight: '900', letterSpacing: 1.5, fontSize: 13 },
  iconWrap: { alignSelf: 'center', width: 76, height: 76, borderRadius: 38, backgroundColor: C.dangerSoft, alignItems: 'center', justifyContent: 'center', marginTop: 12, marginBottom: 16 },
  heading: { color: C.text, fontSize: 22, fontWeight: '900', textAlign: 'center', letterSpacing: 0.3 },
  sub: { color: C.textMuted, fontSize: 14, textAlign: 'center', marginTop: 6, marginBottom: 20, lineHeight: 22 },
  username: { color: C.text, fontWeight: '900' },
  card: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 16, padding: 16, gap: 12, marginBottom: 20 },
  cardTitle: { color: C.text, fontWeight: '900', letterSpacing: 1, fontSize: 12, marginBottom: 4 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  rowText: { color: C.text, fontSize: 13, lineHeight: 20, flex: 1 },
  divider: { height: 1, backgroundColor: C.border, marginVertical: 4 },
  label: { color: C.textMuted, fontSize: 12, marginBottom: 8, lineHeight: 18 },
  input: { backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: C.danger, padding: 14, borderRadius: 12, color: C.text, fontSize: 14, marginBottom: 20 },
  deleteBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: C.danger, paddingVertical: 16, borderRadius: 999 },
  deleteText: { color: '#FFFFFF', fontWeight: '900', letterSpacing: 1 },
  cancelBtn: { padding: 16, alignItems: 'center', marginTop: 8 },
  cancelText: { color: C.primary, fontWeight: '700', fontSize: 14 },
});
