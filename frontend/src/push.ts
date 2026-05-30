import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import api from './api';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function registerPushToken() {
  if (Platform.OS === 'web') return null;
  if (!Device.isDevice) return null;
  try {
    const { status: existing } = await Notifications.getPermissionsAsync();
    let status = existing;
    if (existing !== 'granted') {
      const r = await Notifications.requestPermissionsAsync();
      status = r.status;
    }
    if (status !== 'granted') return null;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId;
    const tokenRes = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    const token = tokenRes.data;
    if (token) await api.post('/user/push-token', { token });
    return token;
  } catch (e) {
    return null;
  }
}

// In-memory dedup set so we don't spam the same bounty
const _alerted = new Set<string>();

export function resetBountyAlerts() {
  _alerted.clear();
}

/**
 * Fires a local notification when an agent enters the 100m radius of a bounty pin.
 * Backend also pushes via Expo on /user/location, but this guarantees an in-app alert
 * (works in Expo Go without push tokens) and dedupes per session.
 */
export async function triggerLocalBountyAlert(bounty: {
  id: string;
  media_type?: string;
  reward?: number;
  note?: string;
}) {
  if (Platform.OS === 'web') return;
  if (_alerted.has(bounty.id)) return;
  _alerted.add(bounty.id);
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: '🚩 Bounty within 100m!',
        body: `${(bounty.media_type || 'photo').toUpperCase()} · +${bounty.reward ?? 0} credits${bounty.note ? ' · ' + bounty.note.slice(0, 60) : ''}`,
        data: { request_id: bounty.id, type: 'bounty' },
      },
      trigger: null, // immediate
    });
  } catch {}
}
