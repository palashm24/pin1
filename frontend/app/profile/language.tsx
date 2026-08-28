import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import ScreenHeader from '../../src/ScreenHeader';
import { Ionicons } from '@expo/vector-icons';
import { C } from '../../src/theme';
import { LANGUAGES, setAppLanguage } from '../../src/i18n';

export default function Language() {
  const { t, i18n } = useTranslation();
  const [selected, setSelected] = useState(i18n.language);

  const pick = async (code: string) => {
    setSelected(code);
    await setAppLanguage(code);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['bottom']}>

      <ScreenHeader title={t('language.title')} />
      <ScrollView style={s.container} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Text style={s.section}>{t('language.select')}</Text>
        {LANGUAGES.map(l => (
          <TouchableOpacity key={l.code} testID={`lang-${l.code}`} style={[s.row, selected === l.code && s.rowActive]} onPress={() => pick(l.code)}>
            <View style={[s.flag, selected === l.code && { backgroundColor: C.primary }]}>
              <Text style={[s.flagText, selected === l.code && { color: '#FFFFFF' }]}>{l.code.slice(0, 2).toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.name}>{l.name}</Text>
              <Text style={s.native}>{l.native}</Text>
            </View>
            {selected === l.code && <Ionicons name="checkmark-circle" size={22} color={C.primary} />}
          </TouchableOpacity>
        ))}
        <Text style={{ color: C.textDim, fontSize: 11, marginTop: 12, textAlign: 'center' }}>
          {t('language.note')}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  section: { color: C.textMuted, fontSize: 11, letterSpacing: 2, fontWeight: '700', marginBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, backgroundColor: C.surface, borderRadius: 14, marginBottom: 8, borderWidth: 1, borderColor: C.border },
  rowActive: { borderColor: C.primary, backgroundColor: C.primarySoft },
  flag: { width: 44, height: 44, borderRadius: 10, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border },
  flagText: { color: C.textMuted, fontWeight: '900', fontSize: 12, letterSpacing: 0.5 },
  name: { color: C.text, fontWeight: '800', fontSize: 14 },
  native: { color: C.textMuted, fontSize: 12, marginTop: 2 },
});
