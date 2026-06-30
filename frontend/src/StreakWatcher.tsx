/**
 * StreakWatcher — mounted globally inside the AuthProvider. Once a real user
 * (non-guest) is loaded, it POSTs /streak/checkin once per app launch. If the
 * server awards credits today, it renders a celebratory StreakBanner.
 *
 * Idempotent on the backend: re-checking the same day is a no-op.
 */
import { useEffect, useState, useRef } from 'react';
import { useAuth } from './auth';
import { checkInStreak, type StreakState } from './streak';
import StreakBanner from './StreakBanner';

export default function StreakWatcher() {
  const { user, isGuest, refresh } = useAuth();
  const [banner, setBanner] = useState<StreakState | null>(null);
  const claimedThisLaunch = useRef(false);

  useEffect(() => {
    if (!user || isGuest) return;
    if (claimedThisLaunch.current) return;
    claimedThisLaunch.current = true;
    (async () => {
      const result = await checkInStreak();
      if (result && result.awarded_credits > 0) {
        setBanner(result);
        // Refresh user balance so the wallet/header reflect new credits
        refresh().catch(() => {});
      }
    })();
  }, [user, isGuest, refresh]);

  if (!banner) return null;
  return <StreakBanner data={banner} onDismiss={() => setBanner(null)} />;
}
