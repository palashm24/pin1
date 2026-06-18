import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { AuthProvider } from '../src/auth';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { Ionicons, MaterialIcons, MaterialCommunityIcons, FontAwesome5 } from '@expo/vector-icons';
import { View, ActivityIndicator, Platform } from 'react-native';
import { C } from '../src/theme';

// Keep splash up until fonts (and any other critical assets) are ready.
// On Android specifically, loading icon fonts lazily can fail with
// "Font file ... is empty" — pre-loading here fixes it.
SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  // Bundle every vector-icon font we actually use across the app.
  // Loading these up-front prevents Android's lazy-load race.
  const [fontsLoaded, fontError] = useFonts({
    ...Ionicons.font,
    ...MaterialIcons.font,
    ...MaterialCommunityIcons.font,
    ...FontAwesome5.font,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded, fontError]);

  // While fonts load on native, show a quick placeholder so we never render
  // an icon before its font is ready. On web Metro inlines fonts so this is
  // effectively instant.
  if (!fontsLoaded && !fontError && Platform.OS !== 'web') {
    return (
      <View style={{ flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={C.primary} size="large" />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#FFFFFF' } }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="(auth)" />
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="request-create" options={{ presentation: 'modal' }} />
          <Stack.Screen name="camera" options={{ presentation: 'fullScreenModal' }} />
          <Stack.Screen name="task/[id]" options={{ presentation: 'card' }} />
          <Stack.Screen name="profile" />
        </Stack>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
