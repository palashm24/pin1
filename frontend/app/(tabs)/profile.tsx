import { useCallback, useEffect, useState } from 'react';
import { View, Text, Switch, TouchableOpacity, StyleSheet, ScrollView, Alert, Platform } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { LANGUAGES } from '../../src/i18n';
import { C } from '../../src/theme';
import api from '../../src/api';
import { useAuth } from '../../src/auth';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { BadgeCardAuto, BadgeChip, fetchMyBadge, type BadgeData } from '../../src/Badge';
import {
  isBackgroundGeofencingSupported,
  requestBackgroundLocation,
  getBackgroundLocationStatus,
  stopBountyGeofences,
} from '../../src/backgroundGeofence';

type Item = { icon: string; labelKey: string; href: string; subKey?: string; testID?: string };

const SUPPORT: Item[] = [
  { icon: 'mail-unread-outline', labelKey: 'profile.inbox', href: '/profile/inbox', testID: 'profile-inbox' },
  { icon: 'help-circle-outline', labelKey: 'profile.helpCenter', href: '/profile/help-center', testID: 'profile-help' },
  { icon: 'people-circle-outline', labelKey: 'profile.communityGuidelines', href: '/profile/community-guidelines', testID: 'profile-community' },
  { icon: 'chatbubbles-outline', labelKey: 'profile.contactUs', href: '/profile/contact', testID: 'profile-contact' },
  { icon: 'shield-outline', labelKey: 'profile.privacyPolicy', href: '/profile/privacy', testID: 'profile-privacy' },
  { icon: 'document-text-outline', labelKey: 'profile.termsOfService', href: '/profile/terms', testID: 'profile-terms' },
  { icon: 'information-circle-outline', labelKey: 'profile.about', href: '/profile/about', testID: 'profile-about' },
];

const SETTINGS: Item[] = [
  { icon: 'shield-checkmark-outline', labelKey: 'profile.security', subKey: 'profile.securitySub', href: '/profile/security', testID: 'profile-security' },
  { icon: 'notifications-outline', labelKey: 'profile.notifications', subKey: 'profile.notificationsSub', href: '/profile/notifications', testID: 'profile-notifications' },
  { icon: 'pricetag-outline', labelKey: 'profile.partnerCode', subKey: 'profile.partnerCodeSub', href: '/profile/partner-code', testID: 'profile-partner' },
  { icon: 'language-outline', labelKey: 'profile.appLanguage', href: '/profile/language', testID: 'profile-language' },
];

