import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { C } from '../../src/theme';

export default function PaymentCancel() {
  return (
    <SafeAreaView style={s.wrap}>
      <View style={s.card}>
        <Ionicons name="close-circle" size={72} color={C.danger} />
        <Text style={s.title}>Payment cancelled</Text>
        <Text style={s.sub}>No charges were made. You can try again anytime.</Text>
        <TouchableOpacity style={s.btn} onPress={() => router.replace('/(tabs)/wallet')}>
          <Text style={s.btnText}>BACK TO WALLET</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 420, padding: 28, borderRadius: 20, backgroundColor: C.surface, alignItems: 'center', gap: 12, borderWidth: 1, borderColor: C.border },
  title: { color: C.text, fontSize: 22, fontWeight: '900', textAlign: 'center', marginTop: 8 },
  sub: { color: C.textMuted, fontSize: 13, textAlign: 'center', lineHeight: 20 },
  btn: { marginTop: 18, backgroundColor: C.primary, paddingVertical: 14, paddingHorizontal: 32, borderRadius: 999 },
  btnText: { color: '#FFFFFF', fontWeight: '900', letterSpacing: 1 },
});
