import { useEffect, useState, useCallback } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Image, Alert, ActivityIndicator, ScrollView } from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { C } from '../../src/theme';
import api from '../../src/api';
import { useAuth } from '../../src/auth';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeIn, useSharedValue, useAnimatedStyle, withSpring, withRepeat, withSequence, withTiming, Easing } from 'react-native-reanimated';

function PulseTimer({ children }: { children: React.ReactNode }) {
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);
  useEffect(() => {
    scale.value = withRepeat(withSequence(withTiming(1.06, { duration: 700, easing: Easing.inOut(Easing.ease) }), withTiming(1, { duration: 700, easing: Easing.inOut(Easing.ease) })), -1, false);
    opacity.value = withRepeat(withSequence(withTiming(0.75, { duration: 700 }), withTiming(1, { duration: 700 })), -1, false);
  }, []);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }], opacity: opacity.value }));
  return <Animated.View style={a}>{children}</Animated.View>;
}

function AnimatedStar({ filled, onPress, testID }: { filled: boolean; onPress: () => void; testID: string }) {
  const scale = useSharedValue(1);
  useEffect(() => {
    if (filled) {
      scale.value = withSequence(withSpring(1.4, { damping: 6, stiffness: 240 }), withSpring(1, { damping: 10, stiffness: 200 }));
    }
  }, [filled]);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <TouchableOpacity testID={testID} onPress={onPress}>
      <Animated.View style={a}>
        <Ionicons name={filled ? 'star' : 'star-outline'} size={40} color={filled ? C.gold : C.textMuted} />
      </Animated.View>
    </TouchableOpacity>
  );
}

