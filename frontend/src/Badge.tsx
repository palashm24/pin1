/**
 * Badge — reusable tier chip. Two variants:
 *  - compact: small pill next to the username on cards / headers
 *  - card:    big card with progress bar toward next tier (profile screen)
 */
import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { C } from './theme';
import api from './api';

export type BadgeData = {
  tier_id: string;
  label: string;
  emoji: string;
  color: string;
  spots_published: number;
  next_tier: { id: string; label: string; emoji: string; min_spots: number } | null;
  progress: number;
  spots_to_next: number;
};

export async function fetchMyBadge(): Promise<BadgeData | null> {
  try { const { data } = await api.get('/badge/me'); return data; } catch { return null; }
}

/** Compact pill — inline next to username. */
export function BadgeChip({ badge }: { badge: BadgeData | null | undefined }) {
  if (!badge) return null;
  return (
    <View style={[chipStyles.pill, { borderColor: badge.color, backgroundColor: badge.color + '20' }]}>
      <Text style={chipStyles.emoji}>{badge.emoji}</Text>
      <Text style={[chipStyles.text, { color: badge.color }]}>{badge.label.toUpperCase()}</Text>
    </View>
  );
}

/** Big card for the profile screen — shows tier + progress bar to next. */
export function BadgeCard({ badge, loading }: { badge: BadgeData | null; loading?: boolean }) {
  if (loading || !badge) {
    return (
      <View style={cardStyles.card}>
        <ActivityIndicator color={C.primary} />
      </View>
    );
  }
  return (
    <View style={[cardStyles.card, { borderColor: badge.color }]}>
      <View style={cardStyles.row}>
        <View style={[cardStyles.hero, { backgroundColor: badge.color + '18' }]}>
          <Text style={cardStyles.heroEmoji}>{badge.emoji}</Text>
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={cardStyles.label}>YOUR BADGE</Text>
          <Text style={[cardStyles.title, { color: badge.color }]}>{badge.label}</Text>
          <Text style={cardStyles.sub}>
            {badge.spots_published} {badge.spots_published === 1 ? 'spot published' : 'spots published'}
          </Text>
        </View>
      </View>

      {badge.next_tier ? (
        <>
          <View style={cardStyles.progressWrap}>
            <View style={[cardStyles.progressFill, { width: `${Math.round(badge.progress * 100)}%`, backgroundColor: badge.color }]} />
          </View>
          <Text style={cardStyles.progressLabel}>
            {badge.spots_to_next} more {badge.spots_to_next === 1 ? 'spot' : 'spots'} until{' '}
            <Text style={[cardStyles.nextTier, { color: badge.color }]}>
              {badge.next_tier.emoji} {badge.next_tier.label}
            </Text>
          </Text>
        </>
      ) : (
        <Text style={cardStyles.maxOut}>🏆 You've reached the top tier. Absolute legend.</Text>
      )}
    </View>
  );
}

/** Auto-fetching wrapper — drops the card in with one line. */
export function BadgeCardAuto() {
  const [badge, setBadge] = useState<BadgeData | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let alive = true;
    fetchMyBadge().then(b => { if (alive) { setBadge(b); setLoading(false); } });
    return () => { alive = false; };
  }, []);
  return <BadgeCard badge={badge} loading={loading} />;
}

const chipStyles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 1, alignSelf: 'flex-start' },
  emoji: { fontSize: 12 },
  text: { fontSize: 10, fontWeight: '900', letterSpacing: 1 },
});

const cardStyles = StyleSheet.create({
  card: { backgroundColor: C.surface, borderWidth: 1.5, borderRadius: 16, padding: 16, gap: 12, marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  hero: { width: 56, height: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  heroEmoji: { fontSize: 30, lineHeight: 34 },
  label: { color: C.textMuted, fontSize: 10, letterSpacing: 2, fontWeight: '800' },
  title: { fontSize: 22, fontWeight: '900', letterSpacing: 0.3 },
  sub: { color: C.textMuted, fontSize: 12 },
  progressWrap: { height: 8, backgroundColor: C.border, borderRadius: 4, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 4 },
  progressLabel: { color: C.textMuted, fontSize: 12, textAlign: 'center' },
  nextTier: { fontWeight: '900' },
  maxOut: { color: C.text, fontSize: 13, textAlign: 'center', fontWeight: '700' },
});
