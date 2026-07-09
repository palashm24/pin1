/**
 * ReportUserSheet — reusable bottom sheet to file a report on another user.
 * Uses backend enum from /user/report/reasons to render reason radio list.
 */
import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, TextInput, Modal, ActivityIndicator, Alert, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { C } from './theme';
import api from './api';

export type ReportContext = {
  target_user_id: string;
  target_username?: string;
  context_type?: 'spot_post' | 'alert' | 'request' | 'profile';
  context_id?: string;
};

type Reason = { id: string; label: string };

export default function ReportUserSheet({
  visible, context, onClose,
}: {
  visible: boolean;
  context: ReportContext | null;
  onClose: (result?: { reported: boolean }) => void;
}) {
  const [reasons, setReasons] = useState<Reason[]>([]);
  const [reason, setReason] = useState<string>('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setReason(''); setDetails('');
    api.get('/user/report/reasons').then(r => setReasons(r.data)).catch(() => {});
  }, [visible]);

  const submit = async () => {
    if (!context) return;
    if (!reason) { Alert.alert('Pick a reason', 'Please select a reason for your report.'); return; }
    setBusy(true);
    try {
      const { data } = await api.post('/user/report', {
        target_user_id: context.target_user_id,
        reason,
        details: details.trim() || undefined,
        context_type: context.context_type,
        context_id: context.context_id,
      });
      Alert.alert(data.already_reported ? 'Already reported' : 'Report submitted', data.message);
      onClose({ reported: true });
    } catch (e: any) {
      Alert.alert('Could not submit', e?.response?.data?.detail || 'Try again');
    } finally { setBusy(false); }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={() => onClose()}>
      <View style={s.backdrop}>
        <View style={s.sheet}>
          <View style={s.handle} />
          <View style={s.header}>
            <View>
              <Text style={s.title}>REPORT USER</Text>
              {context?.target_username && (
                <Text style={s.sub}>@{context.target_username}</Text>
              )}
            </View>
            <TouchableOpacity testID="report-close" onPress={() => onClose()}>
              <Ionicons name="close" size={22} color={C.text} />
            </TouchableOpacity>
          </View>

          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 24 }}>
            <Text style={s.hint}>
              Our team reviews reports within 24 hours. False reports may lead to action against your own account.
            </Text>

            <Text style={s.section}>REASON</Text>
            {reasons.length === 0 ? (
              <ActivityIndicator color={C.primary} style={{ marginVertical: 20 }} />
            ) : (
              reasons.map(r => {
                const active = reason === r.id;
                return (
                  <TouchableOpacity
                    key={r.id}
                    testID={`reason-${r.id}`}
                    onPress={() => setReason(r.id)}
                    style={[s.radio, active && s.radioActive]}
                  >
                    <View style={[s.radioDot, active && s.radioDotActive]}>
                      {active && <Ionicons name="checkmark" size={14} color="#FFFFFF" />}
                    </View>
                    <Text style={[s.radioLabel, active && { color: C.text }]}>{r.label}</Text>
                  </TouchableOpacity>
                );
              })
            )}

            <Text style={s.section}>DETAILS (optional)</Text>
            <TextInput
              testID="report-details-input"
              value={details}
              onChangeText={(v) => setDetails(v.slice(0, 500))}
              placeholder="Anything else our team should know?"
              placeholderTextColor={C.textDim}
              style={s.input}
              multiline
              maxLength={500}
            />
            <Text style={s.counter}>{500 - details.length} chars left</Text>

            <TouchableOpacity
              testID="submit-report"
              disabled={busy || !reason}
              onPress={submit}
              style={[s.submit, (busy || !reason) && { opacity: 0.5 }]}
            >
              {busy ? <ActivityIndicator color="#FFFFFF" /> : (
                <>
                  <Ionicons name="flag" size={16} color="#FFFFFF" />
                  <Text style={s.submitText}>SUBMIT REPORT</Text>
                </>
              )}
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: C.bg, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 20, maxHeight: '90%' },
  handle: { width: 44, height: 4, borderRadius: 2, backgroundColor: C.border, alignSelf: 'center', marginBottom: 8 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  title: { color: C.text, fontWeight: '900', letterSpacing: 1.5, fontSize: 13 },
  sub: { color: C.textMuted, fontSize: 12, marginTop: 2 },
  hint: { color: C.textMuted, fontSize: 11, marginBottom: 6, lineHeight: 16, fontStyle: 'italic' },
  section: { color: C.textMuted, fontSize: 10, letterSpacing: 2, fontWeight: '800', marginTop: 14, marginBottom: 6 },
  radio: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: C.border, marginBottom: 6, backgroundColor: C.surface },
  radioActive: { borderColor: C.primary, backgroundColor: C.primarySoft },
  radioDot: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: C.border, alignItems: 'center', justifyContent: 'center' },
  radioDotActive: { backgroundColor: C.primary, borderColor: C.primary },
  radioLabel: { color: C.textMuted, fontSize: 13, fontWeight: '700', flex: 1 },
  input: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, padding: 12, borderRadius: 10, color: C.text, minHeight: 80, textAlignVertical: 'top', fontSize: 13 },
  counter: { color: C.textMuted, fontSize: 10, alignSelf: 'flex-end', marginTop: 4 },
  submit: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: C.danger, paddingVertical: 14, borderRadius: 999, marginTop: 18 },
  submitText: { color: '#FFFFFF', fontWeight: '900', letterSpacing: 1 },
});
