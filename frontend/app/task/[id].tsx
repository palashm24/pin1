import { useEffect, useState, useCallback } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Image, Alert, ActivityIndicator, ScrollView, TextInput, KeyboardAvoidingView, Platform } from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { C } from '../../src/theme';
import api from '../../src/api';
import { useAuth } from '../../src/auth';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeIn, useSharedValue, useAnimatedStyle, withSpring, withRepeat, withSequence, withTiming, Easing } from 'react-native-reanimated';
import SpotPublishModal from '../../src/SpotPublishModal';
import { protectScreen, unprotectScreen } from '../../src/screenCaptureGuard';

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
  const [fetchError, setFetchError] = useState<number | null>(null);
  const [stars, setStars] = useState(0);
  const [countdown, setCountdown] = useState(15);
  const [chatText, setChatText] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [showPublish, setShowPublish] = useState(false);
  const [publishDismissed, setPublishDismissed] = useState(false);
  const [appealText, setAppealText] = useState('');
  const [submittingAppeal, setSubmittingAppeal] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get(`/requests/${id}`);
      setR(data);
      setFetchError(null);
    } catch (e: any) {
      // Distinguish a real access/existence problem (403/404 — e.g. task taken by
      // someone else, or no longer visible to this user) from a transient network
      // blip. Only the former should surface an error state; a blip should keep
      // showing the last known good data instead of getting stuck.
      const status = e?.response?.status;
      if (status === 403 || status === 404) setFetchError(status);
    } finally { setLoading(false); }
  }, [id]);

  useFocusEffect(useCallback(() => {
    // Prevent screenshots & screen recording while task screen is open
    protectScreen();
    load();
    const i = setInterval(load, 3000);
    return () => {
      clearInterval(i);
      unprotectScreen();
    };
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

  // Auto-popup Spot publish prompt once the receiver's request is rated.
  useEffect(() => {
    if (!r) return;
    const offer = user?.id === r.accepted_by && r.status === 'rated' && !r.spot_published && !!r.media_base64;
    if (offer && !publishDismissed && !showPublish) {
      const t = setTimeout(() => setShowPublish(true), 400);
      return () => clearTimeout(t);
    }
  }, [r?.id, r?.status, r?.spot_published, user?.id, publishDismissed, showPublish]);

  if (loading) {
    return <View style={s.center}><ActivityIndicator color={C.primary} /></View>;
  }

  if (!r) {
    // Fetch failed (403/404) and we never got a usable request — never leave the
    // user stuck on a bare spinner with no way out; always give them a header +
    // a way back.
    return (
      <SafeAreaView style={s.container}>
        <View style={s.header}>
          <TouchableOpacity onPress={() => router.back()}><Ionicons name="chevron-back" size={26} color={C.text} /></TouchableOpacity>
          <Text style={s.title}>TASK</Text>
          <View style={{ width: 26 }} />
        </View>
        <View style={s.center}>
          <Ionicons name="alert-circle-outline" size={40} color={C.textMuted} />
          <Text style={[s.muted, { marginTop: 12 }]}>
            {fetchError === 403 ? "You don't have access to this task anymore." : "This task couldn't be found."}
          </Text>
          <TouchableOpacity style={[s.acceptBtn, { marginTop: 20 }]} onPress={() => router.back()}>
            <Text style={s.acceptText}>GO BACK</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const isSource = user?.id === r.source_id;
  const isReceiver = user?.id === r.accepted_by;
  const isCandidate = !isSource && !isReceiver;

  // Shared chat thread renderer — used for the accepted (pre-delivery),
  // delivered, and rejected states so both parties always have a clear,
  // visible way to talk to each other, not just after delivery.
  const renderChat = (editable: boolean) => (
    <View>
      <Text style={s.section}>CHAT WITH {isSource ? (r.accepted_by_username?.toUpperCase() || 'AGENT') : r.source_username?.toUpperCase()}</Text>
      <View style={s.chatBox}>
        {(r.messages || []).map((m: any) => {
          const mine = m.from_id === user?.id;
          return (
            <View key={m.id} style={[s.bubble, mine ? s.bubbleMine : s.bubbleTheirs]}>
              {m.type === 'text' ? (
                <Text style={[s.bubbleText, mine && { color: '#FFFFFF' }]}>{m.text}</Text>
              ) : m.type === 'photo' ? (
                <Image source={{ uri: m.media_base64 }} style={s.bubbleMedia} resizeMode="cover" />
              ) : (
                <View style={[s.bubbleMedia, { alignItems: 'center', justifyContent: 'center', backgroundColor: '#000' }]}>
                  <Ionicons name="videocam" size={32} color={C.primary} />
                  <Text style={{ color: '#FFFFFF', marginTop: 4, fontSize: 11 }}>Video</Text>
                </View>
              )}
              <Text style={[s.bubbleTime, mine && { color: 'rgba(255,255,255,0.7)' }]}>{new Date(m.created_at).toLocaleTimeString()}</Text>
            </View>
          );
        })}
        {(!r.messages || r.messages.length === 0) && (
          <Text style={{ color: C.textMuted, fontSize: 12, textAlign: 'center', padding: 12 }}>No messages yet</Text>
        )}
      </View>
      {editable && (
        <View style={s.chatInputWrap}>
          <TextInput
            testID="chat-input"
            value={chatText}
            onChangeText={setChatText}
            placeholder="Type a message…"
            placeholderTextColor={C.textDim}
            style={s.chatInput}
            multiline
            maxLength={500}
          />
          <TouchableOpacity testID="send-chat-button" style={s.chatSendBtn} onPress={sendChat} disabled={sendingChat || !chatText.trim()}>
            {sendingChat ? <ActivityIndicator color="#FFFFFF" size="small" /> : <Ionicons name="send" size={18} color="#FFFFFF" />}
          </TouchableOpacity>
        </View>
      )}
    </View>
  );

  // Auto-popup the publish prompt for receiver once the request is rated and
  // not yet published. Dismissible per session.
  const canOfferPublish = isReceiver && r.status === 'rated' && !r.spot_published && r.media_base64;

  const accept = async () => {
    try {
      await api.post('/requests/accept', { request_id: id });
      await load();
    } catch (e: any) {
      Alert.alert('Could not accept', e?.response?.data?.detail || 'Already taken');
      router.back();
    }
  };

  const rejectDelivery = () => {
    Alert.alert(
      'Reject this delivery?',
      'If the photo is wrong or unusable, you can reject once. The agent still keeps their pay for the work delivered — only our service fee is refunded to you.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Reject', style: 'destructive', onPress: async () => {
          try {
            const { data } = await api.post('/requests/reject', { request_id: id, reason: 'Wrong / unusable photo' });
            await load();
            Alert.alert(
              'Delivery rejected',
              `${data.refunded} CR refunded to your wallet. The agent keeps their ${data.receiver_paid} CR for the work delivered — their rating was not affected.`,
              [{ text: 'OK', onPress: () => router.back() }]
            );
          } catch (e: any) {
            Alert.alert('Failed', e?.response?.data?.detail || 'Try again');
          }
        }},
      ]
    );
  };

  const openCamera = () => router.push({ pathname: '/camera', params: { request_id: id, type: r.media_type } });

  const openExtraCamera = (mediaType: 'photo' | 'video') => router.push({ pathname: '/camera', params: { request_id: id, type: mediaType, extra: '1' } });

  const sendChat = async () => {
    if (!chatText.trim()) return;
    setSendingChat(true);
    try {
      await api.post('/requests/chat', { request_id: id, text: chatText.trim() });
      setChatText('');
      await load();
    } catch (e: any) {
      Alert.alert('Send failed', e?.response?.data?.detail || 'Try again');
    } finally { setSendingChat(false); }
  };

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

  const submitAppeal = async () => {
    if (!appealText.trim()) { Alert.alert('Add a reason', 'Briefly explain why you\'re disputing this.'); return; }
    setSubmittingAppeal(true);
    try {
      await api.post('/requests/appeal', { request_id: id, reason: appealText.trim() });
      setAppealText('');
      await load();
      Alert.alert('Appeal submitted', "We've recorded your appeal for manual review. This does not guarantee a reversal — you'll see the outcome here once reviewed.");
    } catch (e: any) {
      Alert.alert('Failed', e?.response?.data?.detail || 'Try again');
    } finally { setSubmittingAppeal(false); }
  };

  // Appeal card for the rejected/rejected_safety/rejected_quality states —
  // receiver-only submission form, or the appeal's current status once one
  // has been filed. Recording only; resolution is manual (admin review).
  const renderAppeal = () => {
    if (!isReceiver) return null;
    if (!r.appeal) {
      return (
        <View style={s.appealBox}>
          <Text style={s.appealTitle}>Disagree with this outcome?</Text>
          <Text style={s.muted}>You can file an appeal for manual review. This does not guarantee a reversal.</Text>
          <TextInput
            testID="appeal-input"
            value={appealText}
            onChangeText={setAppealText}
            placeholder="Explain why you're disputing this…"
            placeholderTextColor={C.textDim}
            style={[s.chatInput, { marginTop: 10, width: '100%' }]}
            multiline
            maxLength={500}
          />
          <TouchableOpacity testID="submit-appeal-button" style={[s.acceptBtn, { marginTop: 10 }]} onPress={submitAppeal} disabled={submittingAppeal || !appealText.trim()}>
            {submittingAppeal ? <ActivityIndicator color="#FFFFFF" /> : <Text style={s.acceptText}>SUBMIT APPEAL</Text>}
          </TouchableOpacity>
        </View>
      );
    }
    const st = r.appeal.status;
    return (
      <View style={s.appealBox}>
        <Text style={s.appealTitle}>
          {st === 'pending' ? 'APPEAL PENDING REVIEW' : st === 'approved' ? 'APPEAL APPROVED' : 'APPEAL DENIED'}
        </Text>
        <Text style={s.muted}>"{r.appeal.reason}"</Text>
        {st === 'pending' ? (
          <Text style={[s.muted, { marginTop: 6 }]}>Recorded for manual review — no guarantee of reversal.</Text>
        ) : (
          <Text style={[s.muted, { marginTop: 6 }]}>{r.appeal.admin_note || (st === 'approved' ? 'Your appeal was approved.' : 'Your appeal was not approved.')}</Text>
        )}
      </View>
    );
  };


  return (
    <SafeAreaView style={s.container}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20} style={{ flex: 1 }}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()}><Ionicons name="chevron-back" size={26} color={C.text} /></TouchableOpacity>
        <Text style={s.title}>TASK · {r.status.toUpperCase()}</Text>
        <View style={{ width: 26 }} />
      </View>
      <ScrollView contentContainerStyle={{ padding: 20 }} keyboardShouldPersistTaps="handled">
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

        {/* Candidate whose poll refreshed after another agent already took it */}
        {isCandidate && r.status !== 'pending' && (
          <View style={s.actionCard}>
            <Ionicons name="information-circle" size={40} color={C.textMuted} />
            <Text style={s.h2}>TASK NO LONGER AVAILABLE</Text>
            <Text style={s.muted}>Another agent already took this task.</Text>
            <TouchableOpacity
              style={[s.acceptBtn, { backgroundColor: C.surfaceRaised, borderWidth: 1, borderColor: C.border }]}
              onPress={() => router.back()}
            >
              <Text style={[s.acceptText, { color: C.text }]}>GO BACK</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Receiver accepted, needs to capture */}
        {isReceiver && r.status === 'accepted' && (
          <>
            <View style={s.actionCard}>
              <Ionicons name="camera" size={40} color={C.primary} />
              <Text style={s.h2}>READY TO CAPTURE</Text>
              <Text style={s.muted}>Open camera and deliver {r.media_type}. Earn +{r.reward} credits.</Text>
              <TouchableOpacity testID="open-camera-button" style={s.acceptBtn} onPress={openCamera}>
                <Text style={s.acceptText}>OPEN CAMERA</Text>
              </TouchableOpacity>
            </View>
            {renderChat(true)}
          </>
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
          <>
            <View style={s.actionCard}>
              <Ionicons name="hourglass" size={40} color={C.primary} />
              <Text style={s.h2}>ACCEPTED BY {r.accepted_by_username?.toUpperCase()}</Text>
              <Text style={s.muted}>Awaiting live capture...</Text>
            </View>
            {renderChat(true)}
          </>
        )}

        {/* Delivered media */}
        {(r.status === 'delivered' || r.status === 'rated') && r.media_base64 && (
          <View>
            <Text style={s.section}>DELIVERED</Text>
            {r.media_type === 'photo' ? (
              <Image source={{ uri: r.media_base64 }} style={s.media} resizeMode="cover" />
            ) : (
              <View style={[s.media, { alignItems: 'center', justifyContent: 'center', backgroundColor: '#000' }]}>
                <Ionicons name="videocam" size={48} color={C.primary} />
                <Text style={{ color: '#FFFFFF', marginTop: 8 }}>Video delivered</Text>
              </View>
            )}

            {/* Note recap */}
            {r.note ? (
              <View style={s.noteRecap}>
                <Ionicons name="document-text" size={14} color={C.textMuted} />
                <Text style={s.noteRecapText}>You asked: "{r.note}"</Text>
              </View>
            ) : null}

            {/* Rating UI - only if not yet rated */}
            {isSource && r.status === 'delivered' && (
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
                <TouchableOpacity testID="reject-delivery-button" style={s.rejectBtn} onPress={rejectDelivery}>
                  <Ionicons name="close-circle-outline" size={18} color={C.danger} />
                  <Text style={s.rejectBtnText}>REJECT · WRONG PHOTO</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* CHAT THREAD */}
            {renderChat(r.status === 'delivered')}

            {/* Source: ask for more media */}
            {isSource && r.status === 'delivered' && (
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                <Text style={{ color: C.textMuted, fontSize: 11, alignSelf: 'center' }}>Need more? Ask in chat — agent can send extra pics (5 CR) or videos (10 CR)</Text>
              </View>
            )}

            {/* Agent: capture more */}
            {isReceiver && r.status === 'delivered' && (
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                <TouchableOpacity testID="send-extra-photo" style={[s.extraBtn, { flex: 1 }]} onPress={() => openExtraCamera('photo')}>
                  <Ionicons name="camera" size={16} color={C.primary} />
                  <Text style={s.extraBtnText}>+ PHOTO (+3 CR)</Text>
                </TouchableOpacity>
                <TouchableOpacity testID="send-extra-video" style={[s.extraBtn, { flex: 1 }]} onPress={() => openExtraCamera('video')}>
                  <Ionicons name="videocam" size={16} color={C.primary} />
                  <Text style={s.extraBtnText}>+ VIDEO (+5 CR)</Text>
                </TouchableOpacity>
              </View>
            )}

          </View>
        )}

        {/* Rejected by source: subjective quality dispute — receiver still gets paid */}
        {r.status === 'rejected' && (
          <View>
            <View style={s.actionCard}>
              <Ionicons name="close-circle" size={40} color={C.danger} />
              <Text style={s.h2}>DELIVERY REJECTED</Text>
              {isSource ? (
                <Text style={s.muted}>You rejected this delivery. Our service fee was refunded to your wallet — the agent still received {r.reward} CR for the work delivered.</Text>
              ) : isReceiver ? (
                <Text style={s.muted}>The requester rejected this delivery, but you still earned {r.reward} CR for completing it. Your rating was not affected.</Text>
              ) : (
                <Text style={s.muted}>This task was rejected by the requester.</Text>
              )}
            </View>
            {renderAppeal()}
            {renderChat(false)}
          </View>
        )}

        {/* Blocked automatically by the AI safety filter during delivery */}
        {r.status === 'rejected_safety' && (
          <View>
            <View style={s.actionCard}>
              <Ionicons name="shield-checkmark" size={40} color={C.danger} />
              <Text style={s.h2}>BLOCKED BY SAFETY FILTER</Text>
              {isSource ? (
                <Text style={s.muted}>The delivered media failed our safety check and was blocked automatically. Your credits were fully refunded.</Text>
              ) : isReceiver ? (
                <Text style={s.muted}>Your media was blocked by our safety filter and could not be delivered. This adds a strike to your account — please review our content guidelines.</Text>
              ) : (
                <Text style={s.muted}>This task was blocked by our safety filter.</Text>
              )}
            </View>
            {renderAppeal()}
            {renderChat(false)}
          </View>
        )}

        {/* Blocked automatically by the AI quality gate during delivery */}
        {r.status === 'rejected_quality' && (
          <View>
            <View style={s.actionCard}>
              <Ionicons name="image" size={40} color={C.textMuted} />
              <Text style={s.h2}>DELIVERY QUALITY ISSUE</Text>
              {isSource ? (
                <Text style={s.muted}>The delivered media didn't pass our quality check. Your credits were fully refunded automatically — no action needed.</Text>
              ) : isReceiver ? (
                <Text style={s.muted}>Your media didn't meet our quality guidelines and could not be delivered. No penalty was applied — please retake with better lighting/focus next time.</Text>
              ) : (
                <Text style={s.muted}>This task's delivery had a quality issue.</Text>
              )}
            </View>
            {renderAppeal()}
            {renderChat(false)}
          </View>
        )}

        {r.status === 'rated' && !r.media_base64 && (
          <View style={s.actionCard}>
            <Ionicons name="checkmark-circle" size={48} color={C.primary} />
            <Text style={s.h2}>RATED · {r.rating}/5</Text>
            <Text style={s.muted}>Transaction complete</Text>
          </View>
        )}

        {/* Spot publish CTA — receiver who already dismissed the popup can still publish later */}
        {isReceiver && r.status === 'rated' && r.media_base64 && (
          r.spot_published ? (
            <View style={[s.actionCard, { borderColor: C.primary, backgroundColor: C.primarySoft }]}>
              <Ionicons name="globe" size={28} color={C.primary} />
              <Text style={s.h2}>LIVE ON SPOT FEED</Text>
              <Text style={s.muted}>Vanishes in 24h · earn +5 promo credits if you hit 10 reactions</Text>
            </View>
          ) : (
            <TouchableOpacity
              testID="open-publish-modal"
              style={[s.acceptBtn, { marginTop: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }]}
              onPress={() => { setPublishDismissed(false); setShowPublish(true); }}
            >
              <Ionicons name="globe-outline" size={18} color="#FFFFFF" />
              <Text style={s.acceptText}>PUBLISH TO SPOT FEED</Text>
            </TouchableOpacity>
          )
        )}
      </ScrollView>
      </KeyboardAvoidingView>

      <SpotPublishModal
        visible={showPublish}
        request={r}
        onClose={() => { setShowPublish(false); setPublishDismissed(true); }}
        onPublished={() => { setShowPublish(false); load(); }}
      />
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
  noteRecap: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: 12, padding: 12, backgroundColor: C.surface, borderRadius: 10, borderWidth: 1, borderColor: C.border },
  noteRecapText: { color: C.text, fontSize: 13, flex: 1, fontStyle: 'italic' },
  chatBox: { backgroundColor: C.surface, padding: 12, borderRadius: 14, gap: 8, borderWidth: 1, borderColor: C.border, minHeight: 60 },
  bubble: { padding: 10, borderRadius: 14, maxWidth: '80%' },
  bubbleMine: { backgroundColor: C.primary, alignSelf: 'flex-end', borderBottomRightRadius: 4 },
  bubbleTheirs: { backgroundColor: '#FFFFFF', alignSelf: 'flex-start', borderBottomLeftRadius: 4, borderWidth: 1, borderColor: C.border },
  bubbleText: { color: C.text, fontSize: 14 },
  bubbleMedia: { width: 180, height: 180, borderRadius: 10 },
  bubbleTime: { color: C.textMuted, fontSize: 10, marginTop: 4, alignSelf: 'flex-end' },
  chatInputWrap: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: 10 },
  chatInput: { flex: 1, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, color: C.text, padding: 12, borderRadius: 14, maxHeight: 100 },
  chatSendBtn: { backgroundColor: C.primary, padding: 14, borderRadius: 999, width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  extraBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, padding: 10, borderRadius: 999, borderWidth: 1, borderColor: C.primary, backgroundColor: C.primarySoft },
  extraBtnText: { color: C.primary, fontWeight: '800', fontSize: 11, letterSpacing: 0.5 },
  appealBox: { marginTop: 14, padding: 16, backgroundColor: C.surface, borderRadius: 14, borderWidth: 1, borderColor: C.border, alignItems: 'center' },
  appealTitle: { color: C.text, fontWeight: '900', fontSize: 12, letterSpacing: 1, marginBottom: 6 },
});
