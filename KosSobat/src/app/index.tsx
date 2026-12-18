import { router, useLocalSearchParams } from "expo-router";
import { Building2, Eye, EyeOff, User } from "lucide-react-native";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { Text, TextInput, TouchableOpacity } from '../components/typography';
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { getSupabase } from "../services/supabase";
import {
  getConfiguredOwnerEmail,
  getVerificationBlockMessage,
  isAllowedOwnerEmail,
  isMissingVerificationColumnError,
  loginApi,
  resendSignupConfirmation,
} from "../services/supabaseAuth";

type Role = "penghuni" | "pemilik";

const APP_LOGO = require("../Prototype/logo.png");

export default function LoginScreen() {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const params = useLocalSearchParams<{ role?: string; registered?: string }>();
  const [role, setRole] = useState<Role>(
    params.role === "pemilik" ? "pemilik" : "penghuni",
  );

  // Form Penghuni
  const [penghuniIdentifier, setPenghuniIdentifier] = useState("");
  const [penghuniPassword, setPenghuniPassword] = useState("");
  const [showPenghuniPassword, setShowPenghuniPassword] = useState(false);

  // Form Pemilik
  const configuredOwnerEmail = getConfiguredOwnerEmail();
  const [pemilikIdentifier, setPemilikIdentifier] = useState(
    configuredOwnerEmail ?? "",
  );
  const [pemilikPassword, setPemilikPassword] = useState("");
  const [showPemilikPassword, setShowPemilikPassword] = useState(false);

  const [loginError, setLoginError] = useState<string | null>(null);
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);
  const [canResendConfirmation, setCanResendConfirmation] = useState(false);
  const [isResendingConfirmation, setIsResendingConfirmation] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSendingReset, setIsSendingReset] = useState(false);
  const [isCheckingSession, setIsCheckingSession] = useState(true);

  useEffect(() => {
    let active = true;
    const restoreSession = async () => {
      try {
        const supabase = getSupabase();
        const {
          data: { session },
          error,
        } = await supabase.auth.getSession();
        if (error) throw error;
        if (!session) return;

        const loadRoleAndStatus = async (table: "users" | "profiles") => {
          const result = await supabase
            .from(table)
            .select("role, verification_status")
            .eq("id", session.user.id)
            .maybeSingle();
          const missingCol =
            typeof isMissingVerificationColumnError === "function"
              ? isMissingVerificationColumnError(result.error)
              : result.error?.message?.toLowerCase().includes("verification_status");
          if (result.error && missingCol) {
            return supabase
              .from(table)
              .select("role")
              .eq("id", session.user.id)
              .maybeSingle();
          }
          return result;
        };

        const [
          { data: userProfile, error: userProfileError },
          { data: profile, error: profileError },
        ] = await Promise.all([
          loadRoleAndStatus("users"),
          loadRoleAndStatus("profiles"),
        ]);
        if (!active) return;

        const accountRole =
          userProfile?.role ??
          profile?.role ??
          session.user.user_metadata?.role;
        if (!accountRole && (userProfileError || profileError)) {
          throw userProfileError ?? profileError;
        }

        const verificationStatus =
          (userProfile as { verification_status?: string | null } | null)
            ?.verification_status ??
          (profile as { verification_status?: string | null } | null)
            ?.verification_status ??
          (typeof session.user.user_metadata?.verification_status === "string"
            ? session.user.user_metadata.verification_status
            : null);

        if (accountRole === "penghuni") {
          const blockMessage =
            typeof getVerificationBlockMessage === "function"
              ? getVerificationBlockMessage(verificationStatus)
              : verificationStatus === "pending"
                ? "Akun Anda sedang menunggu verifikasi dari pemilik kos. Hubungi pemilik agar akun disetujui sebelum masuk."
                : verificationStatus === "rejected"
                  ? "Pendaftaran akun Anda ditolak oleh pemilik kos."
                  : null;
          if (blockMessage) {
            await supabase.auth.signOut();
            if (active) setLoginError(blockMessage);
            return;
          }
          router.replace("/home");
        } else if (
          accountRole === "pemilik" &&
          isAllowedOwnerEmail(session.user.email)
        ) {
          router.replace("/owner-home");
        } else {
          await supabase.auth.signOut();
        }
      } catch (error) {
        console.error("Gagal memulihkan sesi login:", error);
      } finally {
        if (active) setIsCheckingSession(false);
      }
    };
    restoreSession();
    return () => {
      active = false;
    };
  }, []);

  const currentIdentifier =
    role === "penghuni" ? penghuniIdentifier : pemilikIdentifier;
  const currentPassword =
    role === "penghuni" ? penghuniPassword : pemilikPassword;
  const showPassword =
    role === "penghuni" ? showPenghuniPassword : showPemilikPassword;

  const handleIdentifierChange = (value: string) => {
    if (role === "penghuni") setPenghuniIdentifier(value);
    else setPemilikIdentifier(value);
  };

  const handlePasswordChange = (value: string) => {
    if (role === "penghuni") setPenghuniPassword(value);
    else setPemilikPassword(value);
  };

  const handleTogglePasswordVisibility = () => {
    if (role === "penghuni") setShowPenghuniPassword((prev) => !prev);
    else setShowPemilikPassword((prev) => !prev);
  };

  const handleRoleSwitch = (nextRole: Role) => {
    setRole(nextRole);
    setLoginError(null);
    setFeedbackNotice(null);
    setCanResendConfirmation(false);
  };

  const handleLogin = async () => {
    if (isSubmitting) return;
    setLoginError(null);
    setFeedbackNotice(null);
    setCanResendConfirmation(false);

    if (!currentIdentifier.trim() || !currentPassword) {
      setLoginError(
        role === "penghuni"
          ? "Masukkan nomor telepon atau alamat surel dan kata sandi terlebih dahulu."
          : "Masukkan nomor telepon atau alamat surel dan kata sandi terlebih dahulu.",
      );
      return;
    }

    setIsSubmitting(true);
    try {
      await loginApi({
        identifier: currentIdentifier,
        password: currentPassword,
        role,
      });
      if (role === "penghuni") {
        router.replace("/home");
      } else {
        router.replace("/owner-home");
      }
    } catch (e) {
      const authError = e as { message?: string; code?: string };
      const message =
        authError?.message ??
        "Silakan periksa alamat surel/nomor telepon dan kata sandi Anda.";
      const isEmailUnconfirmed =
        authError?.code === "email_not_confirmed" ||
        message.toLowerCase().includes("email not confirmed");
      setLoginError(
        isEmailUnconfirmed
          ? "Alamat surel belum dikonfirmasi. Buka surel konfirmasi dari Supabase sebelum masuk."
          : message,
      );
      setCanResendConfirmation(isEmailUnconfirmed);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendConfirmation = async () => {
    const email = currentIdentifier.trim();
    if (!email.includes("@")) {
      setLoginError("Masukkan alamat surel yang digunakan saat mendaftar.");
      return;
    }

    setIsResendingConfirmation(true);
    setFeedbackNotice(null);
    try {
      await resendSignupConfirmation(email);
      setFeedbackNotice(
        "Surel konfirmasi dikirim ulang. Periksa kotak masuk dan folder sampah.",
      );
    } catch (error) {
      setLoginError(
        error instanceof Error
          ? error.message
          : "Gagal mengirim ulang surel konfirmasi.",
      );
    } finally {
      setIsResendingConfirmation(false);
    }
  };

  const handleForgotPassword = async () => {
    if (isSendingReset) return;
    setLoginError(null);
    setFeedbackNotice(null);
    setCanResendConfirmation(false);

    const email = currentIdentifier.trim().toLowerCase();
    if (!email.includes("@")) {
      setLoginError(
        "Masukkan alamat surel terdaftar terlebih dahulu untuk mengirim tautan pengaturan ulang kata sandi.",
      );
      return;
    }

    setIsSendingReset(true);
    try {
      const { error } = await getSupabase().auth.resetPasswordForEmail(email);
      if (error) throw error;
      setFeedbackNotice(
        `Tautan pengaturan ulang kata sandi telah dikirim ke ${email}. Periksa kotak masuk atau folder sampah Anda.`,
      );
    } catch (error) {
      setLoginError(
        error instanceof Error
          ? error.message
          : "Gagal mengirim surel pengaturan ulang kata sandi.",
      );
    } finally {
      setIsSendingReset(false);
    }
  };

  if (isCheckingSession) {
    return (
      <SafeAreaView style={styles.loadingContainer}>
        <StatusBar barStyle="dark-content" backgroundColor="#F6F6F6" />
        <ActivityIndicator size="large" color="#0A0A0A" />
      </SafeAreaView>
    );
  }

  return (
    <View style={styles.root}>
      <StatusBar
        barStyle="light-content"
        backgroundColor="#1D4ED8"
        translucent={Platform.OS === "android"}
      />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.flexOne}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          bounces={false}
          overScrollMode="never"
        >
          {/* Blue Header with Greeting & Side Logo */}
          <View
            style={[
              styles.headerBanner,
              { height: Math.max(windowHeight * 0.43, 280) },
              { paddingTop: Math.max(insets.top, 16) + 20 },
            ]}
          >
            <View style={styles.headerRow}>
              <View style={styles.headerTextCol}>
                <Text style={styles.greetingTitle}>Halo,</Text>
                <Text style={styles.greetingTitle}>Masuk!</Text>
                <Text style={styles.headerSubtitle}>
                  Cari dan kelola hunian kos impianmu dengan mudah
                </Text>
              </View>

              <View style={styles.headerLogoContainer}>
                <View style={styles.logoCircle}>
                  <Image
                    testID="brand-logo"
                    accessibilityLabel="Logo KosSobat"
                    source={APP_LOGO}
                    style={styles.headerBrandLogo}
                    resizeMode="cover"
                  />
                </View>
              </View>
            </View>
          </View>

          {/* Form Body */}
          <View
            style={[
              styles.formBody,
              { paddingBottom: Math.max(insets.bottom, 24) + 12 },
            ]}
          >
            {params.registered === "1" && (
              <View style={styles.registeredBanner}>
                <Text style={styles.registeredBannerText}>
                  Pendaftaran berhasil dikirim. Akun Anda menunggu verifikasi
                  pemilik kos (dan verifikasi surel bila diminta) sebelum dapat
                  masuk.
                </Text>
              </View>
            )}

            {/* Role Switcher (Penghuni / Pemilik Kos) */}
            <View style={styles.roleSwitcherContainer}>
              <TouchableOpacity
                testID="role-tab-penghuni"
                style={[
                  styles.roleTab,
                  role === "penghuni" && styles.roleTabActive,
                ]}
                onPress={() => handleRoleSwitch("penghuni")}
                activeOpacity={0.85}
              >
                <User
                  size={16}
                  color={role === "penghuni" ? "#FFFFFF" : "#475569"}
                />
                <Text
                  style={[
                    styles.roleTabText,
                    role === "penghuni" && styles.roleTabTextActive,
                  ]}
                >
                  Penghuni
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                testID="role-tab-pemilik"
                style={[
                  styles.roleTab,
                  role === "pemilik" && styles.roleTabActive,
                ]}
                onPress={() => handleRoleSwitch("pemilik")}
                activeOpacity={0.85}
              >
                <Building2
                  size={16}
                  color={role === "pemilik" ? "#FFFFFF" : "#475569"}
                />
                <Text
                  style={[
                    styles.roleTabText,
                    role === "pemilik" && styles.roleTabTextActive,
                  ]}
                >
                  Pemilik Kos
                </Text>
              </TouchableOpacity>
            </View>

            {/* Email / Phone Input */}
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>
                {role === "penghuni"
                  ? "Nomor Telepon atau Alamat Surel"
                  : "Nomor Telepon atau Alamat Surel"}
              </Text>
              <View style={styles.inputCard}>
                <TextInput
                  style={styles.textInput}
                  underlineColorAndroid="transparent"
                  placeholder={
                    role === "penghuni"
                      ? "nomor telepon atau alamat surel"
                      : "nomor telepon atau alamat surel"
                  }
                  placeholderTextColor="#B0B5BD"
                  value={currentIdentifier}
                  onChangeText={handleIdentifierChange}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>
            </View>

            {/* Password Input */}
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Kata Sandi</Text>
              <View style={styles.inputCard}>
                <TextInput
                  style={styles.textInput}
                  underlineColorAndroid="transparent"
                  placeholder="••••••••"
                  placeholderTextColor="#B0B5BD"
                  value={currentPassword}
                  onChangeText={handlePasswordChange}
                  secureTextEntry={!showPassword}
                />
                <TouchableOpacity
                  accessibilityLabel={
                    showPassword
                      ? "Sembunyikan kata sandi"
                      : "Tampilkan kata sandi"
                  }
                  onPress={handleTogglePasswordVisibility}
                  style={styles.eyeIconBtn}
                  activeOpacity={0.7}
                >
                  {showPassword ? (
                    <Eye size={19} color="#8E95A2" />
                  ) : (
                    <EyeOff size={19} color="#8E95A2" />
                  )}
                </TouchableOpacity>
              </View>
            </View>

            {/* Forgot Password */}
            <TouchableOpacity
              style={styles.forgotPasswordBtn}
              onPress={handleForgotPassword}
              disabled={isSendingReset}
              activeOpacity={0.7}
            >
              <Text style={styles.forgotPasswordText}>
                {isSendingReset ? "Mengirim tautan..." : "Lupa kata sandi?"}
              </Text>
            </TouchableOpacity>

            {/* Auth Feedback */}
            {(loginError || feedbackNotice) && (
              <View
                style={[
                  styles.authFeedback,
                  feedbackNotice && !loginError && styles.authFeedbackSuccess,
                ]}
              >
                {loginError && (
                  <Text style={styles.authErrorText}>{loginError}</Text>
                )}
                {canResendConfirmation && (
                  <TouchableOpacity
                    onPress={handleResendConfirmation}
                    disabled={isResendingConfirmation}
                  >
                    <Text style={styles.resendLinkText}>
                      {isResendingConfirmation
                        ? "Mengirim surel..."
                        : "Kirim ulang surel konfirmasi"}
                    </Text>
                  </TouchableOpacity>
                )}
                {feedbackNotice && (
                  <Text style={styles.authSuccessText}>{feedbackNotice}</Text>
                )}
              </View>
            )}

            {/* Primary Blue Pill Login Button */}
            <TouchableOpacity
              testID="login-submit-button"
              style={[
                styles.loginBtn,
                isSubmitting && styles.loginBtnDisabled,
              ]}
              onPress={handleLogin}
              disabled={isSubmitting}
              activeOpacity={0.85}
            >
              {isSubmitting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.loginBtnText}>Masuk</Text>
              )}
            </TouchableOpacity>

            {/* Footer */}
            <View style={styles.footerContainer}>
              {role === "penghuni" ? (
                <View style={styles.footerRow}>
                  <Text style={styles.footerMutedText}>Belum punya akun? </Text>
                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={() =>
                      router.push({
                        pathname: "/register",
                        params: { role: "penghuni" },
                      })
                    }
                  >
                    <Text style={styles.footerActionText}>Daftar</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <Text style={styles.ownerFooterNote}>
                  Akses khusus akun pemilik kos terdaftar
                </Text>
              )}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#F6F6F6",
  },
  flexOne: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: "#F6F6F6",
    alignItems: "center",
    justifyContent: "center",
  },
  scrollContent: {
    flexGrow: 1,
    backgroundColor: "#1D4ED8",
  },

  headerBanner: {
    width: "100%",
    backgroundColor: "#1D4ED8",
    paddingHorizontal: 26,
    overflow: "hidden",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
  },
  headerTextCol: {
    flex: 1,
  },
  greetingTitle: {
    fontSize: 26,
    fontWeight: "800",
    color: "#FFFFFF",
    lineHeight: 34,
    letterSpacing: 0.2,
  },
  headerSubtitle: {
    color: "#FFFFFF",
    fontSize: 15,
    lineHeight: 21,
    marginTop: 18,
    maxWidth: 240,
  },
  headerLogoContainer: {
    width: "30%",
    maxWidth: 160,
    height: 136,
    alignItems: "center",
    justifyContent: "center",
  },
  logoCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  headerBrandLogo: {
    width: 64,
    height: 64,
  },

  formBody: {
    flex: 1,
    backgroundColor: "#F6F6F6",
    borderTopLeftRadius: 38,
    borderTopRightRadius: 38,
    marginTop: -18,
    paddingHorizontal: 26,
    paddingTop: 34,
  },
  registeredBanner: {
    backgroundColor: "#EFF6FF",
    borderWidth: 1,
    borderColor: "#BFDBFE",
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  registeredBannerText: {
    color: "#1D4ED8",
    fontSize: 13,
    lineHeight: 18,
  },

  loginHeading: {
    fontSize: 30,
    fontWeight: "500",
    color: "#18181B",
    marginBottom: 18,
  },

  roleSwitcherContainer: {
    flexDirection: "row",
    backgroundColor: "#EEF2F6",
    borderRadius: 16,
    padding: 4,
    marginBottom: 20,
  },
  roleTab: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 11,
    borderRadius: 12,
    gap: 6,
  },
  roleTabActive: {
    backgroundColor: "#2563EB",
    elevation: 3,
    shadowColor: "#2563EB",
    shadowOpacity: 0.28,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 5,
  },
  roleTabText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#475569",
  },
  roleTabTextActive: {
    color: "#FFFFFF",
    fontWeight: "700",
  },

  inputGroup: {
    marginBottom: 16,
  },
  inputLabel: {
    fontSize: 13.5,
    fontWeight: "600",
    color: "#1F2937",
    marginBottom: 8,
  },
  inputCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    paddingHorizontal: 16,
    height: 54,
    borderWidth: 1,
    borderColor: "#EFEFEF",
    elevation: 1,
    shadowColor: "#000000",
    shadowOpacity: 0.03,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 6,
  },
  textInput: {
    flex: 1,
    fontSize: 15,
    color: "#111827",
    paddingVertical: 0,
  },
  eyeIconBtn: {
    padding: 6,
    marginRight: -4,
  },

  forgotPasswordBtn: {
    alignSelf: "flex-end",
    marginTop: -2,
    marginBottom: 34,
    paddingVertical: 4,
  },
  forgotPasswordText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#1D4ED8",
  },

  authFeedback: {
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    marginBottom: 16,
  },
  authFeedbackSuccess: {
    backgroundColor: "#F0FDF4",
    borderColor: "#BBF7D0",
  },
  authErrorText: {
    color: "#B91C1C",
    fontSize: 13,
    lineHeight: 19,
  },
  authSuccessText: {
    color: "#166534",
    fontSize: 13,
    lineHeight: 19,
  },
  resendLinkText: {
    color: "#1D4ED8",
    fontSize: 13,
    fontWeight: "700",
  },

  loginBtn: {
    backgroundColor: "#2563EB",
    borderRadius: 999,
    height: 54,
    alignItems: "center",
    justifyContent: "center",
    elevation: 3,
    shadowColor: "#2563EB",
    shadowOpacity: 0.28,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 8,
  },
  loginBtnDisabled: {
    opacity: 0.75,
  },
  loginBtnText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#FFFFFF",
    letterSpacing: 0.2,
  },

  footerContainer: {
    flex: 1,
    justifyContent: "flex-end",
    alignItems: "center",
    paddingTop: 32,
    paddingBottom: 8,
  },
  footerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  footerMutedText: {
    fontSize: 13.5,
    color: "#8E95A2",
  },
  footerActionText: {
    fontSize: 13.5,
    fontWeight: "700",
    color: "#2563EB",
  },
  ownerFooterNote: {
    fontSize: 12.5,
    color: "#8E95A2",
    textAlign: "center",
  },
});
