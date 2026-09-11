import { useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Alert, ActivityIndicator, Image } from 'react-native';
import { CameraView, useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system/legacy';
import * as Location from 'expo-location';
import { C } from '../src/theme';
import api from '../src/api';

// Layer 2 — on-device pre-flight constants
const MIN_RESOLUTION = 1024;          // longest edge in px
const MAX_GEOFENCE_M = 150;           // request pin radius + small buffer

function haversineM(aLat: number, aLng: number, bLat: number, bLng: number) {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export default function Camera() {
  const { request_id, type, extra } = useLocalSearchParams<{ request_id: string; type: 'photo' | 'video'; extra?: string }>();
  const router = useRouter();
  const [camPerm, requestCam] = useCameraPermissions();
  const [micPerm, requestMic] = useMicrophonePermissions();
  const camRef = useRef<CameraView | null>(null);
  const [recording, setRecording] = useState(false);
  const [timer, setTimer] = useState(0);
  const [preview, setPreview] = useState<{ uri: string; type: string; width?: number; height?: number } | null>(null);
  const [sending, setSending] = useState(false);
  const [pinLoc, setPinLoc] = useState<{ lat: number; lng: number } | null>(null);

  useEffect(() => {
    if (!camPerm?.granted) requestCam();
    if (type === 'video' && !micPerm?.granted) requestMic();
    // Fetch the request's anchor location once so we can verify the photo
    // is actually being taken near the requested pin (Layer 2 geofence proof).
    (async () => {
      try {
        const { data } = await api.get(`/requests/${request_id}`);
        if (data?.lat != null && data?.lng != null) setPinLoc({ lat: data.lat, lng: data.lng });
      } catch {}
    })();
  }, []);

  useEffect(() => {
    if (!recording) return;
    const i = setInterval(() => {
      setTimer(t => {
        if (t + 1 >= 15) { stopRec(); return 15; }
        return t + 1;
      });
    }, 1000);
    return () => clearInterval(i);
  }, [recording]);

  const takePhoto = async () => {
    if (!camRef.current) return;
    const photo = await camRef.current.takePictureAsync({ quality: 0.7, base64: false });
    if (!photo) return;
    // Layer 2 — minimum resolution check (on-device, free)
    const longestEdge = Math.max(photo.width || 0, photo.height || 0);
    if (longestEdge < MIN_RESOLUTION) {
      Alert.alert(
        'Photo too small',
        `Minimum ${MIN_RESOLUTION}px on the longest edge. Got ${longestEdge}px. Please retake — make sure your camera is set to high quality.`
      );
      return;
    }
    setPreview({ uri: photo.uri, type: 'photo', width: photo.width, height: photo.height });
  };

  const startRec = async () => {
    if (!camRef.current) return;
    setRecording(true); setTimer(0);
    try {
      const vid = await camRef.current.recordAsync({ maxDuration: 10 });
      setPreview({ uri: vid!.uri, type: 'video' });
    } catch {} finally { setRecording(false); }
  };

  const stopRec = () => {
    camRef.current?.stopRecording();
    setRecording(false);
  };

  const send = async () => {
    if (!preview) return;
    setSending(true);
    try {
      // Layer 2 — location proof: compare current GPS to the request pin
      if (pinLoc && extra !== '1') {
        try {
          const perm = await Location.getForegroundPermissionsAsync();
          if (perm.status === 'granted') {
            const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
            const dist = haversineM(pos.coords.latitude, pos.coords.longitude, pinLoc.lat, pinLoc.lng);
            if (dist > MAX_GEOFENCE_M) {
              setSending(false);
              Alert.alert(
                'Too far from the pin',
                `You're ${Math.round(dist)}m away. Get within ${MAX_GEOFENCE_M}m of the request pin and retake — otherwise the safety filter will reject this delivery.`
              );
              return;
            }
          }
        } catch {}
      }

      const b64 = await FileSystem.readAsStringAsync(preview.uri, { encoding: 'base64' });
      const dataUrl = `data:${preview.type === 'video' ? 'video/mp4' : 'image/jpeg'};base64,${b64}`;
      if (extra === '1') {
        await api.post('/requests/extra-media', { request_id, media_type: preview.type, media_base64: dataUrl });
        Alert.alert('Extra sent', 'Additional media delivered to source.');
      } else {
        await api.post('/requests/deliver', { request_id, media_base64: dataUrl });
        Alert.alert('Delivered', 'Media sent. Awaiting rating.');
      }
      router.back();
    } catch (e: any) {
      // Server-side moderation (Layer 3) speaks via 422 with a structured detail
      const detail = e?.response?.data?.detail;
      if (e?.response?.status === 422 && detail?.error === 'media_blocked') {
        const isSafety = detail.category === 'safety';
        Alert.alert(
          isSafety ? 'Media blocked by safety filter' : 'Please retake',
          isSafety
            ? `${detail.reason || ''}\n\nThis counts as a strike on your account. Repeated strikes will suspend it.`
            : (detail.reason || 'Image quality unacceptable. Try better lighting and steadier framing.'),
        );
      } else if (e?.response?.status === 422 && detail?.error === 'request_blocked') {
        Alert.alert('Request blocked', detail.reason || 'Your request was blocked by our safety filter.');
      } else {
        Alert.alert('Send failed', typeof detail === 'string' ? detail : 'Try again');
      }
    } finally { setSending(false); }
  };

  if (!camPerm?.granted) {
    return (
      <View style={s.center}>
        <Text style={{ color: '#FFFFFF', marginBottom: 16 }}>Camera permission required</Text>
        <TouchableOpacity style={s.permBtn} onPress={requestCam}><Text style={{ color: '#FFFFFF', fontWeight: '800' }}>GRANT ACCESS</Text></TouchableOpacity>
      </View>
    );
  }

  if (preview) {
    return (
      <View style={s.previewWrap}>
        {preview.type === 'photo' ? (
          <Image source={{ uri: preview.uri }} style={s.previewImg} />
        ) : (
          <View style={[s.previewImg, { alignItems: 'center', justifyContent: 'center', backgroundColor: '#000' }]}>
            <Ionicons name="videocam" size={64} color={C.primary} />
            <Text style={{ color: C.text, marginTop: 8 }}>Video recorded · {timer}s</Text>
          </View>
        )}
        <View style={s.watermark}><Text style={s.watermarkText}>pin1 · {new Date().toLocaleTimeString()}</Text></View>
        <View style={s.previewActions}>
          <TouchableOpacity style={s.retake} onPress={() => { setPreview(null); setTimer(0); }}>
            <Ionicons name="refresh" size={20} color="#FFFFFF" />
            <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>RETAKE</Text>
          </TouchableOpacity>
          <TouchableOpacity testID="send-media-button" style={s.sendBtn} onPress={send} disabled={sending}>
            {sending ? <ActivityIndicator color="#FFFFFF" /> : <><Ionicons name="send" size={18} color="#FFFFFF" /><Text style={{ color: '#FFFFFF', fontWeight: '900' }}>SEND</Text></>}
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={s.container}>
      <CameraView ref={camRef} style={s.camera} mode={type === 'video' ? 'video' : 'picture'} />

      <View style={s.topBar}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons name="close" size={28} color="#FFFFFF" />
        </TouchableOpacity>
        {recording && (
          <View style={s.recPill}>
            <View style={s.recDot} />
            <Text style={s.recText}>REC · {15 - timer}s</Text>
          </View>
        )}
        <View style={{ width: 28 }} />
      </View>

      <View style={s.watermark}><Text style={s.watermarkText}>pin1 · LIVE</Text></View>

      <View style={s.bottomBar}>
        {type === 'photo' ? (
          <TouchableOpacity testID="capture-photo-button" style={s.shutter} onPress={takePhoto}>
            <View style={s.shutterInner} />
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            testID="capture-video-button"
            style={[s.shutter, recording && { borderColor: C.danger }]}
            onPress={recording ? stopRec : startRec}
          >
            <View style={[s.shutterInner, { backgroundColor: recording ? C.danger : '#fff', borderRadius: recording ? 8 : 999 }]} />
          </TouchableOpacity>
        )}
        <Text style={s.hint}>{type === 'video' ? 'Max 15s · Hold steady' : 'TAP TO CAPTURE'}</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  camera: { ...StyleSheet.absoluteFillObject },
  topBar: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, paddingTop: 60 },
  recPill: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(0,0,0,0.6)', padding: 8, borderRadius: 999 },
  recDot: { width: 8, height: 8, backgroundColor: C.danger, borderRadius: 999 },
  recText: { color: C.danger, fontWeight: '900', letterSpacing: 1 },
  bottomBar: { position: 'absolute', bottom: 0, left: 0, right: 0, alignItems: 'center', paddingBottom: 50 },
  shutter: { width: 80, height: 80, borderRadius: 999, borderWidth: 4, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  shutterInner: { width: 60, height: 60, backgroundColor: '#fff', borderRadius: 999 },
  hint: { color: '#fff', marginTop: 12, letterSpacing: 1, fontSize: 11, fontWeight: '700' },
  watermark: { position: 'absolute', bottom: 140, right: 16, backgroundColor: 'rgba(0,0,0,0.5)', padding: 6, borderRadius: 4 },
  watermarkText: { color: '#fff', fontSize: 10, opacity: 0.7, letterSpacing: 1, fontWeight: '700' },
  center: { flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center', padding: 24 },
  permBtn: { backgroundColor: C.primary, padding: 14, borderRadius: 999, paddingHorizontal: 28 },
  previewWrap: { flex: 1, backgroundColor: '#000' },
  previewImg: { flex: 1 },
  previewActions: { flexDirection: 'row', padding: 20, gap: 12, paddingBottom: 40, backgroundColor: '#000' },
  retake: { flex: 1, padding: 16, borderRadius: 999, borderWidth: 1, borderColor: C.borderStrong, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  sendBtn: { flex: 2, padding: 16, borderRadius: 999, backgroundColor: C.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
});
