import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

// Remote push notifications are disabled for the initial launch build.
// They will be re-enabled post-launch via Emergent-managed push (requires
// google-services.json + APNs .p8 to be uploaded during build generation).
// Local (on-device) notifications used by triggerLocalBountyAlert continue
// to work — they do not require a push token.
export async function registerPushToken(): Promise<string | null> {
  return null;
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
    // Ensure Android 13+ POST_NOTIFICATIONS permission is granted before
    // scheduling. Silent no-op if user denied — never blocks app usage.
    const { status: existing } = await Notifications.getPermissionsAsync();
    let status = existing;
    if (existing !== 'granted') {
      const r = await Notifications.requestPermissionsAsync();
      status = r.status;
    }
    if (status !== 'granted') return;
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
