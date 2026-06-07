import { Stack } from 'expo-router';
import { C } from '../../src/theme';

/**
 * Profile sub-stack. Header is disabled globally here because we render a
 * custom <ScreenHeader> inside each screen — this guarantees the back button
 * is always visible on iOS Expo Go (which sometimes hides the native nav
 * header behind the notch) and looks identical on Android and web.
 */
export default function ProfileLayout() {
  return (
    <Stack screenOptions={{
      headerShown: false,
      contentStyle: { backgroundColor: C.bg },
      animation: 'slide_from_right',
    }} />
  );
}
