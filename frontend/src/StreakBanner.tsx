/**
 * StreakBanner — celebratory in-app banner shown immediately after a user
 * claims their daily streak reward. Auto-dismisses after a few seconds.
 *
 * Mounted in the root layout so it can appear over any screen.
 */
import { useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Platform } from 'react-native';
import Animated, { useSharedValue, useAnimatedStyle, withSpring, withDelay, withTiming } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { C } from './theme';
import type { StreakState } from './streak';

export default function StreakBanner({ data, onDismiss }: { data: StreakState; onDismiss: () => void }) {
  const translateY = useSharedValue(-120);
  const opacity = useSharedValue(0);

  useEffect(() => {
    // Slide in + fade in
    translateY.value = withSpring(0, { damping: 16, stiffness: 220 });
    opacity.value = withTiming(1, { duration: 200 });
    if (Platform.OS !== 'web' && data.is_new_milestone) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
    // Auto-dismiss after 4.5s (longer for milestones)
    const dismissAfter = data.is_new_milestone ? 6000 : 4500;
    const t = setTimeout(() => {
      translateY.value = withTiming(-120, { duration: 220 });
      opacity.value = withDelay(50, withTiming(0, { duration: 200 }));
      setTimeout(onDismiss, 280);
    }, dismissAfter);
    return () => clearTimeout(t);
  }, [data, onDismiss]);

  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
    opacity: opacity.value,
  }));

  const isMilestone = data.is_new_milestone;
  const bg = isMilestone ? '#7C3AED' : C.primary; // violet for milestones
  const flame = isMilestone ? '🎉' : '🔥';

  return (
    <Animated.View pointerEvents="box-none" style={[s.wrap, style]}>
      <TouchableOpacity activeOpacity={0.92} onPress={onDismiss} style={[s.card, { backgroundColor: bg }]} testID="streak-banner">
        <Text style={s.flame}>{flame}</Text>
        <View style={{ flex: 1 }}>
          <Text style={s.title}>
            {isMilestone ? `DAY ${data.streak_days} MILESTONE!` : `${data.streak_days}-DAY STREAK`}
          </Text>
          <Text style={s.sub}>
            +{data.awarded_credits} promo credits added · Next bonus on day {data.next_milestone.target_day} (+{data.next_milestone.reward})
          </Text>
        </View>
        <Ionicons name="close" size={18} color="rgba(255,255,255,0.85)" />
      </TouchableOpacity>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  wrap: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 60 : 36,
    left: 12, right: 12,
    zIndex: 9999,
  },
  card: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    padding: 14, paddingRight: 12, borderRadius: 16,
    boxShadow: '0px 8px 20px rgba(15, 23, 42, 0.18)',
    elevation: 12,
  },
  flame: { fontSize: 28 },
  title: { color: '#FFFFFF', fontWeight: '900', letterSpacing: 1, fontSize: 13 },
  sub: { color: 'rgba(255,255,255,0.9)', fontSize: 11, marginTop: 2, lineHeight: 16 },
});
