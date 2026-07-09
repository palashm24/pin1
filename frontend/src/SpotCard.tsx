import React, { useState } from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet, Alert, Linking, Platform, Share } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { C } from './theme';
import api from './api';
import { SpotPost, REACTIONS, timeAgo, timeUntilVanish } from './spot';
import ReportUserSheet from './ReportUserSheet';

const SHARE_BASE = process.env.EXPO_PUBLIC_BACKEND_URL || '';

export default function SpotCard({ post, onChange, onPress }: {
  post: SpotPost;
  onChange?: (next: SpotPost) => void;
  onPress?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [reportSheetOpen, setReportSheetOpen] = useState(false);

  const react = async (code: string) => {
    if (busy) return;
    setBusy(true);
    try {
      Haptics.selectionAsync().catch(() => {});
      const { data } = await api.post('/spot/react', { spot_id: post.id, emoji: code });
      onChange?.(data);
    } catch (e: any) {
      Alert.alert('Could not react', e?.response?.data?.detail || 'Try again');
    } finally { setBusy(false); }
  };

  const flag = () => {
    // Two-step chooser: content vs user. Both actions send different signals to the moderation team.
    Alert.alert('What do you want to report?', 'Pick the type of report — each triggers a different review flow.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'This POST (content)', onPress: () => {
          Alert.alert('Report this post?', 'The post gets auto-hidden once 3 people report it, pending human review.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Report post', style: 'destructive', onPress: async () => {
              try { await api.post('/spot/flag', { spot_id: post.id }); Alert.alert('Thanks', 'Our team will review this post.'); } catch {}
            }},
          ]);
        },
      },
      ...(post.receiver_id ? [{
        text: 'The USER who posted this', onPress: () => setReportSheetOpen(true),
      }] : []),
    ]);
  };

  const remove = () => {
    Alert.alert('Remove your post?', 'Only you (the source) paid for this content. Remove from public feed?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: async () => {
        try {
          await api.delete(`/spot/${post.id}`);
          onChange?.({ ...post, can_remove: false } as any);
          Alert.alert('Removed', 'Post is no longer visible.');
        } catch {}
      }},
    ]);
  };

  const navigate = () => {
    const lat = post.lat, lng = post.lng;
    const url = Platform.select({
      ios: `maps://?daddr=${lat},${lng}`,
      android: `geo:0,0?q=${lat},${lng}(pin1 spot)`,
      default: `https://maps.google.com/?q=${lat},${lng}`,
    });
    Linking.openURL(url!).catch(() => {});
  };

  const sharePost = async () => {
    const url = `${SHARE_BASE}/api/spot/${post.id}/share`;
    const text = post.caption
      ? `"${post.caption}" — captured on pin1`
      : 'Caught this on pin1 — a 24-hour location time-capsule.';
    try {
      Haptics.selectionAsync().catch(() => {});
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && (navigator as any).share) {
        await (navigator as any).share({ title: 'pin1', text, url });
        return;
      }
      if (Platform.OS === 'web') {
        // Fallback: copy to clipboard
        if (typeof navigator !== 'undefined' && navigator.clipboard) {
          await navigator.clipboard.writeText(url);
          Alert.alert('Link copied', 'Share it anywhere — recipients get a rich preview.');
        } else {
          Alert.alert('Share this link', url);
        }
        return;
      }
      // Native iOS/Android system share sheet
      await Share.share({ message: `${text}\n${url}`, url, title: 'pin1' });
    } catch (e: any) {
      // User cancelled — ignore. Any other error: show alert.
      if (e?.message && !/dismiss|cancel/i.test(e.message)) {
        Alert.alert('Could not share', e.message);
      }
    }
  };

  return (
    <TouchableOpacity activeOpacity={0.95} onPress={onPress} style={s.card}>
      {/* Media */}
      <View style={s.mediaWrap}>
        {post.media_type === 'photo' && post.media_base64 ? (
          <Image source={{ uri: post.media_base64 }} style={s.media} resizeMode="cover" />
        ) : (
          <View style={[s.media, s.videoPlaceholder]}>
            <Ionicons name="videocam" size={36} color="#FFFFFF" />
            <Text style={s.videoLabel}>VIDEO</Text>
          </View>
        )}

        {/* LIVE badge overlay */}
        {post.is_hot && (
          <View style={s.liveBadge}>
            <View style={s.liveDot} />
            <Text style={s.liveText}>LIVE</Text>
          </View>
        )}

        {/* TTL pill */}
        <View style={s.ttlPill}>
          <Ionicons name="hourglass-outline" size={11} color="#FFFFFF" />
          <Text style={s.ttlText}>{timeUntilVanish(post.expires_at)}</Text>
        </View>

        {/* Watermark */}
        <Text style={s.watermark}>pin1 · live</Text>
      </View>

      {/* Caption */}
      {post.caption ? (
        <Text style={s.caption} numberOfLines={3}>{post.caption}</Text>
      ) : null}

      {/* Meta row */}
      <View style={s.metaRow}>
        <View style={s.metaLeft}>
          <Ionicons name="person-circle-outline" size={14} color={C.textMuted} />
          <Text style={s.metaText}>A pin1 explorer</Text>
          <Text style={s.metaDot}>·</Text>
          <Text style={s.metaText}>{timeAgo(post.created_at)}</Text>
        </View>
        <View style={s.metaRight}>
          <Ionicons name="eye-outline" size={12} color={C.textMuted} />
          <Text style={s.metaText}>{post.view_count}</Text>
        </View>
      </View>

      {/* Location row */}
      {post.location_name ? (
        <TouchableOpacity onPress={navigate} style={s.locRow}>
          <Ionicons name="location" size={12} color={C.primary} />
          <Text style={s.locText} numberOfLines={1}>{post.location_name}</Text>
          <Text style={s.navText}>Navigate ›</Text>
        </TouchableOpacity>
      ) : (
        <TouchableOpacity onPress={navigate} style={s.locRow}>
          <Ionicons name="location" size={12} color={C.primary} />
          <Text style={s.locText}>{post.lat.toFixed(4)}, {post.lng.toFixed(4)}</Text>
          <Text style={s.navText}>Navigate ›</Text>
        </TouchableOpacity>
      )}

      {/* Reactions row */}
      <View style={s.reactRow}>
        {REACTIONS.map(r => {
          const count = post.reactions?.[r.code] || 0;
          const mine = !!post.my_reactions?.[r.code];
          return (
            <TouchableOpacity
              key={r.code}
              onPress={() => react(r.code)}
              disabled={busy}
              style={[s.reactChip, mine && s.reactChipActive]}
              testID={`react-${r.code}-${post.id}`}
            >
              <Text style={s.reactGlyph}>{r.glyph}</Text>
              {count > 0 && <Text style={[s.reactCount, mine && s.reactCountActive]}>{count}</Text>}
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Bottom actions */}
      <View style={s.actionsRow}>
        <View style={s.actionsLeft}>
          {post.can_remove ? (
            <TouchableOpacity onPress={remove} style={s.actionBtn} testID={`remove-${post.id}`}>
              <Ionicons name="trash-outline" size={13} color={C.danger} />
              <Text style={[s.actionText, { color: C.danger }]}>Remove</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity onPress={flag} style={s.actionBtn} testID={`flag-${post.id}`}>
              <Ionicons name="flag-outline" size={13} color={C.textMuted} />
              <Text style={s.actionText}>Report</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity onPress={sharePost} style={s.actionBtn} testID={`share-${post.id}`}>
            <Ionicons name="share-social-outline" size={14} color={C.primary} />
            <Text style={[s.actionText, { color: C.primary }]}>Share</Text>
          </TouchableOpacity>
        </View>
        {post.reaction_total >= 10 && (
          <View style={s.hotBadge}>
            <Ionicons name="trending-up" size={11} color={C.warning} />
            <Text style={s.hotBadgeText}>TRENDING</Text>
          </View>
        )}
      </View>

      <ReportUserSheet
        visible={reportSheetOpen}
        context={post.receiver_id ? {
          target_user_id: post.receiver_id,
          target_username: post.receiver_username,
          context_type: 'spot_post',
          context_id: post.id,
        } : null}
        onClose={() => setReportSheetOpen(false)}
      />
    </TouchableOpacity>
  );
}

const s = StyleSheet.create({
  card: {
    backgroundColor: C.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: C.border,
    overflow: 'hidden',
    marginBottom: 14,
  },
  mediaWrap: { position: 'relative', backgroundColor: '#000' },
  media: { width: '100%', aspectRatio: 1, backgroundColor: '#000' },
  videoPlaceholder: { alignItems: 'center', justifyContent: 'center', gap: 6 },
  videoLabel: { color: '#FFFFFF', fontWeight: '900', letterSpacing: 2, fontSize: 11 },
  watermark: { position: 'absolute', bottom: 8, right: 10, color: 'rgba(255,255,255,0.7)', fontSize: 10, fontWeight: '800', letterSpacing: 1.5 },

  liveBadge: { position: 'absolute', top: 10, left: 10, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#DC2626', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999 },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#FFFFFF' },
  liveText: { color: '#FFFFFF', fontSize: 9, fontWeight: '900', letterSpacing: 1.5 },

  ttlPill: { position: 'absolute', top: 10, right: 10, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999 },
  ttlText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },

  caption: { color: C.text, fontSize: 14, padding: 14, paddingBottom: 6, fontStyle: 'italic' },

  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 14, paddingTop: 8 },
  metaLeft: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaRight: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { color: C.textMuted, fontSize: 11, fontWeight: '600' },
  metaDot: { color: C.textDim, fontSize: 11 },

  locRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingTop: 6 },
  locText: { color: C.text, fontSize: 12, flex: 1 },
  navText: { color: C.primary, fontSize: 11, fontWeight: '800' },

  reactRow: { flexDirection: 'row', gap: 6, padding: 12, paddingTop: 10, flexWrap: 'wrap' },
  reactChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: C.border, backgroundColor: C.bg },
  reactChipActive: { borderColor: C.primary, backgroundColor: C.primarySoft },
  reactGlyph: { fontSize: 16 },
  reactCount: { color: C.textMuted, fontSize: 11, fontWeight: '800' },
  reactCountActive: { color: C.primary },

  actionsRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 14, paddingBottom: 14 },
  actionsLeft: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  actionText: { color: C.textMuted, fontSize: 11, fontWeight: '700' },
  hotBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(245,158,11,0.12)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(245,158,11,0.4)' },
  hotBadgeText: { color: C.warning, fontSize: 9, fontWeight: '900', letterSpacing: 1 },
});
