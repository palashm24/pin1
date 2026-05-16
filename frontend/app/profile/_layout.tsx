import { Stack } from 'expo-router';
import { C } from '../../src/theme';

export default function ProfileLayout() {
  return (
    <Stack screenOptions={{
      headerStyle: { backgroundColor: C.bg },
      headerTintColor: C.text,
      headerTitleStyle: { fontWeight: '800', letterSpacing: 0.5 },
      headerShadowVisible: false,
      contentStyle: { backgroundColor: C.bg },
    }} />
  );
}
