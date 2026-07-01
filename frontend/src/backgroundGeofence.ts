/**
 * Background geofencing for bounty pins.
 *
 * When enabled + user grants BACKGROUND location, we register each nearby
 * bounty as a circular geofence (100m radius). If the user walks past one
 * while the app is closed/backgrounded, iOS/Android wake us up long enough
 * to fire a local notification: "🚩 Bounty within 100m — take the photo".
 *
 * Platform gotchas:
 * - iOS: hard cap of ~20 monitored regions. We only register the 20 nearest.
 * - Android: needs both ACCESS_FINE_LOCATION and ACCESS_BACKGROUND_LOCATION.
 *   Also needs a foreground service — expo-location adds this automatically.
 * - Expo Go: this feature will NOT trigger — it requires a native dev/prod
 *   build. Foreground geofence alerts continue to work regardless.
 * - Web: fully no-ops.
 *
 * Storage: we cache the last set of registered bounty IDs so we don't
 * re-register the same regions on every foreground fetch (churn = battery).
 */
import { Platform } from 'react-native';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';

export const GEOFENCE_TASK = 'pin1-bounty-geofence';
const REGIONS_CACHE_KEY = 'pin1_geofence_bounties';       // stores JSON metadata
const REGIONS_IDS_KEY = 'pin1_geofence_ids';              // stores the joined ID set for diff check
const MAX_REGIONS = 20;              // iOS platform limit
const GEOFENCE_RADIUS_M = 100;

export type BountyLike = {
  id: string;
  lat: number;
  lng: number;
  media_type?: string;
  reward?: number;
  note?: string;
};

// -------- Task definition (must be at module top-level per expo docs) --------
if (Platform.OS !== 'web') {
  TaskManager.defineTask(GEOFENCE_TASK, async ({ data, error }: any) => {
    if (error) return;
    const { eventType, region } = data || {};
    // Only alert on ENTER (0 == Enter, 1 == Exit in expo-location)
    if (eventType !== Location.GeofencingEventType.Enter || !region) return;
    // The region.identifier is the bounty id
    try {
      // Look up saved bounty metadata for a richer notification body
      const raw = await SecureStore.getItemAsync(REGIONS_CACHE_KEY);
      const cache: Record<string, BountyLike> = raw ? JSON.parse(raw) : {};
      const meta = cache[region.identifier];
      const reward = meta?.reward ?? 0;
      const mediaType = (meta?.media_type || 'photo').toUpperCase();
      const noteSnippet = meta?.note ? ` · ${meta.note.slice(0, 50)}` : '';
      await Notifications.scheduleNotificationAsync({
        content: {
          title: '🚩 Bounty within 100m',
          body: `${mediaType} · +${reward} credits${noteSnippet}`,
          data: { request_id: region.identifier, type: 'bounty_geofence' },
        },
        trigger: null,
      });
    } catch {
      // best-effort — the task runs in a limited background window
    }
  });
}

/** Whether the background geofencing infra is available on this platform. */
export function isBackgroundGeofencingSupported(): boolean {
  return Platform.OS === 'ios' || Platform.OS === 'android';
}

/**
 * Request foreground *and* background location permissions.
 * Follows the contract: foreground first, then upgrade to background —
 * some Android/iOS versions won't grant background without foreground first.
 * Returns the final combined status.
 */
export async function requestBackgroundLocation(): Promise<'granted' | 'denied' | 'unsupported'> {
  if (!isBackgroundGeofencingSupported()) return 'unsupported';
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== 'granted') return 'denied';
  const bg = await Location.requestBackgroundPermissionsAsync();
  return bg.status === 'granted' ? 'granted' : 'denied';
}

/** Returns 'granted' if BOTH foreground and background are granted. */
export async function getBackgroundLocationStatus(): Promise<'granted' | 'denied' | 'unsupported'> {
  if (!isBackgroundGeofencingSupported()) return 'unsupported';
  const fg = await Location.getForegroundPermissionsAsync();
  const bg = await Location.getBackgroundPermissionsAsync();
  if (fg.status === 'granted' && bg.status === 'granted') return 'granted';
  return 'denied';
}

/**
 * Sync the currently-monitored geofences to match a list of bounties.
 * - Trims to the 20 nearest for iOS's platform cap.
 * - If the bounty set is unchanged since last call, does nothing (battery).
 */
export async function syncBountyGeofences(
  bounties: BountyLike[],
  userLat?: number,
  userLng?: number,
): Promise<{ registered: number; skipped: boolean }> {
  if (!isBackgroundGeofencingSupported()) return { registered: 0, skipped: true };
  const status = await getBackgroundLocationStatus();
  if (status !== 'granted') return { registered: 0, skipped: true };

  // Sort by distance from user (nearest first) and trim to MAX_REGIONS.
  let scoped = bounties;
  if (userLat != null && userLng != null) {
    scoped = bounties
      .map(b => ({ b, d: haversineM(userLat, userLng, b.lat, b.lng) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, MAX_REGIONS)
      .map(x => x.b);
  } else {
    scoped = bounties.slice(0, MAX_REGIONS);
  }

  const currentIds = scoped.map(b => b.id).sort().join('|');
  const lastIds = (await SecureStore.getItemAsync(REGIONS_IDS_KEY)) || '';
  if (currentIds === lastIds && currentIds.length > 0) {
    return { registered: scoped.length, skipped: true };
  }

  const alreadyRunning = await Location.hasStartedGeofencingAsync(GEOFENCE_TASK).catch(() => false);
  if (alreadyRunning) {
    try { await Location.stopGeofencingAsync(GEOFENCE_TASK); } catch {}
  }

  if (scoped.length === 0) {
    await SecureStore.setItemAsync(REGIONS_CACHE_KEY, '{}');
    await SecureStore.setItemAsync(REGIONS_IDS_KEY, '');
    return { registered: 0, skipped: false };
  }

  const regions = scoped.map(b => ({
    identifier: b.id,
    latitude: b.lat,
    longitude: b.lng,
    radius: GEOFENCE_RADIUS_M,
    notifyOnEnter: true,
    notifyOnExit: false,
  }));
  await Location.startGeofencingAsync(GEOFENCE_TASK, regions);

  // Persist metadata so the task callback can build rich notification text
  const cache: Record<string, BountyLike> = {};
  for (const b of scoped) cache[b.id] = b;
  await SecureStore.setItemAsync(REGIONS_CACHE_KEY, JSON.stringify(cache));
  await SecureStore.setItemAsync(REGIONS_IDS_KEY, currentIds);
  return { registered: scoped.length, skipped: false };
}

/** Fully stop the background geofencing task and clear cache. */
export async function stopBountyGeofences() {
  if (!isBackgroundGeofencingSupported()) return;
  const running = await Location.hasStartedGeofencingAsync(GEOFENCE_TASK).catch(() => false);
  if (running) {
    try { await Location.stopGeofencingAsync(GEOFENCE_TASK); } catch {}
  }
  await SecureStore.setItemAsync(REGIONS_CACHE_KEY, '{}');
  await SecureStore.setItemAsync(REGIONS_IDS_KEY, '');
}

// ---------- utils ----------
function haversineM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371e3;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
