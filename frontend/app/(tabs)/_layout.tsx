import { useEffect, useState } from 'react';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { C } from '../../src/theme';
import { useAuth } from '../../src/auth';
import api from '../../src/api';

export default function TabsLayout() {
  const { t } = useTranslation();
  const { user, isGuest } = useAuth();
  const [inboxCount, setInboxCount] = useState(0);

  // Lightweight in-app "new task" awareness — no push notifications involved.
  // Polls the inbox periodically while the app is open/foregrounded so a
  // receiver notices new incoming tasks without having to manually check
  // the Tasks tab.
  useEffect(() => {
    if (!user || isGuest) { setInboxCount(0); return; }
    let alive = true;
    const poll = async () => {
      try {
        const { data } = await api.get('/requests/inbox');
        if (alive) setInboxCount(Array.isArray(data) ? data.length : 0);
      } catch {}
    };
    poll();
    const i = setInterval(poll, 15000);
    return () => { alive = false; clearInterval(i); };
  }, [user?.id, isGuest]);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: C.primary,
        tabBarInactiveTintColor: C.textMuted,
        tabBarStyle: {
          backgroundColor: C.surface,
          borderTopColor: C.border,
          borderTopWidth: 1,
          height: 84,
          paddingTop: 8,
        },
        tabBarLabelStyle: { fontSize: 10, letterSpacing: 1, fontWeight: '700' },
      }}
    >
      <Tabs.Screen name="map" options={{ title: t('tabs.radar'), tabBarIcon: ({ color, size }) => <Ionicons name="locate" size={size} color={color} /> }} />
      <Tabs.Screen
        name="feed"
        options={{
          title: t('tabs.tasks'),
          tabBarIcon: ({ color, size }) => <Ionicons name="flash" size={size} color={color} />,
          tabBarBadge: inboxCount > 0 ? (inboxCount > 9 ? '9+' : inboxCount) : undefined,
          tabBarBadgeStyle: { backgroundColor: C.danger },
        }}
      />
      <Tabs.Screen name="wallet" options={{ title: t('tabs.wallet'), tabBarIcon: ({ color, size }) => <Ionicons name="wallet" size={size} color={color} /> }} />
      <Tabs.Screen name="profile" options={{ title: t('tabs.profile'), tabBarIcon: ({ color, size }) => <Ionicons name="person-circle" size={size} color={color} /> }} />
    </Tabs>
  );
}
