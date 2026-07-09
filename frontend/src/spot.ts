// Spot Feed — shared helpers, types and constants.

export type SpotPost = {
  id: string;
  lat: number;
  lng: number;
  media_type: 'photo' | 'video';
  media_base64?: string;
  caption?: string;
  location_name?: string;
  created_at: string;
  expires_at: string;
  reactions: Record<string, number>;
  reaction_total: number;
  my_reactions: Record<string, boolean>;
  view_count: number;
  is_hot: boolean;
  can_remove: boolean;
  receiver_id?: string;
  receiver_username?: string;
};

export type SpotCluster = {
  anchor_lat: number;
  anchor_lng: number;
  location_name?: string;
  count: number;
  hot: boolean;
  latest_id: string;
  latest_media_type: 'photo' | 'video';
  latest_created_at: string;
  ids: string[];
};

// Emoji code → display glyph
export const REACTIONS: { code: string; glyph: string; label: string }[] = [
  { code: 'fire', glyph: '🔥', label: 'Fire' },
  { code: 'love', glyph: '❤️', label: 'Love' },
  { code: 'eyes', glyph: '👀', label: 'Eyes' },
  { code: 'wow',  glyph: '🤯', label: 'Mind blown' },
  { code: 'pin',  glyph: '📍', label: 'Save' },
];

export function timeAgo(iso: string): string {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

export function timeUntilVanish(expiresIso: string): string {
  const s = (new Date(expiresIso).getTime() - Date.now()) / 1000;
  if (s <= 0) return 'expired';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h <= 0) return `${m}m`;
  return `${h}h ${m}m`;
}