export default function TaskDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const [r, setR] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [stars, setStars] = useState(0);
  const [countdown, setCountdown] = useState(15);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get(`/requests/${id}`);
      setR(data);
    } catch {} finally { setLoading(false); }
  }, [id]);

  useFocusEffect(useCallback(() => {
    load();
    const i = setInterval(load, 3000);
    return () => clearInterval(i);
  }, [load]));

  // Countdown for incoming pending tasks
  useEffect(() => {
    if (!r || r.status !== 'pending') return;
    const age = (Date.now() - new Date(r.created_at).getTime()) / 1000;
    const remain = Math.max(0, 15 - age);
    setCountdown(Math.floor(remain));
    if (remain <= 0) return;
    const i = setInterval(() => setCountdown(c => Math.max(0, c - 1)), 1000);
    return () => clearInterval(i);
  }, [r?.id, r?.status]);

  if (loading || !r) {
    return <View style={s.center}><ActivityIndicator color={C.primary} /></View>;
  }

  const isSource = user?.id === r.source_id;
  const isReceiver = user?.id === r.accepted_by;
  const isCandidate = !isSource && !isReceiver;

  const accept = async () => {
    try {
      await api.post('/requests/accept', { request_id: id });
      await load();
    } catch (e: any) {
      Alert.alert('Could not accept', e?.response?.data?.detail || 'Already taken');
      router.back();
    }
  };

  const openCamera = () => router.push({ pathname: '/camera', params: { request_id: id, type: r.media_type } });

  const rate = async () => {
    if (!stars) { Alert.alert('Pick stars', 'Tap 1-5 stars'); return; }
    try {
      await api.post('/requests/rate', { request_id: id, stars });
      Alert.alert('Thanks!', 'Credits released to receiver');
      router.back();
    } catch (e: any) {
      Alert.alert('Failed', e?.response?.data?.detail || 'Try again');
    }
  };

  return (
    <SafeAreaView style={s.container}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()}><Ionicons name="chevron-back" size={26} color={C.text} /></TouchableOpacity>
        <Text style={s.title}>TASK · {r.status.toUpperCase()}</Text>
        <View style={{ width: 26 }} />
      </View>
      <ScrollView contentContainerStyle={{ padding: 20 }}>
        {/* Incoming pending - Receiver candidate sees ACCEPT */}
        {isCandidate && r.status === 'pending' && (
          <View style={s.incomingCard}>
            <Text style={s.incomingLabel}>INCOMING TASK</Text>
            <PulseTimer>
              <Text style={s.bigTimer} testID="task-countdown">{countdown}s</Text>
            </PulseTimer>
            <Text style={s.incomingSub}>respond before tier expands</Text>
            <View style={s.mediaTypeBig}>
              <Ionicons name={r.media_type === 'video' ? 'videocam' : 'camera'} size={48} color={C.primary} />
              <Text style={{ color: C.text, fontWeight: '900', letterSpacing: 1, marginTop: 6 }}>{r.media_type.toUpperCase()} · +{r.reward} CR</Text>
            </View>
            {r.note ? <Text style={s.note}>"{r.note}"</Text> : null}
            <TouchableOpacity testID="accept-incoming-task" style={s.acceptBtn} onPress={accept}>
              <Text style={s.acceptText}>ACCEPT TASK</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Receiver accepted, needs to capture */}
        {isReceiver && r.status === 'accepted' && (
          <View style={s.actionCard}>
            <Ionicons name="camera" size={40} color={C.primary} />
            <Text style={s.h2}>READY TO CAPTURE</Text>
            <Text style={s.muted}>Open camera and deliver {r.media_type}. Earn +{r.reward} credits.</Text>
            <TouchableOpacity testID="open-camera-button" style={s.acceptBtn} onPress={openCamera}>
              <Text style={s.acceptText}>OPEN CAMERA</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Source waiting */}
        {isSource && r.status === 'pending' && (
          <View style={s.actionCard}>
            <ActivityIndicator color={C.primary} size="large" />
            <Text style={s.h2}>SCANNING NEARBY AGENTS</Text>
            <Text style={s.muted}>Tier 1 · {r.candidates_tier1.length} top-rated agents notified</Text>
          </View>
        )}

        {/* Source: accepted, waiting for media */}
        {isSource && r.status === 'accepted' && (
          <View style={s.actionCard}>
            <Ionicons name="hourglass" size={40} color={C.primary} />
            <Text style={s.h2}>ACCEPTED BY {r.accepted_by_username?.toUpperCase()}</Text>
            <Text style={s.muted}>Awaiting live capture...</Text>
          </View>
        )}

        {/* Delivered media */}
        {r.status === 'delivered' && r.media_base64 && (
          <View>
            <Text style={s.section}>DELIVERED MEDIA</Text>
            {r.media_type === 'photo' ? (
              <Image source={{ uri: r.media_base64 }} style={s.media} resizeMode="cover" />
            ) : (
              <View style={[s.media, { alignItems: 'center', justifyContent: 'center', backgroundColor: '#000' }]}>
                <Ionicons name="videocam" size={48} color={C.primary} />
                <Text style={{ color: C.text, marginTop: 8 }}>Video delivered</Text>
              </View>
            )}
            {isSource && (
              <View style={s.ratingBox}>
                <Text style={s.section}>RATE THE AGENT</Text>
                <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 10, marginVertical: 14 }}>
                  {[1, 2, 3, 4, 5].map(n => (
                    <AnimatedStar key={n} testID={`star-${n}`} filled={n <= stars} onPress={() => setStars(n)} />
                  ))}
                </View>
                <TouchableOpacity testID="submit-rating-button" style={s.acceptBtn} onPress={rate}>
                  <Text style={s.acceptText}>SUBMIT RATING · RELEASE {r.reward} CR</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        )}

        {r.status === 'rated' && (
          <View style={s.actionCard}>
            <Ionicons name="checkmark-circle" size={48} color={C.primary} />
            <Text style={s.h2}>RATED · {r.rating}/5</Text>
            <Text style={s.muted}>Transaction complete</Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderBottomWidth: 1, borderBottomColor: C.border },
  title: { color: C.text, fontWeight: '900', letterSpacing: 1.5, fontSize: 12 },
  incomingCard: { padding: 24, backgroundColor: 'rgba(204,255,0,0.04)', borderWidth: 1, borderColor: C.primary, borderRadius: 20, alignItems: 'center' },
  incomingLabel: { color: C.primary, fontSize: 11, letterSpacing: 3, fontWeight: '900' },
  bigTimer: { color: C.text, fontSize: 72, fontWeight: '900', letterSpacing: -3, marginTop: 8 },
  incomingSub: { color: C.textMuted, fontSize: 11, letterSpacing: 1.5 },
  mediaTypeBig: { marginTop: 24, padding: 24, alignItems: 'center', backgroundColor: C.surface, borderRadius: 14, width: '100%' },
  note: { color: C.text, fontStyle: 'italic', marginTop: 16, fontSize: 16, textAlign: 'center' },
  acceptBtn: { backgroundColor: C.primary, padding: 16, borderRadius: 999, alignItems: 'center', marginTop: 20, alignSelf: 'stretch' },
  acceptText: { color: '#FFFFFF', fontWeight: '900', letterSpacing: 1.5 },
  actionCard: { padding: 32, backgroundColor: C.surface, borderRadius: 20, alignItems: 'center', borderWidth: 1, borderColor: C.border },
  h2: { color: C.text, fontSize: 18, fontWeight: '900', letterSpacing: 1, marginTop: 12 },
  muted: { color: C.textMuted, fontSize: 13, marginTop: 8, textAlign: 'center' },
  section: { color: C.textMuted, fontSize: 11, letterSpacing: 2, fontWeight: '800', marginVertical: 12 },
  media: { width: '100%', height: 320, borderRadius: 16, backgroundColor: C.surface },
  ratingBox: { marginTop: 20, padding: 20, backgroundColor: C.surface, borderRadius: 16, borderWidth: 1, borderColor: C.border },
});
