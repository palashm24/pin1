/**
 * Community Alerts — types and helpers shared between the map & sheets.
 */
import api from './api';

export type AlertCategory = 'hazard' | 'traffic' | 'weather' | 'sale' | 'event' | 'info';

export type CommunityAlert = {
  id: string;
  category: AlertCategory;
  text: string;
  lat: number;
  lng: number;
  upvotes: number;
  downvotes: number;
  score: number;
  my_vote: 'up' | 'down' | null;
  is_mine: boolean;
  distance_m: number;
  created_at: string;
  expires_at: string;
};

export type AlertCategoryConfig = {
  id: AlertCategory;
  emoji: string;
  label: string;
};

export const CATEGORY_COLORS: Record<AlertCategory, string> = {
  hazard: '#DC2626',   // red — danger
  traffic: '#F59E0B',  // amber — caution
  weather: '#3B82F6',  // blue — meteorological
  sale: '#10B981',     // emerald — money
  event: '#A855F7',    // violet — celebration
  info: '#64748B',     // slate — neutral
};

export const CATEGORY_FALLBACK: AlertCategoryConfig[] = [
  { id: 'hazard',  emoji: '⚠️', label: 'Hazard' },
  { id: 'traffic', emoji: '🚧', label: 'Traffic' },
  { id: 'weather', emoji: '🌧️', label: 'Weather' },
  { id: 'sale',    emoji: '🏷️', label: 'Sale / Deal' },
  { id: 'event',   emoji: '🎉', label: 'Event' },
  { id: 'info',    emoji: 'ℹ️', label: 'Info' },
];

export async function fetchAlertCategories(): Promise<AlertCategoryConfig[]> {
  try {
    const { data } = await api.get('/alerts/categories');
    return data;
  } catch {
    return CATEGORY_FALLBACK;
  }
}

export async function fetchNearbyAlerts(lat: number, lng: number): Promise<CommunityAlert[]> {
  const { data } = await api.get(`/alerts/nearby?lat=${lat}&lng=${lng}`);
  return data;
}

export async function createAlert(input: { category: AlertCategory; text: string; lat: number; lng: number }) {
  const { data } = await api.post('/alerts', input);
  return data as CommunityAlert;
}

export async function voteAlert(id: string, vote: 'up' | 'down' | 'clear') {
  const { data } = await api.post(`/alerts/${id}/vote`, { vote });
  return data as CommunityAlert;
}

export async function deleteAlert(id: string) {
  await api.delete(`/alerts/${id}`);
}

/** Human-readable time-ago label. */
export function alertTimeAgo(iso: string): string {
  try {
    const d = new Date(iso).getTime();
    const diff = Math.max(0, Date.now() - d);
    if (diff < 60_000) return 'just now';
    if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
    if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
    return `${Math.floor(diff / 86_400_000)}d ago`;
  } catch {
    return 'recently';
  }
}

/** Human-readable distance label. */
export function alertDistanceLabel(m: number): string {
  if (m < 1000) return `${Math.round(m)}m away`;
  return `${(m / 1000).toFixed(1)}km away`;
}
