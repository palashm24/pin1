import { useCallback } from 'react';
import { View, Text, Switch, TouchableOpacity, StyleSheet, ImageBackground } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { C } from '../../src/theme';
import api from '../../src/api';
import { useAuth } from '../../src/auth';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function Profile() {
  const { user, refresh, signOut } = useAuth();
  const router = useRouter();

  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  const toggle = async (v: boolean) => {
    await api.post('/user/availability', { available: v });
    refresh();
  };

  const onLogout = async () => {
    await signOut();
    router.replace('/(auth)/login');
  };

  return (
    <SafeAreaView style={s.container} edges={['top']}>
      <ImageBackground
        source={{ uri: 'https://images.unsplash.com/photo-1761519269966-8cb088937686?crop=entropy&cs=srgb&fm=jpg&ixid=M3w3NDQ2NDF8MHwxfHNlYXJjaHwxfHxkYXJrJTIwYWJzdHJhY3QlMjBuZW9uJTIwZ2VvbWV0cmljJTIwYmFja2dyb3VuZHxlbnwwfHx8fDE3Nzg2ODYyODh8MA&ixlib=rb-4.1.0&q=85' }}
        style={s.header}
        imageStyle={{ opacity: 0.2 }}
      >
        <View style={s.avatar}><Text style={s.avatarText}>{user?.username?.[0]?.toUpperCase()}</Text></View>
        <Text style={s.username} testID="profile-username">{user?.username}</Text>
        <Text style={s.id}>ANONYMOUS · ID {user?.id?.slice(0, 8)}</Text>
      </ImageBackground>

      <View style={s.content}>
        <View style={s.bento}>
          <View style={s.bentoCard}>
            <Text style={s.bentoNum}>{user?.rating_avg?.toFixed(1) ?? '5.0'}</Text>
            <Text style={s.bentoLabel}>RATING</Text>
            <Ionicons name="star" size={14} color={C.primary} style={{ position: 'absolute', top: 12, right: 12 }} />
          </View>
          <View style={s.bentoCard}>
            <Text style={s.bentoNum}>{user?.tasks_done ?? 0}</Text>
            <Text style={s.bentoLabel}>TASKS</Text>
          </View>
          <View style={s.bentoCard}>
            <Text style={[s.bentoNum, { color: C.primary }]}>{user?.credits ?? 0}</Text>
            <Text style={s.bentoLabel}>CREDITS</Text>
          </View>
        </View>

        <View style={s.row}>
          <View>
            <Text style={s.rowTitle}>RECEIVE REQUESTS</Text>
            <Text style={s.rowSub}>{user?.available ? 'You are visible on radar' : 'Offline · invisible to others'}</Text>
          </View>
          <Switch
            testID="availability-toggle"
            value={user?.available ?? false}
            onValueChange={toggle}
            trackColor={{ true: C.primary, false: '#333' }}
            thumbColor="#FFFFFF"
          />
        </View>

        <TouchableOpacity testID="logout-button" style={s.logout} onPress={onLogout}>
          <Ionicons name="log-out-outline" size={18} color={C.danger} />
          <Text style={{ color: C.danger, fontWeight: '800', letterSpacing: 1 }}>SIGN OUT</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  header: { padding: 32, alignItems: 'center', borderBottomWidth: 1, borderBottomColor: C.border },
  avatar: { width: 84, height: 84, borderRadius: 999, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#FFFFFF', fontSize: 36, fontWeight: '900' },
  username: { color: C.text, fontSize: 24, fontWeight: '900', marginTop: 16, letterSpacing: -0.5 },
  id: { color: C.textMuted, fontSize: 10, letterSpacing: 2, marginTop: 4 },
  content: { padding: 16 },
  bento: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  bentoCard: { flex: 1, backgroundColor: C.surface, padding: 16, borderRadius: 14, borderWidth: 1, borderColor: C.border },
  bentoNum: { color: C.text, fontSize: 30, fontWeight: '900', letterSpacing: -1 },
  bentoLabel: { color: C.textMuted, fontSize: 10, letterSpacing: 2, marginTop: 4 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, backgroundColor: C.surface, borderRadius: 14, borderWidth: 1, borderColor: C.border, marginBottom: 12 },
  rowTitle: { color: C.text, fontWeight: '800', fontSize: 13, letterSpacing: 1 },
  rowSub: { color: C.textMuted, fontSize: 11, marginTop: 4 },
  logout: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 16, borderRadius: 14, borderWidth: 1, borderColor: C.danger, marginTop: 24 },
});
