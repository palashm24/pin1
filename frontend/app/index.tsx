import { useEffect } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '../src/auth';
import { C } from '../src/theme';

export default function Index() {
  const { user, loading, isGuest } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    // Authenticated OR explicit guest mode → enter app
    if (user || isGuest) router.replace('/(tabs)/map');
    else router.replace('/(auth)/login');
  }, [user, loading, isGuest, router]);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' }}>
      <ActivityIndicator color={C.primary} size="large" />
    </View>
  );
}
