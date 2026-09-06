import { Stack } from 'expo-router';
import { C } from '../../src/theme';

export default function AdminLayout() {
  return (
    <Stack screenOptions={{
      headerShown: false,
      contentStyle: { backgroundColor: C.bg },
      animation: 'slide_from_right',
    }} />
  );
}
