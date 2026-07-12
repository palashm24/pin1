/**
 * OnboardingCarousel — 4-step welcome flow shown once, right after signup.
 * Grants 20 promo credits on final step. Idempotent on the backend so
 * accidental re-opens don't double-credit.
 */
import { useEffect, useState, useRef } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, Modal, ScrollView,
  ActivityIndicator, Dimensions, Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { C } from './theme';
import api from './api';
import { useAuth } from './auth';

const { width: SCREEN_W } = Dimensions.get('window');
const CARD_W = Math.min(SCREEN_W - 40, 420);

type Step = {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  emoji: string;
  title: string;
  body: string;
  accent: string;
};

const STEPS: Step[] = [
  {
    icon: 'location',
    emoji: '📍',
    title: 'Ask the world what you can\'t see',
    body: 'Drop a pin anywhere on the map. Someone nearby can snap a photo or a 15-second video and send it back — perfect for checking crowds, weather, queues, sales, or that friend\'s new spot.',
    accent: '#16A34A',
  },
  {
    icon: 'globe',
    emoji: '🌍',
    title: 'A time capsule of the real world',
    body: 'Every delivered moment can be shared to the Spot Feed for 24 hours. Scroll worldwide, react with emojis, and see what\'s happening in real time — from Tokyo mornings to Rio nights.',
    accent: '#3B82F6',
  },
  {
    icon: 'megaphone',
    emoji: '📢',
    title: 'Free community alerts',
    body: 'Drop free text pins for your neighborhood: rain, traffic, sales, events. Upvote what\'s useful, downvote spam. Real-time, hyperlocal, zero cost.',
    accent: '#F59E0B',
  },
  {
    icon: 'gift',
    emoji: '🎁',
    title: 'Your welcome bonus is ready',
    body: 'Earn credits every day you open pin1. Level up your badge as you publish more moments. To get you started, we\'re giving you 20 promo credits right now.',
    accent: '#A855F7',
  },
];

type Props = { onFinished: () => void };

export default function OnboardingCarousel({ onFinished }: Props) {
  const { refresh, user, isGuest } = useAuth();
  const [visible, setVisible] = useState(false);
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [claimed, setClaimed] = useState(false);
  const shownRef = useRef(false);

  useEffect(() => {
    // Only check once we have an authenticated non-guest user
    if (shownRef.current) return;
    if (!user || isGuest) return;
    (async () => {
      try {
        const { data } = await api.get('/onboarding/status');
        if (!data.completed) {
          shownRef.current = true;
          setVisible(true);
        }
      } catch {}
    })();
  }, [user, isGuest]);

  const next = () => {
    if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
    if (index < STEPS.length - 1) setIndex(index + 1);
  };
  const back = () => index > 0 && setIndex(index - 1);

  const finish = async () => {
    setBusy(true);
    try {
      const { data } = await api.post('/onboarding/claim-welcome-bonus');
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
      setClaimed(true);
      // Refresh wallet balance in the header
      refresh().catch(() => {});
      // Small delay so the "claimed" state is visible, then dismiss
      setTimeout(() => {
        setVisible(false);
        onFinished();
      }, 1400);
      void data;
    } catch {
      // Even if the claim call fails, don't block the user — just dismiss
      setVisible(false);
      onFinished();
    } finally { setBusy(false); }
  };

  const skip = async () => {
    try { await api.post('/onboarding/dismiss'); } catch {}
    setVisible(false);
    onFinished();
  };

  if (!visible) return null;
  const step = STEPS[index];
  const isLast = index === STEPS.length - 1;

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={skip} statusBarTranslucent>
      <View style={s.backdrop}>
        <View style={[s.card, { width: CARD_W }]}>
          {!claimed ? (
            <>
              {/* Progress dots */}
              <View style={s.dotsRow}>
                {STEPS.map((_, i) => (
                  <View key={i} style={[s.dot, i === index && { backgroundColor: step.accent, width: 20 }]} />
                ))}
              </View>

              {/* Skip button */}
              <TouchableOpacity onPress={skip} style={s.skip} testID="onboarding-skip">
                <Text style={s.skipText}>SKIP</Text>
              </TouchableOpacity>

              {/* Content */}
              <ScrollView contentContainerStyle={s.contentBox} showsVerticalScrollIndicator={false}>
                <View style={[s.heroCircle, { backgroundColor: step.accent + '20' }]}>
                  <Text style={s.heroEmoji}>{step.emoji}</Text>
                </View>
                <Text style={[s.title, { color: step.accent }]}>{step.title}</Text>
                <Text style={s.body}>{step.body}</Text>
              </ScrollView>

              {/* Nav row */}
              <View style={s.navRow}>
                {index > 0 ? (
                  <TouchableOpacity onPress={back} style={s.navGhost} testID="onboarding-back">
                    <Ionicons name="arrow-back" size={18} color={C.text} />
                    <Text style={s.navGhostText}>BACK</Text>
                  </TouchableOpacity>
                ) : <View style={{ flex: 1 }} />}

                <TouchableOpacity
                  onPress={isLast ? finish : next}
                  disabled={busy}
                  style={[s.navPrimary, { backgroundColor: step.accent }]}
                  testID={isLast ? 'onboarding-claim' : 'onboarding-next'}
                >
                  {busy ? <ActivityIndicator color="#FFFFFF" /> : (
                    <>
                      <Text style={s.navPrimaryText}>{isLast ? 'CLAIM 20 CREDITS' : 'NEXT'}</Text>
                      <Ionicons name={isLast ? 'sparkles' : 'arrow-forward'} size={16} color="#FFFFFF" />
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </>
          ) : (
            /* Success screen — 1.4s auto-dismiss */
            <View style={s.contentBox}>
              <View style={[s.heroCircle, { backgroundColor: '#DCFCE7' }]}>
                <Ionicons name="checkmark-circle" size={64} color={C.primary} />
              </View>
              <Text style={[s.title, { color: C.primary }]}>+20 CREDITS ADDED!</Text>
              <Text style={s.body}>Your welcome bonus is now in your wallet. Time to drop your first pin.</Text>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  card: { backgroundColor: C.bg, borderRadius: 24, padding: 24, minHeight: 460, boxShadow: '0px 20px 40px rgba(15,23,42,0.25)', elevation: 20 },
  dotsRow: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginBottom: 8 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: C.border },
  skip: { position: 'absolute', top: 20, right: 20, padding: 6 },
  skipText: { color: C.textMuted, fontWeight: '800', fontSize: 11, letterSpacing: 1 },
  contentBox: { paddingVertical: 24, alignItems: 'center' },
  heroCircle: { width: 90, height: 90, borderRadius: 45, alignItems: 'center', justifyContent: 'center', marginBottom: 20 },
  heroEmoji: { fontSize: 50, lineHeight: 56 },
  title: { fontSize: 20, fontWeight: '900', textAlign: 'center', letterSpacing: 0.3, marginBottom: 12, paddingHorizontal: 8 },
  body: { color: C.text, fontSize: 14, textAlign: 'center', lineHeight: 22, paddingHorizontal: 4 },
  navRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 },
  navGhost: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 14, borderRadius: 999, borderWidth: 1, borderColor: C.border },
  navGhostText: { color: C.text, fontWeight: '800', fontSize: 12, letterSpacing: 1 },
  navPrimary: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14, borderRadius: 999 },
  navPrimaryText: { color: '#FFFFFF', fontWeight: '900', letterSpacing: 1, fontSize: 13 },
});
