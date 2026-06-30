/**
 * Pre-defined request templates ("Quick Ask" chips).
 *
 * Each template prefills both the note and the suggested media_type when
 * tapped on the New Request screen.  Keep this list short and high-signal —
 * mobile users should be able to dispatch a request in one tap.
 */

import type { ComponentProps } from 'react';
import { Ionicons } from '@expo/vector-icons';

export type RequestTemplate = {
  id: string;
  /** Short label shown on the chip (≤ 14 chars). */
  label: string;
  /** Emoji rendered before the label for instant scanability. */
  emoji: string;
  /** Optional Ionicon (fallback if emoji rendering is disabled). */
  icon?: ComponentProps<typeof Ionicons>['name'];
  /** Note text that will be set into the request body. */
  note: string;
  /** Suggested media type. Defaults to 'photo' if omitted. */
  mediaType?: 'photo' | 'video';
};

export const REQUEST_TEMPLATES: RequestTemplate[] = [
  {
    id: 'busy',
    emoji: '🚦',
    icon: 'people',
    label: 'Is it busy?',
    note: 'How busy is this place right now? Show me the crowd.',
    mediaType: 'photo',
  },
  {
    id: 'open',
    emoji: '🚪',
    icon: 'time',
    label: 'Is it open?',
    note: 'Is this place open right now? Photo of the entrance / opening hours.',
    mediaType: 'photo',
  },
  {
    id: 'queue',
    emoji: '⏳',
    icon: 'hourglass',
    label: 'Queue length?',
    note: 'How long is the queue / wait line? Photo from the back of the queue.',
    mediaType: 'photo',
  },
  {
    id: 'menu',
    emoji: '📋',
    icon: 'list',
    label: 'Show menu',
    note: 'Photo of the menu and prices, please.',
    mediaType: 'photo',
  },
  {
    id: 'weather',
    emoji: '🌧️',
    icon: 'cloud',
    label: 'Weather now',
    note: "What's the weather / sky like right now at this spot?",
    mediaType: 'photo',
  },
  {
    id: 'parking',
    emoji: '🅿️',
    icon: 'car',
    label: 'Parking?',
    note: 'Is there parking available nearby? Photo of the parking area.',
    mediaType: 'photo',
  },
  {
    id: 'tickets',
    emoji: '🎫',
    icon: 'ticket',
    label: 'Ticket / entry',
    note: 'Ticket counter, entry fee, or pass info. Photo of the price board.',
    mediaType: 'photo',
  },
  {
    id: 'vibe',
    emoji: '✨',
    icon: 'sparkles',
    label: 'Vibe check',
    note: "Short video of the vibe right now — what's it like inside?",
    mediaType: 'video',
  },
];
