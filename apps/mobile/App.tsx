import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from "react-native";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./src/lib/supabase";

type Tab = "Overview" | "Scanner" | "Portfolio";
type AuthMode = "signin" | "signup";

const demoTokens = [
  { symbol: "BONK", name: "Bonk", price: "$0.000021", change: "+4.8%", risk: "DEMO ONLY" },
  { symbol: "WIF", name: "dogwifhat", price: "$1.42", change: "-1.2%", risk: "DEMO ONLY" },
  { symbol: "JUP", name: "Jupiter", price: "$0.78", change: "+2.1%", risk: "DEMO ONLY" }
];

function Metric({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.muted}>{label}</Text>
      <Text style={styles.metricValue}>{value}</Text>
      <Text style={styles.small}>{detail}</Text>
    </View>
  );
}

function AuthScreen({ configured }: { configured: boolean }) {
  const [mode, setMode] = useState<AuthMode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit() {
    if (!supabase) return;
    setMessage("");
    setBusy(true);
    try {
      const result = mode === "signin"
        ? await supabase.auth.signInWithPassword({ email: email.trim(), password })
        : await supabase.auth.signUp({ email: email.trim(), password });
      if (result.error) throw result.error;
      if (mode === "signup" && !result.data.session) {
        setMessage("Account created. Check your email to confirm your address, then sign in.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Authentication failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.authWrap}>
      <Text style={styles.eyebrow}>SECURE ACCOUNT ACCESS</Text>
      <Text style={styles.heading}>{mode === "signin" ? "Welcome back" : "Create your account"}</Text>
      <Text style={styles.description}>
        {configured
          ? "Sign in to access your NEXUS AI workspace."
          : "Supabase credentials are not configured. Add the mobile app environment variables to enable sign-in."}
      </Text>
      {!configured ? (
        <View style={styles.notice}>
          <Text style={styles.noticeTitle}>Configuration required</Text>
          <Text style={styles.noticeBody}>Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY in apps/mobile/.env, then restart Expo.</Text>
        </View>
      ) : (
        <>
          <TextInput
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            placeholder="Email address"
            placeholderTextColor="#718097"
            value={email}
            onChangeText={setEmail}
            style={styles.input}
          />
          <TextInput
            autoCapitalize="none"
            autoComplete={mode === "signin" ? "password" : "new-password"}
            placeholder="Password (minimum 8 characters)"
            placeholderTextColor="#718097"
            secureTextEntry
            value={password}
            onChangeText={setPassword}
            style={styles.input}
          />
          {!!message && <Text style={styles.authMessage}>{message}</Text>}
          <TouchableOpacity
            disabled={busy || !email.trim() || password.length < 8}
            onPress={submit}
            style={[styles.primaryButton, (busy || !email.trim() || password.length < 8) && styles.buttonDisabled]}
          >
            {busy ? <ActivityIndicator color="#08111C" /> : <Text style={styles.primaryButtonText}>{mode === "signin" ? "Sign in" : "Create account"}</Text>}
          </TouchableOpacity>
          <TouchableOpacity onPress={() => { setMode(mode === "signin" ? "signup" : "signin"); setMessage(""); }}>
            <Text style={styles.switchAuth}>{mode === "signin" ? "New to NEXUS AI? Create an account" : "Already registered? Sign in"}</Text>
          </TouchableOpacity>
        </>
      )}
      <Text style={styles.authFootnote}>No wallet connection. Never enter a seed phrase or private key.</Text>
    </View>
  );
}

export default function App() {
  const [tab, setTab] = useState<Tab>("Overview");
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return;
    }
    let mounted = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (mounted) {
        if (error) console.warn("Could not restore Supabase session:", error.message);
        setSession(data.session);
        setAuthLoading(false);
      }
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });
    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  async function signOut() {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) console.warn("Sign out failed:", error.message);
  }

  if (authLoading) {
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar barStyle="light-content" backgroundColor="#080D18" />
        <View style={styles.loading}><ActivityIndicator size="large" color="#65E0BC" /><Text style={styles.muted}>Restoring secure session…</Text></View>
      </SafeAreaView>
    );
  }

  if (!session) {
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar barStyle="light-content" backgroundColor="#080D18" />
        <View style={styles.header}>
          <View>
            <Text style={styles.brand}>NEXUS <Text style={styles.brandAccent}>AI</Text></Text>
            <Text style={styles.muted}>SOLANA MARKET INTELLIGENCE</Text>
          </View>
          <View style={styles.demoPill}><Text style={styles.demoText}>PAPER MODE</Text></View>
        </View>
        <ScrollView contentContainerStyle={styles.authContent}>
          <AuthScreen configured={!!supabase} />
        </ScrollView>
        <Text style={styles.footer}>NEXUS AI · BUILD 0.2.0 · AUTH ENABLED</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor="#080D18" />
      <View style={styles.header}>
        <View>
          <Text style={styles.brand}>NEXUS <Text style={styles.brandAccent}>AI</Text></Text>
          <Text style={styles.muted}>SOLANA MARKET INTELLIGENCE</Text>
          <Text style={styles.accountEmail}>{session.user.email ?? "Signed-in user"}</Text>
        </View>
        <View style={styles.headerRight}>
          <View style={styles.demoPill}><Text style={styles.demoText}>PAPER MODE</Text></View>
          <TouchableOpacity onPress={signOut} style={styles.signOutButton}><Text style={styles.signOutText}>Sign out</Text></TouchableOpacity>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {tab === "Overview" && (
          <>
            <Text style={styles.eyebrow}>YOUR WORKSPACE</Text>
            <Text style={styles.heading}>Market overview</Text>
            <Text style={styles.description}>A disciplined view of market activity. No live trades are enabled.</Text>
            <View style={styles.metricsGrid}>
              <Metric label="Virtual balance" value="$100.00" detail="Demo starting balance" />
              <Metric label="Open positions" value="0" detail="Paper positions only" />
              <Metric label="Daily P&L" value="$0.00" detail="After simulated costs" />
              <Metric label="Risk status" value="SAFE" detail="No active exposure" />
            </View>
            <View style={styles.notice}>
              <Text style={styles.noticeTitle}>MVP safety status</Text>
              <Text style={styles.noticeBody}>Paper trading only. Market values shown below are illustrative placeholders, not live prices or trade recommendations.</Text>
            </View>
            <Text style={styles.sectionTitle}>Watchlist preview</Text>
            {demoTokens.map(token => (
              <View key={token.symbol} style={styles.tokenRow}>
                <View style={styles.tokenIcon}><Text style={styles.tokenInitial}>{token.symbol[0]}</Text></View>
                <View style={styles.tokenInfo}>
                  <Text style={styles.tokenSymbol}>{token.symbol}</Text>
                  <Text style={styles.muted}>{token.name} · {token.risk}</Text>
                </View>
                <View style={styles.tokenRight}>
                  <Text style={styles.tokenPrice}>{token.price}</Text>
                  <Text style={styles.small}>{token.change}</Text>
                </View>
              </View>
            ))}
          </>
        )}

        {tab === "Scanner" && (
          <>
            <Text style={styles.eyebrow}>DISCOVERY</Text>
            <Text style={styles.heading}>Token scanner</Text>
            <Text style={styles.description}>The market-data endpoint is deployed, but scanner integration is the next build step. These rows remain sample UI data.</Text>
            {demoTokens.map(token => (
              <View key={token.symbol} style={styles.scanCard}>
                <View style={styles.rowBetween}>
                  <Text style={styles.tokenSymbol}>{token.symbol}</Text>
                  <Text style={styles.demoText}>SAMPLE</Text>
                </View>
                <Text style={styles.muted}>{token.name}</Text>
                <Text style={styles.small}>Risk assessment: NOT RUN</Text>
                <Text style={styles.muted}>No signal until verified data and risk checks are available.</Text>
              </View>
            ))}
          </>
        )}

        {tab === "Portfolio" && (
          <>
            <Text style={styles.eyebrow}>SIMULATION</Text>
            <Text style={styles.heading}>Paper portfolio</Text>
            <Text style={styles.description}>No orders have been placed. Real execution is deliberately disabled.</Text>
            <View style={styles.portfolioCard}>
              <Text style={styles.muted}>Virtual equity</Text>
              <Text style={styles.balance}>$100.00</Text>
              <View style={styles.divider} />
              <View style={styles.rowBetween}><Text style={styles.muted}>Realized P&L</Text><Text style={styles.tokenPrice}>$0.00</Text></View>
              <View style={styles.rowBetween}><Text style={styles.muted}>Unrealized P&L</Text><Text style={styles.tokenPrice}>$0.00</Text></View>
              <View style={styles.rowBetween}><Text style={styles.muted}>Maximum daily loss</Text><Text style={styles.tokenPrice}>2% (planned)</Text></View>
            </View>
            <View style={styles.notice}>
              <Text style={styles.noticeTitle}>No live wallet connected</Text>
              <Text style={styles.noticeBody}>NEXUS AI will not request or store seed phrases or private keys.</Text>
            </View>
          </>
        )}
      </ScrollView>

      <View style={styles.tabBar}>
        {(["Overview", "Scanner", "Portfolio"] as Tab[]).map(item => (
          <TouchableOpacity key={item} style={styles.tabButton} onPress={() => setTab(item)}>
            <Text style={[styles.tabText, tab === item && styles.tabTextActive]}>{item}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <Text style={styles.footer}>NEXUS AI · BUILD 0.2.0 · SAMPLE MARKET DATA</Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#080D18" },
  header: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 18, borderBottomWidth: 1, borderBottomColor: "#1B2638", flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  headerRight: { alignItems: "flex-end", gap: 8 },
  brand: { color: "#F4F7FC", fontSize: 23, fontWeight: "800", letterSpacing: 1.5 },
  brandAccent: { color: "#54D6B2" },
  muted: { color: "#8492A8", fontSize: 12 },
  accountEmail: { color: "#AAB8C9", fontSize: 10, marginTop: 4, maxWidth: 190 },
  small: { color: "#54D6B2", fontSize: 11, marginTop: 5 },
  demoPill: { backgroundColor: "#19382F", borderRadius: 20, paddingHorizontal: 11, paddingVertical: 7 },
  demoText: { color: "#65E0BC", fontSize: 10, fontWeight: "800", letterSpacing: 0.7 },
  content: { padding: 20, paddingBottom: 28 },
  eyebrow: { color: "#54D6B2", fontSize: 10, fontWeight: "800", letterSpacing: 1.5, marginBottom: 8 },
  heading: { color: "#F4F7FC", fontSize: 27, fontWeight: "800" },
  description: { color: "#8492A8", fontSize: 13, lineHeight: 20, marginTop: 7, marginBottom: 20 },
  metricsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  metric: { width: "48%", flexGrow: 1, backgroundColor: "#111A2A", borderColor: "#1D2A3D", borderWidth: 1, borderRadius: 14, padding: 14, minHeight: 105 },
  metricValue: { color: "#F4F7FC", fontSize: 22, fontWeight: "800", marginTop: 9 },
  notice: { backgroundColor: "#142A2A", borderColor: "#28534A", borderWidth: 1, borderRadius: 13, padding: 14, marginTop: 18, marginBottom: 22 },
  noticeTitle: { color: "#7CE6C5", fontWeight: "800", fontSize: 13, marginBottom: 6 },
  noticeBody: { color: "#B8C8D2", fontSize: 12, lineHeight: 18 },
  sectionTitle: { color: "#F4F7FC", fontSize: 16, fontWeight: "700", marginBottom: 12 },
  tokenRow: { flexDirection: "row", alignItems: "center", paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: "#1B2638" },
  tokenIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: "#1A2B3C", alignItems: "center", justifyContent: "center", marginRight: 11 },
  tokenInitial: { color: "#70E0C0", fontWeight: "800", fontSize: 16 },
  tokenInfo: { flex: 1 },
  tokenSymbol: { color: "#F4F7FC", fontWeight: "800", fontSize: 14 },
  tokenRight: { alignItems: "flex-end" },
  tokenPrice: { color: "#F4F7FC", fontSize: 13, fontWeight: "700" },
  scanCard: { backgroundColor: "#111A2A", borderColor: "#1D2A3D", borderWidth: 1, borderRadius: 13, padding: 15, marginBottom: 11, gap: 7 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  portfolioCard: { backgroundColor: "#111A2A", borderColor: "#1D2A3D", borderWidth: 1, borderRadius: 14, padding: 17, gap: 15 },
  balance: { color: "#F4F7FC", fontSize: 32, fontWeight: "800" },
  divider: { height: 1, backgroundColor: "#26354A" },
  tabBar: { flexDirection: "row", borderTopWidth: 1, borderTopColor: "#1B2638", paddingTop: 10, paddingBottom: 8, paddingHorizontal: 8 },
  tabButton: { flex: 1, alignItems: "center", paddingVertical: 10 },
  tabText: { color: "#718097", fontSize: 12, fontWeight: "700" },
  tabTextActive: { color: "#65E0BC" },
  footer: { textAlign: "center", color: "#526176", fontSize: 9, letterSpacing: 1, paddingBottom: 8 },
  authContent: { flexGrow: 1, justifyContent: "center", padding: 22 },
  authWrap: { width: "100%", maxWidth: 480, alignSelf: "center" },
  authFootnote: { color: "#718097", fontSize: 11, lineHeight: 17, textAlign: "center", marginTop: 28 },
  input: { backgroundColor: "#111A2A", color: "#F4F7FC", borderColor: "#26354A", borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 14, marginBottom: 12, fontSize: 14 },
  authMessage: { color: "#F0C674", fontSize: 12, lineHeight: 18, marginBottom: 12 },
  primaryButton: { backgroundColor: "#65E0BC", padding: 15, borderRadius: 12, alignItems: "center", marginTop: 4 },
  primaryButtonText: { color: "#08111C", fontWeight: "800", fontSize: 14 },
  buttonDisabled: { opacity: 0.45 },
  switchAuth: { color: "#65E0BC", fontSize: 12, textAlign: "center", marginTop: 18, fontWeight: "700" },
  signOutButton: { borderColor: "#314157", borderWidth: 1, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 6 },
  signOutText: { color: "#AAB8C9", fontSize: 10, fontWeight: "700" },
  loading: { flex: 1, justifyContent: "center", alignItems: "center", gap: 14 }
});
