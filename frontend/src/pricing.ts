import { useEffect, useState } from 'react';
import api from './api';

export type Pricing = {
  tier: 'T1' | 'T2' | 'T3';
  country_code: string;
  currency: string;       // 'USD' | 'INR' | etc.
  symbol: string;         // '$' | '₹'
  credit_value: number;   // 1 credit = N of local currency
  photo_cost: number; photo_reward: number;
  video_cost: number; video_reward: number;
  min_topup_credits: number;
  signup_bonus: number;
  reaction_bonus: number;
  bounty_ladder: number[];
};

// Default to T3 (India) until /api/pricing/me responds — keeps UI rendering.
const DEFAULT: Pricing = {
  tier: 'T3', country_code: 'IN', currency: 'INR', symbol: '₹', credit_value: 1,
  photo_cost: 5, photo_reward: 3, video_cost: 10, video_reward: 5,
  min_topup_credits: 50, signup_bonus: 100, reaction_bonus: 5,
  bounty_ladder: [25, 50, 100],
};

/** Convert an integer credit amount to a localized currency string. */
export function formatPrice(credits: number, p: Pricing | null | undefined): string {
  const px = p || DEFAULT;
  const value = credits * px.credit_value;
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency', currency: px.currency,
      maximumFractionDigits: value >= 1 ? 2 : 2,
      minimumFractionDigits: px.currency === 'INR' ? 0 : 2,
    }).format(value);
  } catch {
    return `${px.symbol}${value.toFixed(2)}`;
  }
}

/** Hook that fetches the current user's pricing tier once. */
export function usePricing() {
  const [p, setP] = useState<Pricing | null>(null);
  useEffect(() => {
    let alive = true;
    api.get('/pricing/me').then(r => { if (alive) setP(r.data); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  return p;
}