export default function Profile() {
  const { user, refresh, signOut } = useAuth();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const [badge, setBadge] = useState<BadgeData | null>(null);
  const [bgAlerts, setBgAlerts] = useState<'granted' | 'denied' | 'unsupported'>('denied');

  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  // Refresh badge every time the tab gains focus (cheap query)
  useEffect(() => {
    fetchMyBadge().then(setBadge).catch(() => {});
  }, [user?.id]);

  // Check current background-location grant status on mount
  useEffect(() => {
    getBackgroundLocationStatus().then(setBgAlerts).catch(() => {});
  }, []);

  const toggle = async (v: boolean) => {
    await api.post('/user/availability', { available: v });
    refresh();
  };

  const toggleBgAlerts = async (next: boolean) => {
    if (!isBackgroundGeofencingSupported()) {
      Alert.alert(t('profile.webNotSupported'), t('profile.webNotSupportedMsg'));
      return;
    }
    if (!next) {
      await stopBountyGeofences();
      setBgAlerts('denied');
      return;
    }
    const result = await requestBackgroundLocation();
    setBgAlerts(result);
    if (result === 'denied') {
      Alert.alert(
        t('profile.bgRequired'),
        t('profile.bgRequiredMsg'),
      );
    } else if (result === 'granted') {
      Alert.alert(t('profile.bgEnabled'), t('profile.bgEnabledMsg'));
    }
  };

  const onLogout = () => {
    Alert.alert(t('profile.signOutTitle'), t('profile.signOutMsg'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('profile.signOutConfirm'), style: 'default', onPress: async () => { await signOut(); router.replace('/(auth)/login'); } },
    ]);
  };

  const onDelete = () => {
    router.push('/profile/delete-account');
  };

  const currentLangNative = LANGUAGES.find(l => l.code === i18n.language)?.native || 'English';

  const renderItem = (item: Item, index: number) => (
    <Animated.View key={item.labelKey} entering={FadeInDown.delay(40 * index).duration(380)}>
      <TouchableOpacity testID={item.testID} style={s.item} onPress={() => router.push(item.href as any)} activeOpacity={0.7}>
        <View style={s.iconWrap}><Ionicons name={item.icon as any} size={20} color={C.primary} /></View>
        <View style={{ flex: 1 }}>
          <Text style={s.itemLabel}>{t(item.labelKey)}</Text>
          {item.subKey ? <Text style={s.itemSub}>{t(item.subKey)}</Text>
            : item.labelKey === 'profile.appLanguage' ? <Text style={s.itemSub}>{currentLangNative}</Text> : null}
        </View>
        <Ionicons name="chevron-forward" size={18} color={C.textMuted} />
      </TouchableOpacity>
    </Animated.View>
  );

  return (
    <SafeAreaView style={s.container} edges={['top']}>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <View style={s.header}>
          <View style={s.avatar}><Text style={s.avatarText}>{user?.username?.[0]?.toUpperCase()}</Text></View>
          <Text style={s.username} testID="profile-username">{user?.username}</Text>
          <Text style={s.id}>{t('profile.anonymousId', { id: user?.id?.slice(0, 8) })}</Text>
          <View style={{ marginTop: 8 }}>
            <BadgeChip badge={badge} />
          </View>
        </View>

        <View style={s.content}>
          <BadgeCardAuto />

          <View style={s.bento}>
            <View style={s.bentoCard}>
              <Text style={s.bentoNum}>{user?.rating_avg?.toFixed(1) ?? '5.0'}</Text>
              <Text style={s.bentoLabel}>{t('profile.rating')}</Text>
              <Ionicons name="star" size={14} color={C.primary} style={{ position: 'absolute', top: 12, right: 12 }} />
            </View>
            <View style={s.bentoCard}>
              <Text style={s.bentoNum}>{user?.tasks_done ?? 0}</Text>
              <Text style={s.bentoLabel}>{t('profile.tasks')}</Text>
            </View>
            <View style={s.bentoCard}>
              <Text style={[s.bentoNum, { color: C.primary }]}>{((user as any)?.promo_balance ?? 0) + ((user as any)?.cash_balance ?? 0)}</Text>
              <Text style={s.bentoLabel}>{t('profile.credits')}</Text>
            </View>
          </View>

          <View style={s.row}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
              <View style={s.iconWrap}><Ionicons name="radio-outline" size={20} color={C.primary} /></View>
              <View style={{ flex: 1 }}>
                <Text style={s.rowTitle}>{t('profile.receiveRequests')}</Text>
                <Text style={s.rowSub}>{user?.available ? t('profile.visibleOnRadar') : t('profile.offlineInvisible')}</Text>
              </View>
            </View>
            <Switch
              testID="availability-toggle"
              value={user?.available ?? false}
              onValueChange={toggle}
              trackColor={{ true: C.primary, false: '#ccc' }}
              thumbColor="#fff"
            />
          </View>

          {/* Background bounty alerts — native-only, opt-in */}
          {Platform.OS !== 'web' && (
            <View style={s.row}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
                <View style={s.iconWrap}><Ionicons name="navigate-circle-outline" size={20} color={C.primary} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={s.rowTitle}>{t('profile.bgTitle')}</Text>
                  <Text style={s.rowSub}>
                    {bgAlerts === 'granted'
                      ? t('profile.bgOn')
                      : t('profile.bgOff')}
                  </Text>
                </View>
              </View>
              <Switch
                testID="bg-alerts-toggle"
                value={bgAlerts === 'granted'}
                onValueChange={toggleBgAlerts}
                trackColor={{ true: C.primary, false: '#ccc' }}
                thumbColor="#fff"
              />
            </View>
          )}

          {/* REWARDS */}
          <Text style={s.section}>{t('profile.sectionRewards')}</Text>
          {renderItem({ icon: 'ribbon-outline', labelKey: 'profile.rewards', subKey: 'profile.rewardsSub', href: '/profile/rewards', testID: 'profile-rewards' }, 0)}

          {/* SUPPORT */}
          <Text style={s.section}>{t('profile.sectionSupport')}</Text>
          {SUPPORT.map((it, i) => renderItem(it, i))}

          {/* SETTINGS */}
          <Text style={s.section}>{t('profile.sectionSettings')}</Text>
          {SETTINGS.map((it, i) => renderItem(it, i))}

          {/* ADMIN — only visible to accounts with is_admin=true */}
          {user?.is_admin && (
            <>
              <Text style={s.section}>ADMIN</Text>
              {renderItem({ icon: 'shield-half-outline', labelKey: 'profile.adminAppeals', subKey: undefined, href: '/admin/appeals', testID: 'profile-admin-appeals' } as any, 0)}
            </>
          )}

          {/* SIGN OUT */}
          <TouchableOpacity testID="logout-button" style={s.signOut} onPress={onLogout}>
            <Ionicons name="log-out-outline" size={20} color={C.secondary} />
            <Text style={{ color: C.secondary, fontWeight: '800', letterSpacing: 1 }}>{t('profile.signOut')}</Text>
          </TouchableOpacity>

          {/* DELETE */}
          <TouchableOpacity testID="delete-account-button" style={s.delete} onPress={onDelete}>
            <Ionicons name="trash-outline" size={18} color={C.danger} />
            <Text style={{ color: C.danger, fontWeight: '800', letterSpacing: 1 }}>{t('profile.deleteAccount')}</Text>
          </TouchableOpacity>

          <Text style={s.brand}>pin1 · v1.0.0</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  header: { padding: 32, alignItems: 'center', backgroundColor: C.primarySoft },
  avatar: { width: 84, height: 84, borderRadius: 999, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#FFFFFF', fontSize: 36, fontWeight: '900' },
  username: { color: C.text, fontSize: 24, fontWeight: '900', marginTop: 16, letterSpacing: -0.5 },
  id: { color: C.textMuted, fontSize: 10, letterSpacing: 2, marginTop: 4 },
  content: { padding: 16 },
  bento: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  bentoCard: { flex: 1, backgroundColor: C.surface, padding: 16, borderRadius: 14, borderWidth: 1, borderColor: C.border },
  bentoNum: { color: C.text, fontSize: 30, fontWeight: '900', letterSpacing: -1 },
  bentoLabel: { color: C.textMuted, fontSize: 10, letterSpacing: 2, marginTop: 4 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 14, backgroundColor: C.surface, borderRadius: 14, borderWidth: 1, borderColor: C.border, marginBottom: 4 },
  rowTitle: { color: C.text, fontWeight: '800', fontSize: 14 },
  rowSub: { color: C.textMuted, fontSize: 12, marginTop: 2 },
  section: { color: C.textMuted, fontSize: 11, letterSpacing: 2, fontWeight: '700', marginTop: 24, marginBottom: 10 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, backgroundColor: C.surface, borderRadius: 14, marginBottom: 8, borderWidth: 1, borderColor: C.border },
  iconWrap: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border },
  itemLabel: { color: C.text, fontWeight: '800', fontSize: 14 },
  itemSub: { color: C.textMuted, fontSize: 12, marginTop: 2 },
  signOut: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 16, borderRadius: 14, borderWidth: 1, borderColor: C.secondary, marginTop: 24 },
  delete: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 16, borderRadius: 14, borderWidth: 1, borderColor: C.danger, marginTop: 10, backgroundColor: C.dangerSoft },
  brand: { color: C.textDim, fontSize: 11, textAlign: 'center', marginTop: 24, letterSpacing: 2 },
});
