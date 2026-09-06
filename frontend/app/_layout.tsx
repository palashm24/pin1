import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { AuthProvider } from '../src/auth';
import '../src/i18n';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { View, ActivityIndicator, Platform } from 'react-native';
import { C } from '../src/theme';
import StreakWatcher from '../src/StreakWatcher';
import OnboardingCarousel from '../src/OnboardingCarousel';

// Keep splash up until fonts are ready.
// IMPORTANT: We load vector-icon fonts from our OWN /assets/fonts copies
// (NOT from @expo/vector-icons' node_modules vendor path). On Android Expo Go
// the vendor path occasionally resolves to an empty file and crashes with
// "Font file for ionicons is empty". Bundling our own copy fixes it forever.
SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    // Font family names must match exactly what @expo/vector-icons expects internally.
    Ionicons: require('../assets/fonts/Ionicons.ttf'),
    MaterialIcons: require('../assets/fonts/MaterialIcons.ttf'),
    MaterialCommunityIcons: require('../assets/fonts/MaterialCommunityIcons.ttf'),
    FontAwesome5_Solid: require('../assets/fonts/FontAwesome5_Solid.ttf'),
    FontAwesome5_Regular: require('../assets/fonts/FontAwesome5_Regular.ttf'),
    FontAwesome5_Brands: require('../assets/fonts/FontAwesome5_Brands.ttf'),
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
        <StreakWatcher />
        <OnboardingCarousel onFinished={() => {}} />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#FFFFFF' } }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="(auth)" />
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="request-create" options={{ presentation: 'modal' }} />
          <Stack.Screen name="camera" options={{ presentation: 'fullScreenModal' }} />
          <Stack.Screen name="task/[id]" options={{ presentation: 'card' }} />
          <Stack.Screen name="profile" />
          <Stack.Screen name="admin" />
          <Stack.Screen name="payment" />
        </Stack>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
