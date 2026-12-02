import { Tabs } from 'expo-router';
// 1. Import library ikon bawaan Expo
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function MainLayout() {
  const insets = useSafeAreaInsets();
  const bottomInset = insets.bottom > 0 ? insets.bottom : 8;

  return (
    <Tabs
      screenOptions={{
        headerShown: true,
        headerStyle: {
          backgroundColor: '#FFFFFF',
          borderBottomWidth: 1,
          borderBottomColor: '#E1E4E8',
          elevation: 0,
          shadowOpacity: 0,
        },
        headerTintColor: '#1F2328',
        headerTitleStyle: {
          color: '#1F2328',
          fontWeight: '700',
          fontSize: 17,
        },
        tabBarStyle: {
          backgroundColor: '#FFFFFF',
          borderTopWidth: 1,
          borderTopColor: '#E1E4E8',
          paddingTop: 6,
          paddingBottom: bottomInset,
          height: 58 + bottomInset,
        },
        tabBarActiveTintColor: '#0969DA',
        tabBarInactiveTintColor: '#656D76',
      }}
    >
      {/* Tombol 1: Beranda */}
      <Tabs.Screen
        name="beranda"
        options={{
          title: 'Beranda',
          headerTitle: 'Dashboard Aset',
          // Pasang ikon Rumah (Home)
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="home" size={size} color={typeof color === 'string' ? color : undefined} />
          ),
        }}
      />

      {/* Tombol 2: List Asset */}
      <Tabs.Screen
        name="list-asset"
        options={{
          title: 'List Asset',
          headerTitle: 'Daftar Aset',
          // Pasang ikon Daftar (List)
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="list" size={size} color={typeof color === 'string' ? color : undefined} />
          ),
        }}
      />

      {/* Tombol 3: Stock Opname */}
      <Tabs.Screen
        name="stock-opname"
        options={{
          title: 'Stock Opname',
          headerTitle: 'Proses Stock Opname',
          // Pasang ikon Pindai / Kotak Aset (Barcode/Qr)
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="qr-code" size={size} color={typeof color === 'string' ? color : undefined} />
          ),
        }}
      />
    </Tabs>
  );
}
