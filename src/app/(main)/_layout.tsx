import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PaperTheme } from '@/constants/theme';
import { PERMISSIONS } from '@/constants/permissions';
import { usePermissions } from '@/hooks/use-permissions';
import { QrScannerProvider, useQrScanner } from '@/hooks/use-qr-scanner';

function CenterScanTabButton() {
  const { openScanner } = useQrScanner();

  return (
    <View style={styles.centerSlot}>
      <Pressable
        onPress={openScanner}
        style={({ pressed }) => [
          styles.centerButtonWrapper,
          pressed && styles.centerButtonPressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel="Scan QR Aset"
        accessibilityHint="Buka kamera untuk memindai stiker QR atau barcode aset"
        hitSlop={6}
      >
        <View style={styles.centerCircle}>
          <Ionicons name="qr-code-outline" size={25} color={PaperTheme.onAccent} />
        </View>
        <Text style={styles.centerLabel} numberOfLines={1}>
          Scan
        </Text>
      </Pressable>
    </View>
  );
}

function MainTabs() {
  const insets = useSafeAreaInsets();
  const bottomInset = insets.bottom > 0 ? insets.bottom : 8;
  const { can } = usePermissions();
  const canViewMaintenance = can(PERMISSIONS.MAINTENANCE_VIEW);

  return (
    <Tabs
      screenOptions={{
        headerShown: true,
        headerStyle: {
          backgroundColor: PaperTheme.topBarBg,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: PaperTheme.borderColor,
          elevation: 0,
          shadowOpacity: 0,
        },
        headerTintColor: PaperTheme.textPrimary,
        headerTitleStyle: {
          color: PaperTheme.textPrimary,
          fontWeight: '700',
          fontSize: 17,
        },
        tabBarStyle: {
          backgroundColor: PaperTheme.topBarBg,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: PaperTheme.borderColor,
          paddingTop: 6,
          paddingBottom: bottomInset,
          height: 58 + bottomInset,
          overflow: 'visible',
        },
        tabBarItemStyle: {
          paddingHorizontal: 0,
        },
        tabBarLabelStyle: {
          fontSize: 10,
          fontWeight: '600',
          marginTop: 1,
        },
        tabBarActiveTintColor: PaperTheme.accentColor,
        tabBarInactiveTintColor: PaperTheme.textMuted,
      }}
    >
      {/* 1. Beranda */}
      <Tabs.Screen
        name="beranda"
        options={{
          title: 'Beranda',
          headerTitle: 'Dashboard Aset',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'home' : 'home-outline'}
              size={22}
              color={typeof color === 'string' ? color : undefined}
            />
          ),
        }}
      />

      {/* 2. List Asset */}
      <Tabs.Screen
        name="list-asset"
        options={{
          title: 'Aset',
          headerTitle: 'Daftar Aset',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'cube' : 'cube-outline'}
              size={22}
              color={typeof color === 'string' ? color : undefined}
            />
          ),
        }}
      />

      {/* 3. Center Elevated Scan QR Trigger */}
      <Tabs.Screen
        name="scan-trigger"
        options={{
          title: 'Scan',
          tabBarLabel: () => null,
          tabBarButton: () => <CenterScanTabButton />,
        }}
        listeners={{
          tabPress: (e) => {
            e.preventDefault();
          },
        }}
      />

      {/* 4. Maintenance (Global Logbook) */}
      <Tabs.Screen
        name="maintenance"
        options={{
          href: canViewMaintenance ? '/(main)/maintenance' : null,
          title: 'Maintenance',
          headerTitle: 'Maintenance & Log Book',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'construct' : 'construct-outline'}
              size={22}
              color={typeof color === 'string' ? color : undefined}
            />
          ),
        }}
      />

      {/* 5. Profil */}
      <Tabs.Screen
        name="profil"
        options={{
          title: 'Profil',
          headerTitle: 'Profil Pengguna',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'person' : 'person-outline'}
              size={22}
              color={typeof color === 'string' ? color : undefined}
            />
          ),
        }}
      />

      {/* Hidden from bottom tab bar (accessible from Beranda & Profil) */}
      <Tabs.Screen
        name="stock-opname"
        options={{
          href: null,
          title: 'Opname',
          headerTitle: 'Proses Stock Opname',
          headerLeft: () => (
            <Pressable
              onPress={() => {
                if (router.canGoBack()) {
                  router.back();
                } else {
                  router.replace('/(main)/beranda');
                }
              }}
              style={({ pressed }) => [
                styles.headerBackButton,
                pressed && styles.headerBackButtonPressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Kembali"
              hitSlop={8}
            >
              <Ionicons name="chevron-back" size={24} color={PaperTheme.textPrimary} />
            </Pressable>
          ),
        }}
      />
    </Tabs>
  );
}

export default function MainLayout() {
  return (
    <QrScannerProvider>
      <MainTabs />
    </QrScannerProvider>
  );
}

const styles = StyleSheet.create({
  centerSlot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  centerButtonWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -14,
    minWidth: 56,
  },
  centerButtonPressed: {
    transform: [{ scale: 0.94 }],
    opacity: 0.92,
  },
  centerCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: PaperTheme.accentFill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: PaperTheme.topBarBg,
    ...Platform.select({
      ios: {
        shadowColor: PaperTheme.brandDark,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.28,
        shadowRadius: 8,
      },
      android: {
        elevation: 6,
      },
      default: {},
    }),
  },
  centerLabel: {
    marginTop: 2,
    fontSize: 10.5,
    fontWeight: '700',
    color: PaperTheme.accentColor,
  },
  headerBackButton: {
    marginLeft: 10,
    padding: 4,
    borderRadius: 8,
  },
  headerBackButtonPressed: {
    opacity: 0.6,
  },
});
