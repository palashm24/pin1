import React, { useState } from 'react';
import { View, Text, Modal, TouchableOpacity, StyleSheet, TextInput, Image, Alert, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { C } from './theme';
import api from './api';

export default function SpotPublishModal({
  visible,
  request,
  onClose,
  onPublished,
}: {
  visible: boolean;
  request: any;
  onClose: () => void;
  onPublished: () => void;
}) {
  const [caption, setCaption] = useState<string>(request?.note || '');
  const [submitting, setSubmitting] = useState(false);

  const publish = async () => {
    setSubmitting(true);
    try {
      await api.post('/spot/publish', { request_id: request.id, caption: caption.slice(0, 140) });
      setSubmitting(false);
      onPublished();
    } catch (e: any) {
      setSubmitting(false);
      Alert.alert('Could not publish', e?.response?.data?.detail || 'Try again');
    }
  };

  if (!request) return null;

  return (
    <Modal animationType="slide" transparent visible={visible} onRequestClose={onClose}>
      <View style={s.backdrop}>
        <View style={s.sheet}>
          <View style={s.handle} />

          <View style={s.headerRow}>
            <View style={s.iconBadge}>
              <Ionicons name="globe-outline" size={18} color={C.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.title}>Share this moment</Text>
              <Text style={s.sub}>Publish anonymously to the public Spot Feed</Text>
            </View>
            <TouchableOpacity onPress={onClose} testID="spot-publish-skip">
              <Ionicons name="close" size={24} color={C.textMuted} />
            </TouchableOpacity>
          </View>

          {/* Preview */}
          {request.media_type === 'photo' && request.media_base64 ? (
            <Image source={{ uri: request.media_base64 }} style={s.preview} resizeMode="cover" />
          ) : (
            <View style={[s.preview, { backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }]}>
              <Ionicons name="videocam" size={36} color="#FFFFFF" />
              <Text style={{ color: '#FFFFFF', marginTop: 6, letterSpacing: 1.5, fontWeight: '800', fontSize: 11 }}>VIDEO</Text>
            </View>
          )}

          <Text style={s.label}>CAPTION (optional)</Text>
          <TextInput
            value={caption}
            onChangeText={(t) => setCaption(t.slice(0, 140))}
            placeholder="What's happening here?"
            placeholderTextColor={C.textDim}
            style={s.input}
            multiline
            maxLength={140}
            testID="spot-publish-caption"
          />
          <Text style={s.charCount}>{caption.length}/140</Text>

          {/* Perks */}
          <View style={s.perks}>
            <View style={s.perkRow}>
              <Ionicons name="time-outline" size={14} color={C.primary} />
              <Text style={s.perkText}>Auto-vanishes after 24 hours</Text>
            </View>
            <View style={s.perkRow}>
              <Ionicons name="eye-off-outline" size={14} color={C.primary} />
              <Text style={s.perkText}>You stay anonymous · no username shown</Text>
            </View>
            <View style={s.perkRow}>
              <Ionicons name="flash-outline" size={14} color={C.primary} />
              <Text style={s.perkText}>Get +5 promo credits if you hit 10 reactions in 24h</Text>
            </View>
          </View>

          <TouchableOpacity testID="spot-publish-confirm" disabled={submitting} style={[s.btn, submitting && { opacity: 0.6 }]} onPress={publish}>
            {submitting ? <ActivityIndicator color="#FFFFFF" /> : <>
              <Ionicons name="globe" size={18} color="#FFFFFF" />
              <Text style={s.btnText}>PUBLISH TO SPOT FEED</Text>
            </>}
          </TouchableOpacity>

          <TouchableOpacity onPress={onClose}>
            <Text style={s.skip}>Not now</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: C.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingTop: 12, paddingBottom: 28 },
  handle: { alignSelf: 'center', width: 44, height: 5, borderRadius: 999, backgroundColor: C.border, marginBottom: 14 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  iconBadge: { width: 36, height: 36, borderRadius: 12, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' },
  title: { color: C.text, fontSize: 18, fontWeight: '900', letterSpacing: -0.5 },
  sub: { color: C.textMuted, fontSize: 12, marginTop: 2 },
  preview: { width: '100%', aspectRatio: 1.6, borderRadius: 14, backgroundColor: C.surface, marginBottom: 14 },
  label: { color: C.textMuted, fontSize: 10, letterSpacing: 2, fontWeight: '900', marginBottom: 6 },
  input: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, color: C.text, padding: 12, borderRadius: 12, fontSize: 14, minHeight: 64 },
  charCount: { color: C.textDim, fontSize: 10, alignSelf: 'flex-end', marginTop: 4 },
  perks: { backgroundColor: C.primarySoft, padding: 12, borderRadius: 12, gap: 8, marginTop: 14, marginBottom: 16 },
  perkRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  perkText: { color: C.text, fontSize: 12, fontWeight: '600', flex: 1 },
  btn: { backgroundColor: C.primary, padding: 16, borderRadius: 999, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  btnText: { color: '#FFFFFF', fontWeight: '900', letterSpacing: 1 },
  skip: { color: C.textMuted, fontSize: 13, textAlign: 'center', marginTop: 14, fontWeight: '600' },
});
