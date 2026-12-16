import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { API_BASE_URL } from '../constants/api';
import { DEFAULT_ROLE_PERMISSIONS, normalizePermissions } from '../constants/permissions';
import { PaperTheme } from '../constants/theme';
import { usePermissions } from '../hooks/use-permissions';
import { registerForPushNotificationsAsync } from '../services/notificationService';
import { useOfflineSync } from '../services/offline/offlineContext';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const PRESS_EASING = Easing.bezier(0.23, 1, 0.32, 1);

type FocusedField = 'username' | 'password' | null;

interface FieldErrors {
  username?: string;
  password?: string;
}

export default function LoginScreen() {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const { setPermissionsImmediate } = usePermissions();
  const { onUserLoggedIn } = useOfflineSync();
  const passwordInputRef = useRef<ComponentRef<typeof TextInput>>(null);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [focusedField, setFocusedField] = useState<FocusedField>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  const buttonScale = useSharedValue(1);
  const appVersion = Constants.expoConfig?.version ?? '1.0.0';

  useEffect(() => {
    // Ambil username terakhir yang tersimpan untuk memudahkan pengisian ulang
    SecureStore.getItemAsync('user_id').then((savedUser) => {
      if (savedUser) {
        setUsername(savedUser);
      }
    });
  }, []);

  const buttonAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: buttonScale.value }],
  }));

  const handlePressIn = () => {
    if (reducedMotion || isLoading) return;
    buttonScale.value = withTiming(0.98, { duration: 110, easing: PRESS_EASING });
  };

  const handlePressOut = () => {
    if (reducedMotion) return;
    buttonScale.value = withTiming(1, { duration: 140, easing: PRESS_EASING });
  };

  const handleUsernameChange = (value: string) => {
    setUsername(value);
    if (fieldErrors.username && value.trim().length > 0) {
      setFieldErrors((prev) => ({ ...prev, username: undefined }));
    }
    if (formError) setFormError(null);
  };

  const handlePasswordChange = (value: string) => {
    setPassword(value);
    if (fieldErrors.password && value.length > 0) {
      setFieldErrors((prev) => ({ ...prev, password: undefined }));
    }
    if (formError) setFormError(null);
  };

  const handleClearUsername = () => {
    setUsername('');
    if (formError) setFormError(null);
  };

  const handleLogin = async () => {
    if (isLoading) return;

    const trimmedUsername = username.trim();
    const nextErrors: FieldErrors = {};

    if (!trimmedUsername) {
      nextErrors.username = 'Username wajib diisi.';
    }
    if (!password) {
      nextErrors.password = 'Password wajib diisi.';
    }

    if (nextErrors.username || nextErrors.password) {
      setFieldErrors(nextErrors);
      setFormError(null);
      return;
    }

    Keyboard.dismiss();
    setFieldErrors({});
    setFormError(null);
    setIsLoading(true);

    try {
      const loginUrl = `${API_BASE_URL}/login`;
      console.log('[Login] POST', loginUrl, { username: trimmedUsername });

      const response = await fetch(loginUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: trimmedUsername, password }),
      });

      const result = await response.json();
      console.log('[Login] Response', response.status, result);

      // Karena API me-return array: [ { status: "success", token: "..." } ]
      if (Array.isArray(result) && result.length > 0 && result[0].status === 'success') {
        const tokennya = result[0].token;
        const role = String(result[0].role || 'USER').toUpperCase() === 'ADMIN' ? 'ADMIN' : 'USER';
        const permissions = Array.isArray(result[0].permissions)
          ? normalizePermissions(result[0].permissions)
          : [...DEFAULT_ROLE_PERMISSIONS[role]];

        await SecureStore.setItemAsync('user_token', tokennya);
        await SecureStore.setItemAsync('user_id', trimmedUsername);
        await SecureStore.setItemAsync('user_role', role);
        await SecureStore.setItemAsync('user_permissions', JSON.stringify(permissions));
        setPermissionsImmediate(permissions, role === 'ADMIN');

        // Isolasi cache akun & mulai pemanasan cache master untuk mode offline
        await onUserLoggedIn(trimmedUsername);

        // Daftarkan token FCM perangkat ke topic bm_maintenance
        registerForPushNotificationsAsync(trimmedUsername).catch((err) => {
          console.warn('[FCM] Error registrasi token di login:', err);
        });

        router.replace('/(main)/beranda');
      } else {
        setFormError('Username atau password salah. Periksa kembali kredensial Anda.');
      }
    } catch (error) {
      setFormError('Tidak dapat terhubung ke server. Periksa koneksi internet Anda lalu coba lagi.');
      console.log(error);
    } finally {
      setIsLoading(false);
    }
  };

  const getFieldIconColor = (field: 'username' | 'password') => {
    if (fieldErrors[field]) return PaperTheme.danger;
    if (focusedField === field) return PaperTheme.accentColor;
    return PaperTheme.textMuted;
  };

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Math.max(insets.top + 20, 32),
            paddingBottom: Math.max(insets.bottom + 24, 32),
          },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        <View style={styles.contentWrap}>
          {/* Brand Identity Header */}
          <View style={styles.brandHeader}>
            <View style={styles.logoFrame}>
              <Image
                source={require('../../assets/images/akr-circle-logo.png')}
                style={styles.logoImage}
                resizeMode="contain"
                accessible
                accessibilityLabel="Logo AKR Land"
              />
            </View>
            <Text style={styles.appTitle}>Asset Tracker</Text>
            <Text style={styles.appSubtitle}>AKR Land Enterprise Asset Management</Text>
          </View>

          {/* Sign-In Card */}
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>Masuk ke Akun</Text>
              <Text style={styles.cardDescription}>
                Gunakan kredensial AKR Land untuk mengelola aset dan opname.
              </Text>
            </View>

            {formError ? (
              <View
                style={styles.errorBanner}
                accessible
                accessibilityRole="alert"
                accessibilityLiveRegion="polite"
              >
                <Ionicons
                  name="alert-circle-outline"
                  size={18}
                  color={PaperTheme.danger}
                  style={styles.errorBannerIcon}
                />
                <Text style={styles.errorBannerText}>{formError}</Text>
              </View>
            ) : null}

            {/* Username Field */}
            <View style={styles.fieldGroup}>
              <Text style={styles.inputLabel}>Username</Text>
              <View
                style={[
                  styles.inputContainer,
                  focusedField === 'username' && styles.inputContainerFocused,
                  fieldErrors.username ? styles.inputContainerError : null,
                  isLoading && styles.inputContainerDisabled,
                ]}
              >
                <Ionicons
                  name="person-outline"
                  size={18}
                  color={getFieldIconColor('username')}
                  style={styles.leadingIcon}
                />
                <TextInput
                  style={styles.textInput}
                  placeholder="Masukkan username"
                  placeholderTextColor={PaperTheme.textMuted}
                  value={username}
                  onChangeText={handleUsernameChange}
                  onFocus={() => setFocusedField('username')}
                  onBlur={() => setFocusedField((prev) => (prev === 'username' ? null : prev))}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="username"
                  textContentType="username"
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => passwordInputRef.current?.focus()}
                  editable={!isLoading}
                  accessibilityLabel="Username"
                />
                {username.length > 0 && !isLoading ? (
                  <Pressable
                    onPress={handleClearUsername}
                    style={styles.trailingButton}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel="Hapus username"
                  >
                    <Ionicons name="close-circle" size={18} color={PaperTheme.textMuted} />
                  </Pressable>
                ) : null}
              </View>
              {fieldErrors.username ? (
                <Text style={styles.fieldErrorText} accessibilityLiveRegion="polite">
                  {fieldErrors.username}
                </Text>
              ) : null}
            </View>

            {/* Password Field */}
            <View style={styles.fieldGroup}>
              <Text style={styles.inputLabel}>Password</Text>
              <View
                style={[
                  styles.inputContainer,
                  focusedField === 'password' && styles.inputContainerFocused,
                  fieldErrors.password ? styles.inputContainerError : null,
                  isLoading && styles.inputContainerDisabled,
                ]}
              >
                <Ionicons
                  name="lock-closed-outline"
                  size={18}
                  color={getFieldIconColor('password')}
                  style={styles.leadingIcon}
                />
                <TextInput
                  ref={passwordInputRef}
                  style={styles.textInput}
                  placeholder="Masukkan password"
                  placeholderTextColor={PaperTheme.textMuted}
                  secureTextEntry={!showPassword}
                  value={password}
                  onChangeText={handlePasswordChange}
                  onFocus={() => setFocusedField('password')}
                  onBlur={() => setFocusedField((prev) => (prev === 'password' ? null : prev))}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="password"
                  textContentType="password"
                  returnKeyType="done"
                  onSubmitEditing={handleLogin}
                  editable={!isLoading}
                  accessibilityLabel="Password"
                />
                <Pressable
                  onPress={() => setShowPassword((prev) => !prev)}
                  style={styles.trailingButton}
                  hitSlop={8}
                  disabled={isLoading}
                  accessibilityRole="button"
                  accessibilityLabel={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                >
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color={PaperTheme.textSecondary}
                  />
                </Pressable>
              </View>
              {fieldErrors.password ? (
                <Text style={styles.fieldErrorText} accessibilityLiveRegion="polite">
                  {fieldErrors.password}
                </Text>
              ) : null}
            </View>

            {/* Primary CTA */}
            <AnimatedPressable
              style={[
                styles.submitButton,
                isLoading && styles.submitButtonLoading,
                buttonAnimatedStyle,
              ]}
              onPress={handleLogin}
              onPressIn={handlePressIn}
              onPressOut={handlePressOut}
              disabled={isLoading}
              accessibilityRole="button"
              accessibilityLabel={isLoading ? 'Memproses login' : 'Masuk'}
              accessibilityState={{ disabled: isLoading, busy: isLoading }}
            >
              {isLoading ? (
                <View style={styles.loadingRow}>
                  <ActivityIndicator size="small" color={PaperTheme.onAccent} />
                  <Text style={styles.submitButtonText}>Memproses...</Text>
                </View>
              ) : (
                <Text style={styles.submitButtonText}>Masuk</Text>
              )}
            </AnimatedPressable>
          </View>

          {/* Grounded Enterprise Footer */}
          <Text style={styles.footerText}>v{appVersion} • AKR Land</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: PaperTheme.screenBg,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  contentWrap: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
  },

  // Brand Identity Header
  brandHeader: {
    alignItems: 'center',
    marginBottom: 24,
  },
  logoFrame: {
    width: 84,
    height: 84,
    borderRadius: 999,
    backgroundColor: PaperTheme.cardBg,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
    shadowColor: PaperTheme.brandDark,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  logoImage: {
    width: 72,
    height: 72,
  },
  appTitle: {
    fontSize: 26,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
    letterSpacing: -0.4,
    textAlign: 'center',
  },
  appSubtitle: {
    fontSize: 13,
    fontWeight: '500',
    color: PaperTheme.textSecondary,
    textAlign: 'center',
    marginTop: 4,
  },

  // Sign-In Card
  card: {
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 16,
    padding: 24,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    shadowColor: PaperTheme.brandDark,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
  },
  cardHeader: {
    marginBottom: 20,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
    letterSpacing: -0.2,
  },
  cardDescription: {
    fontSize: 13,
    lineHeight: 19,
    color: PaperTheme.textMuted,
    marginTop: 4,
  },

  // Inline Error Banner
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: PaperTheme.dangerLight,
    borderWidth: 1,
    borderColor: PaperTheme.dangerBorder,
    borderRadius: 10,
    paddingVertical: 11,
    paddingHorizontal: 12,
    marginBottom: 16,
    gap: 8,
  },
  errorBannerIcon: {
    marginTop: 1,
  },
  errorBannerText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: PaperTheme.danger,
  },

  // Form Fields
  fieldGroup: {
    marginBottom: 16,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: PaperTheme.textPrimary,
    marginBottom: 7,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    backgroundColor: PaperTheme.zebraBg,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: PaperTheme.paperBorder,
    paddingLeft: 12,
    paddingRight: 4,
  },
  inputContainerFocused: {
    backgroundColor: PaperTheme.cardBg,
    borderColor: PaperTheme.accentColor,
    borderWidth: 1.5,
  },
  inputContainerError: {
    backgroundColor: '#FFFDFD',
    borderColor: PaperTheme.danger,
  },
  inputContainerDisabled: {
    opacity: 0.65,
  },
  leadingIcon: {
    marginRight: 10,
  },
  textInput: {
    flex: 1,
    color: PaperTheme.textPrimary,
    fontSize: 15,
    paddingVertical: 12,
    paddingRight: 8,
  },
  trailingButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fieldErrorText: {
    fontSize: 12,
    fontWeight: '500',
    color: PaperTheme.danger,
    marginTop: 6,
    marginLeft: 2,
  },

  // Primary CTA
  submitButton: {
    height: 50,
    backgroundColor: PaperTheme.accentFill,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  submitButtonLoading: {
    opacity: 0.78,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  submitButtonText: {
    color: PaperTheme.onAccent,
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: 0.2,
  },

  // Footer
  footerText: {
    fontSize: 12,
    color: PaperTheme.textMuted,
    textAlign: 'center',
    marginTop: 20,
  },
});
