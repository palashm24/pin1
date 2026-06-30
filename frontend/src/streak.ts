/**
 * Daily Streak — habit-loop client helpers.
 *
 * Every day the user opens the app we POST /streak/checkin and credit promo
 * balance. Big milestones (7, 14, 21, ... and 30, 60, 90, ...) award bonus
 * promo credits. Promo credits are internal currency, not real money.
 */
import api from './api';

export type StreakState = {
  streak_days: number;
  awarded_credits: number;
  claimed_today: boolean;
  is_new_milestone: boolean;
  next_milestone: { target_day: number; reward: number };
  message: string;
};

/** Idempotent — safe to call multiple times per day. */
export async function checkInStreak(): Promise<StreakState | null> {
  try {
    const { data } = await api.post('/streak/checkin');
    return data;
  } catch {
    return null;
  }
}

export async function fetchStreak(): Promise<{
  streak_days: number;
  last_streak_at: string | null;
  claimed_today: boolean;
  today_reward: number;
  next_milestone: { target_day: number; reward: number };
  total_streak_credits: number;
} | null> {
  try { const { data } = await api.get('/streak/me'); return data; } catch { return null; }
}
