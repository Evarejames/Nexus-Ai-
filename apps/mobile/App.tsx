import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  AppState,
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
import { buildRiskEvidenceReport } from "../../src/core/risk-report";

type Tab = "Overview" | "Scanner" | "Portfolio";
type AuthMode = "signin" | "signup";
type PaperPortfolioData = {
  account: null | {
    starting_balance_usd: string;
    cash_balance_usd: string;
    realized_pnl_usd: string;
    daily_realized_pnl_usd: string;
    daily_reset_at: string;
  };
  open_positions: Array<{
    id: string;
    mint_address: string;
    quantity: string;
    average_entry_price_usd: string | null;
    realized_pnl_usd: string;
    opened_at: string;
  }>;
  as_of: string;
};

type AuthorityEvidence = { status: "known" | "unknown"; value?: boolean; reason?: string; observedAt: string };
type MintAuthorityResult = { mintAddress: string; evidence: { mintAuthorityRenounced: AuthorityEvidence; freezeAuthorityRenounced: AuthorityEvidence }; source: string; commitment: string; slot: number | null; observedAt: string; disclaimer: string };

type HolderSampleResult = {
  mintAddress: string;
  status: "known" | "unknown";
  reason?: string;
  sampledTokenAccounts: number;
  resolvedTokenAccounts: number;
  ownerResolutionStatus?: "complete" | "partial" | "none";
  sampledSupplyPct: number | null;
  top10SampledOwnerSupplyPct: number | null;
  top10HolderPct: null;
  ownerBalances: Array<{ owner: string; rawAmount: string; sampledSupplyPct: number }>;
  observedAt: string;
  limitations?: string[];
};

type TrendingToken = {
  mintAddress: string;
  name: string;
  symbol: string;
  priceUsd: number | null;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  marketCapUsd: number | null;
  priceChange24hPct: number | null;
  buys24h: number | null;
  sells24h: number | null;
  pairAddress: string;
  dexId: string | null;
  pairCreatedAt: number | null;
  url: string | null;
  imageUrl: string | null;
  discoverySignals: string[];
};

type PositionMark = { priceUsd: number; observedAt: string };

type MarketSnapshot = {
  mintAddress: string;
  pairAddress: string;
  dexId: string | null;
  priceUsd: number;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  marketCapUsd: number | null;
  priceChange24hPct: number | null;
  tokenAgeMinutes: number | null;
  provider: string;
  observedAt: string;
  missingFields: string[];
};

function formatUsd(value: number): string {
  return value < 0.0001 ? `${value.toFixed(10)}` : value.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 6 });
}

function formatOptionalUsd(value: number | null): string {
  return value === null ? "Unavailable" : value.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
}

function Metric({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.muted}>{label}</Text>
      <Text style={[styles.metricValue, value === "BLOCKED" && styles.metricBlocked]}>{value}</Text>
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
    setMessage("");    setBusy(true);    try {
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
  const [mintAddress, setMintAddress] = useState("");
  const [snapshot, setSnapshot] = useState<MarketSnapshot | null>(null);
  const [trendingTokens, setTrendingTokens] = useState<TrendingToken[]>([]);
  const [trendingBusy, setTrendingBusy] = useState(false);
  const [trendingError, setTrendingError] = useState("");
  const [trendingUpdatedAt, setTrendingUpdatedAt] = useState<string | null>(null);
  const [scannerBusy, setScannerBusy] = useState(false);
  const [scannerError, setScannerError] = useState("");
  const [authority, setAuthority] = useState<MintAuthorityResult | null>(null);
  const [authorityBusy, setAuthorityBusy] = useState(false);
  const [authorityError, setAuthorityError] = useState("");
  const [holderSample, setHolderSample] = useState<HolderSampleResult | null>(null);
  const [holderBusy, setHolderBusy] = useState(false);
  const [holderError, setHolderError] = useState("");
  const [riskReport, setRiskReport] = useState<ReturnType<typeof buildRiskEvidenceReport> | null>(null);
  const [savedAssessment, setSavedAssessment] = useState<{ status: string; score: number; reasons: string[]; warnings: string[]; assessed_at: string } | null>(null);
  const [assessmentBusy, setAssessmentBusy] = useState(false);
  const [assessmentError, setAssessmentError] = useState("");
  const [paperPortfolio, setPaperPortfolio] = useState<PaperPortfolioData | null>(null);
  const [positionMarks, setPositionMarks] = useState<Record<string, PositionMark>>({});
  const [portfolioBusy, setPortfolioBusy] = useState(false);
  const [portfolioError, setPortfolioError] = useState("");
  const [exitMonitorStatus, setExitMonitorStatus] = useState("Exit monitoring runs every 30 seconds while this app is open. Background monitoring is not enabled.");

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

  useEffect(() => {    if (!session || !supabase) {      setPaperPortfolio(null);
      setPortfolioError("");
      return;
    }
    let active = true;
    setPortfolioBusy(true);
    setPortfolioError("");
    void (async () => {
      try {
        const { data, error } = await supabase.rpc("get_paper_portfolio");
        if (error) throw error;
        if (active) setPaperPortfolio(data as PaperPortfolioData);
      } catch (error) {
        if (active) {
          setPaperPortfolio(null);
          setPortfolioError(error instanceof Error ? error.message : "Could not load your paper portfolio.");
        }
      } finally {
        if (active) setPortfolioBusy(false);
      }
    })();
    return () => { active = false; };
  }, [session?.user.id]);

  async function loadTrendingTokens() {
    if (!supabase || !session) return;
    setTrendingBusy(true);
    setTrendingError("");
    try {
      const { data, error } = await supabase.functions.invoke("trending-tokens", { body: {} });
      if (error) throw error;
      if (!Array.isArray(data?.data)) throw new Error("The discovery service returned an unexpected response.");
      setTrendingTokens(data.data as TrendingToken[]);
      setTrendingUpdatedAt(typeof data.observedAt === "string" ? data.observedAt : new Date().toISOString());
    } catch (error) {
      setTrendingError(error instanceof Error ? error.message : "Could not load live token discovery.");
    } finally {
      setTrendingBusy(false);
    }
  }

  useEffect(() => {
    if (!session || !supabase) return;
    void loadTrendingTokens();
    const timer = setInterval(() => {
      if (AppState.currentState === "active") void loadTrendingTokens();
    }, 30000);
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") void loadTrendingTokens();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [session?.user.id]);

  const positionMintKey = paperPortfolio?.open_positions.map(position => position.mint_address).join(",") ?? "";

  useEffect(() => {
    if (!session || !supabase || !positionMintKey) return;
    let active = true;
    let busy = false;
    const refreshMarks = async () => {
      if (busy || AppState.currentState !== "active") return;
      busy = true;
      try {
        const mints = [...new Set(positionMintKey.split(",").filter(Boolean))];
        const results = await Promise.all(mints.map(async mint => {
          const { data, error } = await supabase!.functions.invoke("market-snapshot", { body: { mintAddress: mint } });
          if (error) throw error;
          if (!data?.data || data.data.mintAddress !== mint || typeof data.data.priceUsd !== "number") return null;
          return [mint, { priceUsd: data.data.priceUsd, observedAt: data.data.observedAt }] as const;
        }));
        if (active) setPositionMarks(previous => {
          const next = { ...previous };
          for (const result of results) if (result) next[result[0]] = result[1];
          return next;
        });
        try {
          const { data: exitData, error: exitError } = await supabase!.rpc("process_paper_exits");
          if (exitError) throw exitError;
          const exitSummary = (exitData ?? {}) as {
            scanned?: number;
            triggered?: number;
            closed?: number;
            stale_quote_skipped?: number;
            triggered_but_blocked?: number;
          };
          const closedCount = Number(exitSummary.closed ?? 0);
          if (active) {
            setExitMonitorStatus(
              `Checked ${exitSummary.scanned ?? 0}; triggered ${exitSummary.triggered ?? 0}; closed ${closedCount}; stale quotes skipped ${exitSummary.stale_quote_skipped ?? 0}; blocked ${exitSummary.triggered_but_blocked ?? 0}.`
            );
          }
          if (active && closedCount > 0) {
            const { data: refreshedPortfolio, error: refreshError } = await supabase!.rpc("get_paper_portfolio");
            if (!refreshError && active) setPaperPortfolio(refreshedPortfolio as PaperPortfolioData);
          }
        } catch (exitError) {
          if (active) setExitMonitorStatus(
            exitError instanceof Error ? `Exit monitor unavailable: ${exitError.message}` : "Exit monitor unavailable."
          );
        }
      } catch (error) {
        console.warn("Could not refresh paper-position marks:", error instanceof Error ? error.message : error);
      } finally {
        busy = false;
      }
    };
    void refreshMarks();
    const timer = setInterval(() => void refreshMarks(), 30000);
    const subscription = AppState.addEventListener("change", state => { if (state === "active") void refreshMarks(); });
    return () => { active = false; clearInterval(timer); subscription.remove(); };
  }, [session?.user.id, positionMintKey]);

  async function scanToken() {
    if (!supabase) return;
    const mint = mintAddress.trim();
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) {
      setScannerError("Enter a valid Solana mint address (base58, 32–44 characters).");
      setSnapshot(null);
      return;
    }
    setScannerBusy(true);
    setScannerError("");    try {
      const { data, error } = await supabase.functions.invoke("market-snapshot", {
        body: { mintAddress: mint }
      });
      if (error) throw error;
      if (!data?.data || data.data.mintAddress !== mint) {
        throw new Error("The market-data service returned an unexpected response.");
      }
      setSnapshot(data.data as MarketSnapshot);
    } catch (error) {
      setScannerError(error instanceof Error ? error.message : "Market-data request failed. Try again.");
    } finally {
      setScannerBusy(false);
    }
  }

  useEffect(() => {
    if (tab !== "Scanner" || !session || !supabase || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mintAddress.trim())) return;
    let active = true;    let busy = false;
    const refresh = async () => {
      if (!active || busy || AppState.currentState !== "active") return;
      busy = true;
      try { await scanToken(); } finally { busy = false; }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 30000);
    const subscription = AppState.addEventListener("change", state => { if (state === "active") void refresh(); });
    return () => { active = false; clearInterval(timer); subscription.remove(); };
  }, [tab, mintAddress, session?.user.id]);

  async function checkAuthorities() {
    if (!supabase) return;
    const mint = mintAddress.trim();
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) {
      setAuthorityError("Enter a valid Solana mint address first.");
      setAuthority(null);
      return;
    }
    setAuthorityBusy(true);
    setAuthorityError("");
    setAuthority(null);
    try {
      const { data, error } = await supabase.functions.invoke("solana-mint-authority", { body: { mintAddress: mint } });
      if (error) throw error;
      if (!data?.evidence || data.mintAddress !== mint) throw new Error("The authority service returned an unexpected response.");
      setAuthority(data as MintAuthorityResult);
    } catch (error) {
      setAuthorityError(error instanceof Error ? error.message : "Authority check failed. Try again.");
    } finally {
      setAuthorityBusy(false);
    }
  }

  async function sampleHolders() {
    if (!supabase) return;
    const mint = mintAddress.trim();
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) {
      setHolderError("Enter a valid Solana mint address first.");
      setHolderSample(null);
      return;
    }
    setHolderBusy(true);
    setHolderError("");
    setHolderSample(null);
    try {
      const { data, error } = await supabase.functions.invoke("solana-holder-sample", { body: { mintAddress: mint } });
      if (error) throw error;
      if (!data || data.mintAddress !== mint || !("top10HolderPct" in data)) {
        throw new Error("The holder-sampling service returned an unexpected response.");
      }
      setHolderSample(data as HolderSampleResult);
    } catch (error) {
      setHolderError(error instanceof Error ? error.message : "Holder sample failed. Try again.");
    } finally {
      setHolderBusy(false);
    }
  }

  function generateRiskReport() {
    const report = buildRiskEvidenceReport(
      snapshot ? { liquidityUsd: snapshot.liquidityUsd, volume24hUsd: snapshot.volume24hUsd, observedAt: snapshot.observedAt } : null,
      authority?.evidence.mintAuthorityRenounced ?? null,
      authority?.evidence.freezeAuthorityRenounced ?? null,
      holderSample?.top10HolderPct ?? null
    );
    setRiskReport(report);
  }

  async function runPersistedAssessment() {
    if (!supabase) return;
    const mint = mintAddress.trim();
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) {
      setAssessmentError("Enter a valid Solana mint address first.");
      return;
    }
    setAssessmentBusy(true);
    setAssessmentError("");
    setSavedAssessment(null);
    try {
      const { data, error } = await supabase.functions.invoke("risk-assessment", { body: { mintAddress: mint } });
      if (error) throw error;
      if (!data?.persisted || !data?.assessment || data.assessment.status !== "BLOCKED" && data.assessment.status !== "REVIEW" && data.assessment.status !== "PASS") {
        throw new Error("The risk-assessment service returned an unexpected response.");
      }
      setSavedAssessment(data.assessment);
    } catch (error) {
      setAssessmentError(error instanceof Error ? error.message : "Could not save the risk assessment.");
    } finally {
      setAssessmentBusy(false);
    }
  }

  async function signOut() {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) console.warn("Sign out failed:", error.message);
  }

  if (authLoading) {
    return (      <SafeAreaView style={styles.safe}>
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
        </View>        <ScrollView contentContainerStyle={styles.authContent}>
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
              <Metric label="Cash balance" value={portfolioBusy ? "Loading…" : paperPortfolio?.account ? formatOptionalUsd(Number(paperPortfolio.account.cash_balance_usd)) : "Unavailable"} detail="Persistent virtual funds" />
              <Metric label="Open positions" value={portfolioBusy ? "…" : String(paperPortfolio?.open_positions.length ?? 0)} detail="Stored paper positions" />
              <Metric label="Daily realized P&L" value={paperPortfolio?.account ? formatOptionalUsd(Number(paperPortfolio.account.daily_realized_pnl_usd)) : "Unavailable"} detail="Simulated results only" />
              <Metric label="Risk status" value="BLOCKED" detail="Order execution not enabled" />
            </View>
            {!!portfolioError && <View style={styles.errorNotice}><Text style={styles.errorTitle}>Portfolio could not load</Text><Text style={styles.noticeBody}>{portfolioError}</Text></View>}
            {!portfolioBusy && !portfolioError && !paperPortfolio?.account && (
              <View style={styles.warningNotice}>
                <Text style={styles.warningTitle}>Virtual account not found</Text>
                <Text style={styles.noticeBody}>A new account receives its virtual starting balance when registration completes. Sign out and create an account if you registered before this feature was installed.</Text>
              </View>
            )}
            <View style={styles.notice}>
              <Text style={styles.noticeTitle}>Live market feed</Text>
              <Text style={styles.noticeBody}>Automatically discovers Solana tokens from recent DexScreener profiles and boost feeds. Boosts are paid visibility, not proof of quality or safety. Paper trading only.</Text>
            </View>
            <View style={styles.rowBetween}>
              <Text style={styles.sectionTitle}>Discovered Solana tokens</Text>
              <TouchableOpacity onPress={loadTrendingTokens} disabled={trendingBusy}>
                <Text style={styles.secondaryButtonText}>{trendingBusy ? "Updating…" : "Refresh"}</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.muted}>
              {trendingUpdatedAt ? "Updated " + new Date(trendingUpdatedAt).toLocaleTimeString() + " · refreshes every 30 seconds" : "Waiting for first live update…"}
            </Text>
            {!!trendingError && <View style={styles.errorNotice}><Text style={styles.errorTitle}>Live feed update failed</Text><Text style={styles.noticeBody}>{trendingError}</Text><Text style={styles.muted}>Previously loaded prices are retained; check their timestamp before relying on them.</Text></View>}
            {trendingBusy && trendingTokens.length === 0 && <ActivityIndicator color="#65E0BC" />}
            {!trendingBusy && trendingTokens.length === 0 && !trendingError && <Text style={styles.muted}>No matching Solana market pairs were returned by the discovery feeds.</Text>}
            {trendingTokens.map(token => (
              <TouchableOpacity key={token.mintAddress} style={styles.tokenRow} onPress={() => { setMintAddress(token.mintAddress); setSnapshot(null); setTab("Scanner"); }}>
                <View style={styles.tokenIcon}><Text style={styles.tokenInitial}>{token.symbol.slice(0, 1)}</Text></View>
                <View style={styles.tokenInfo}>
                  <Text style={styles.tokenSymbol}>{token.symbol}</Text>
                  <Text style={styles.muted} numberOfLines={1}>{token.name} · {token.dexId ?? "DEX"} · {token.discoverySignals.join(", ")}</Text>
                  <Text style={styles.small}>Liquidity {formatOptionalUsd(token.liquidityUsd)} · Vol {formatOptionalUsd(token.volume24hUsd)}</Text>
                </View>
                <View style={styles.tokenRight}>
                  <Text style={styles.tokenPrice}>{token.priceUsd === null ? "Unavailable" : formatUsd(token.priceUsd)}</Text>
                  <Text style={[styles.small, token.priceChange24hPct !== null && token.priceChange24hPct < 0 ? styles.errorTitle : styles.demoText]}>
                    {token.priceChange24hPct === null ? "24h n/a" : (token.priceChange24hPct > 0 ? "+" : "") + token.priceChange24hPct.toFixed(2) + "%"}
                  </Text>
                </View>
              </TouchableOpacity>
            ))}
            <Text style={styles.muted}>Feed ranking uses 24h volume among discovered candidates. It is not DexScreener's proprietary trending rank and does not screen out scams.</Text>
          </>
        )}

        {tab === "Scanner" && (
          <>
            <Text style={styles.eyebrow}>LIVE DATA · SOLANA</Text>
            <Text style={styles.heading}>Token scanner</Text>
            <Text style={styles.description}>Paste a Solana token mint address. NEXUS AI fetches its market snapshot through an authenticated backend request. This is market data, not a safety verdict or trade signal.</Text>
            <TextInput
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="Solana mint address"
              placeholderTextColor="#718097"
              value={mintAddress}
              onChangeText={value => { setMintAddress(value); setSnapshot(null); }}
              style={styles.input}
            />
            <TouchableOpacity
              disabled={scannerBusy || !mintAddress.trim()}
              onPress={scanToken}
              style={[styles.primaryButton, (scannerBusy || !mintAddress.trim()) && styles.buttonDisabled]}
            >
              {scannerBusy ? <ActivityIndicator color="#08111C" /> : <Text style={styles.primaryButtonText}>Fetch market snapshot</Text>}
            </TouchableOpacity>
            {!!scannerError && (
              <View style={styles.errorNotice}>
                <Text style={styles.errorTitle}>Scanner request failed</Text>
                <Text style={styles.noticeBody}>{scannerError}</Text>                <Text style={styles.muted}>Check your connection, sign-in session and Edge Function deployment.</Text>
              </View>
            )}
            {snapshot && (
              <View style={styles.scanCard}>
                <View style={styles.rowBetween}>
                  <Text style={styles.tokenSymbol}>Market snapshot</Text>
                  <Text style={styles.demoText}>DEXSCREENER</Text>
                </View>
                <Text style={styles.metricValue}>{formatUsd(snapshot.priceUsd)}</Text>
                <Text style={styles.muted}>Price per token · USD</Text>
                <View style={styles.snapshotMetric}><Text style={styles.muted}>Liquidity</Text><Text style={styles.tokenPrice}>{formatOptionalUsd(snapshot.liquidityUsd)}</Text></View>
                <View style={styles.snapshotMetric}><Text style={styles.muted}>24h volume</Text><Text style={styles.tokenPrice}>{formatOptionalUsd(snapshot.volume24hUsd)}</Text></View>
                <View style={styles.snapshotMetric}><Text style={styles.muted}>Market cap / FDV</Text><Text style={styles.tokenPrice}>{formatOptionalUsd(snapshot.marketCapUsd)}</Text></View>
                <View style={styles.snapshotMetric}><Text style={styles.muted}>24h price change</Text><Text style={styles.tokenPrice}>{snapshot.priceChange24hPct === null ? "Unavailable" : `${snapshot.priceChange24hPct.toFixed(2)}%`}</Text></View>
                <View style={styles.snapshotMetric}><Text style={styles.muted}>Pair age</Text><Text style={styles.tokenPrice}>{snapshot.tokenAgeMinutes === null ? "Unavailable" : `${Math.floor(snapshot.tokenAgeMinutes / 60)}h ${Math.floor(snapshot.tokenAgeMinutes % 60)}m`}</Text></View>
                <View style={styles.snapshotMetric}><Text style={styles.muted}>DEX</Text><Text style={styles.tokenPrice}>{snapshot.dexId ?? "Unknown"}</Text></View>                <Text style={styles.muted}>Pair: {snapshot.pairAddress}</Text>
                <Text style={styles.muted}>Observed: {new Date(snapshot.observedAt).toLocaleString()}</Text>
                {snapshot.missingFields.length > 0 && (
                  <View style={styles.warningNotice}>
                    <Text style={styles.warningTitle}>Incomplete market data</Text>
                    <Text style={styles.noticeBody}>Unavailable metrics: {snapshot.missingFields.join(", ")}. Do not treat this snapshot as sufficient for a trade decision.</Text>
                  </View>
                )}
              </View>
            )}
            <TouchableOpacity disabled={authorityBusy || !mintAddress.trim()} onPress={checkAuthorities}
              style={[styles.secondaryButton, (authorityBusy || !mintAddress.trim()) && styles.buttonDisabled]}>
              {authorityBusy ? <ActivityIndicator color="#65E0BC" /> : <Text style={styles.secondaryButtonText}>Check mint & freeze authorities</Text>}
            </TouchableOpacity>
            {!!authorityError && <View style={styles.errorNotice}><Text style={styles.errorTitle}>Authority check failed</Text><Text style={styles.noticeBody}>{authorityError}</Text></View>}
            {authority && (
              <View style={styles.scanCard}>
                <Text style={styles.tokenSymbol}>On-chain authority evidence</Text>
                {([
                  ["Mint authority revoked", authority.evidence.mintAuthorityRenounced],
                  ["Freeze authority revoked", authority.evidence.freezeAuthorityRenounced]
                ] as [string, AuthorityEvidence][]).map(([label, evidence]) => (
                  <View key={label} style={styles.snapshotMetric}>
                    <Text style={styles.muted}>{label}</Text>
                    <Text style={styles.tokenPrice}>{evidence.status !== "known" ? "UNKNOWN" : evidence.value ? "YES" : "NO"}</Text>
                  </View>
                ))}
                <Text style={styles.muted}>Source: {authority.source} · confirmed commitment · slot {authority.slot ?? "unavailable"}</Text>
                <Text style={styles.noticeBody}>{authority.disclaimer}</Text>
              </View>
            )}
            <TouchableOpacity disabled={holderBusy || !mintAddress.trim()} onPress={sampleHolders}
              style={[styles.secondaryButton, (holderBusy || !mintAddress.trim()) && styles.buttonDisabled]}>
              {holderBusy ? <ActivityIndicator color="#65E0BC" /> : <Text style={styles.secondaryButtonText}>Sample largest token holders</Text>}
            </TouchableOpacity>
            {!!holderError && <View style={styles.errorNotice}><Text style={styles.errorTitle}>Holder sample failed</Text><Text style={styles.noticeBody}>{holderError}</Text></View>}
            {holderSample && (
              <View style={styles.scanCard}>
                <Text style={styles.tokenSymbol}>Largest-account sample</Text>
                <View style={styles.snapshotMetric}><Text style={styles.muted}>Sampled token accounts</Text><Text style={styles.tokenPrice}>{holderSample.sampledTokenAccounts}</Text></View>
                <View style={styles.snapshotMetric}><Text style={styles.muted}>Owners resolved</Text><Text style={styles.tokenPrice}>{holderSample.resolvedTokenAccounts}</Text></View>
                <View style={styles.snapshotMetric}><Text style={styles.muted}>Owner resolution</Text><Text style={styles.tokenPrice}>{holderSample.ownerResolutionStatus?.toUpperCase() ?? "UNKNOWN"}</Text></View>
                <View style={styles.snapshotMetric}><Text style={styles.muted}>Sampled supply coverage</Text><Text style={styles.tokenPrice}>{holderSample.sampledSupplyPct === null ? "UNKNOWN" : `${holderSample.sampledSupplyPct.toFixed(2)}%`}</Text></View>
                <View style={styles.snapshotMetric}><Text style={styles.muted}>Top 10 within resolved sample</Text><Text style={styles.tokenPrice}>{holderSample.top10SampledOwnerSupplyPct === null ? "UNKNOWN" : `${holderSample.top10SampledOwnerSupplyPct.toFixed(2)}%`}</Text></View>
                <View style={styles.warningNotice}>
                  <Text style={styles.warningTitle}>True top-10 wallet concentration: UNKNOWN</Text>
                  <Text style={styles.noticeBody}>The RPC endpoint returns only the largest token accounts, not every account owned by each wallet. This sample is not a complete holder distribution and does not affect the risk gate.</Text>
                </View>
                <Text style={styles.muted}>Observed: {new Date(holderSample.observedAt).toLocaleString()}</Text>
              </View>
            )}
            <TouchableOpacity disabled={assessmentBusy || !mintAddress.trim()} onPress={runPersistedAssessment} style={[styles.primaryButton, (assessmentBusy || !mintAddress.trim()) && styles.buttonDisabled]}>
              {assessmentBusy ? <ActivityIndicator color="#08111C" /> : <Text style={styles.primaryButtonText}>Run & save full risk assessment</Text>}
            </TouchableOpacity>
            {!!assessmentError && <View style={styles.errorNotice}><Text style={styles.errorTitle}>Risk assessment failed</Text><Text style={styles.noticeBody}>{assessmentError}</Text></View>}
            {savedAssessment && (
              <View style={styles.scanCard}>
                <View style={styles.rowBetween}>
                  <Text style={styles.tokenSymbol}>Saved risk assessment</Text>
                  <Text style={styles.warningTitle}>{savedAssessment.status}</Text>
                </View>
                <Text style={styles.errorTitle}>Blocking issues ({savedAssessment.reasons.length})</Text>
                {savedAssessment.reasons.map((reason, index) => <Text key={index} style={styles.noticeBody}>• {reason}</Text>)}
                <Text style={styles.muted}>Saved to your account · {new Date(savedAssessment.assessed_at).toLocaleString()}</Text>
                <Text style={styles.noticeBody}>No numeric risk score is displayed because the evidence set is incomplete and the scoring model is not calibrated. This is not a trade signal. Paper orders remain disabled.</Text>
              </View>
            )}
            <TouchableOpacity onPress={generateRiskReport} style={styles.secondaryButton}>
              <Text style={styles.secondaryButtonText}>Generate local evidence summary</Text>
            </TouchableOpacity>
            {riskReport && (
              <View style={styles.scanCard}>
                <View style={styles.rowBetween}>
                  <Text style={styles.tokenSymbol}>Risk evidence assessment</Text>
                  <Text style={styles.warningTitle}>{riskReport.status}</Text>
                </View>
                <Text style={styles.noticeBody}>This is a conservative evidence-readiness report, not an investment recommendation or proof of token safety.</Text>
                <Text style={styles.errorTitle}>Blocking issues ({riskReport.blockers.length})</Text>
                {riskReport.blockers.map((reason, index) => (
                  <Text key={index} style={styles.noticeBody}>• {reason}</Text>
                ))}
                {riskReport.warnings.map((reason, index) => (
                  <Text key={index} style={styles.warningTitle}>• {reason}</Text>
                ))}
                <Text style={styles.muted}>Ruleset {riskReport.rulesetVersion} · evaluated {new Date(riskReport.evaluatedAt).toLocaleString()}</Text>
              </View>
            )}
            <View style={styles.notice}>
              <Text style={styles.noticeTitle}>Important limitation</Text>
              <Text style={styles.noticeBody}>A valid market pair does not prove a token is safe. The current largest-account sample cannot establish true wallet concentration; token age and LP lock/burn are not independently verified. No trade signal is generated.</Text>
            </View>
          </>
        )}

        {tab === "Portfolio" && (
          <>
            <Text style={styles.eyebrow}>SIMULATION</Text>
            <Text style={styles.heading}>Paper portfolio</Text>
            <Text style={styles.description}>No orders have been placed. Real execution is deliberately disabled.</Text>
            <View style={styles.portfolioCard}>
              <Text style={styles.muted}>Starting virtual balance</Text>
              <Text style={styles.balance}>{paperPortfolio?.account ? formatOptionalUsd(Number(paperPortfolio.account.starting_balance_usd)) : portfolioBusy ? "Loading…" : "Unavailable"}</Text>
              <View style={styles.divider} />
              <View style={styles.rowBetween}><Text style={styles.muted}>Available cash</Text><Text style={styles.tokenPrice}>{paperPortfolio?.account ? formatOptionalUsd(Number(paperPortfolio.account.cash_balance_usd)) : "Unavailable"}</Text></View>
              <View style={styles.rowBetween}><Text style={styles.muted}>Lifetime realized P&L</Text><Text style={styles.tokenPrice}>{paperPortfolio?.account ? formatOptionalUsd(Number(paperPortfolio.account.realized_pnl_usd)) : "Unavailable"}</Text></View>
              <View style={styles.rowBetween}><Text style={styles.muted}>Daily realized P&L</Text><Text style={styles.tokenPrice}>{paperPortfolio?.account ? formatOptionalUsd(Number(paperPortfolio.account.daily_realized_pnl_usd)) : "Unavailable"}</Text></View>
              <View style={styles.rowBetween}><Text style={styles.muted}>Maximum daily loss</Text><Text style={styles.tokenPrice}>2% (configured in core)</Text></View>
            </View>
            {!!portfolioError && <View style={styles.errorNotice}><Text style={styles.errorTitle}>Portfolio could not load</Text><Text style={styles.noticeBody}>{portfolioError}</Text></View>}
            <Text style={styles.sectionTitle}>Open positions</Text>
            {portfolioBusy && <ActivityIndicator color="#65E0BC" />}
            {!portfolioBusy && (paperPortfolio?.open_positions.length ?? 0) === 0 && (
              <Text style={styles.muted}>No open paper positions are recorded.</Text>
            )}
            {paperPortfolio?.open_positions.map(position => {
              const mark = positionMarks[position.mint_address];
              const quantity = Number(position.quantity);
              const entry = Number(position.average_entry_price_usd);
              const unrealized = mark && Number.isFinite(quantity) && Number.isFinite(entry) ? (mark.priceUsd - entry) * quantity : null;
              const markAgeSeconds = mark ? Math.max(0, Math.floor((Date.now() - new Date(mark.observedAt).getTime()) / 1000)) : null;
              return (
                <View key={position.id} style={styles.tokenRow}>
                  <View style={styles.tokenInfo}>
                    <Text style={styles.tokenSymbol}>{position.mint_address.slice(0, 8)}…{position.mint_address.slice(-6)}</Text>
                    <Text style={styles.muted}>Quantity {position.quantity} · Opened {new Date(position.opened_at).toLocaleDateString()}</Text>
                    <Text style={styles.small}>Mark {mark ? formatUsd(mark.priceUsd) : "Loading…"}{markAgeSeconds !== null ? ` · ${markAgeSeconds}s old` : ""}</Text>
                  </View>
                  <View style={styles.tokenRight}>
                    <Text style={styles.tokenPrice}>{position.average_entry_price_usd ? formatUsd(entry) : "Entry unavailable"}</Text>
                    <Text style={[styles.small, unrealized !== null && unrealized < 0 ? styles.errorTitle : styles.demoText]}>{unrealized === null ? "Unrealized P&L n/a" : `${unrealized >= 0 ? "+" : ""}${formatUsd(unrealized)} unrealized`}</Text>
                  </View>
                </View>
              );
            })}
            <Text style={styles.muted}>Position marks refresh every 30 seconds while the app is active. Unrealized P&L is an estimate before exit fees and slippage.</Text>
            <View style={styles.notice}><Text style={styles.noticeTitle}>Stop-loss / take-profit monitor</Text><Text style={styles.noticeBody}>{exitMonitorStatus}</Text><Text style={styles.noticeBody}>Uses fresh quotes only. Gaps fill at the current quote with modeled adverse slippage; stale quotes and failed liquidity checks do not create fills.</Text></View>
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
  safe: { flex: 1, backgroundColor: "#070B13" },
  header: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 17, backgroundColor: "#0B1220", borderBottomWidth: 1, borderBottomColor: "#1B2A3D", flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  headerRight: { alignItems: "flex-end", gap: 9 },
  brand: { color: "#F5F8FC", fontSize: 25, fontWeight: "900", letterSpacing: 1.3 },
  brandAccent: { color: "#55E0B8" },
  muted: { color: "#8B9AB0", fontSize: 12 },
  accountEmail: { color: "#B1BED0", fontSize: 10, marginTop: 5, maxWidth: 190 },
  small: { color: "#65DDB8", fontSize: 11, marginTop: 5 },
  demoPill: { backgroundColor: "#15362F", borderColor: "#286653", borderWidth: 1, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 7 },
  demoText: { color: "#72E7C3", fontSize: 10, fontWeight: "900", letterSpacing: 0.8 },
  content: { paddingHorizontal: 18, paddingTop: 22, paddingBottom: 32 },
  eyebrow: { color: "#63DDB8", fontSize: 10, fontWeight: "900", letterSpacing: 1.7, marginBottom: 8 },
  heading: { color: "#F4F7FC", fontSize: 28, fontWeight: "900", letterSpacing: -0.6 },
  description: { color: "#91A0B4", fontSize: 13, lineHeight: 20, marginTop: 8, marginBottom: 22 },
  metricsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  metric: { width: "48%", flexGrow: 1, backgroundColor: "#101B2B", borderColor: "#23354B", borderWidth: 1, borderRadius: 17, padding: 15, minHeight: 112, justifyContent: "space-between" },
  metricValue: { color: "#F5F8FC", fontSize: 23, fontWeight: "900", marginTop: 10, letterSpacing: -0.5 },
  metricBlocked: { color: "#F2BD68", fontSize: 19 },
  notice: { backgroundColor: "#102823", borderColor: "#245747", borderWidth: 1, borderRadius: 16, padding: 15, marginTop: 18, marginBottom: 22 },
  noticeTitle: { color: "#82E8C8", fontWeight: "900", fontSize: 13, marginBottom: 7 },
  noticeBody: { color: "#C0D1D2", fontSize: 12, lineHeight: 19 },
  sectionTitle: { color: "#F3F6FB", fontSize: 16, fontWeight: "800", marginBottom: 12, letterSpacing: -0.2 },
  tokenRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 13, marginBottom: 8, backgroundColor: "#0F1928", borderWidth: 1, borderColor: "#1D2D41", borderRadius: 15 },
  tokenIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: "#18352F", borderWidth: 1, borderColor: "#285A4B", alignItems: "center", justifyContent: "center", marginRight: 12 },
  tokenInitial: { color: "#82E8C8", fontWeight: "900", fontSize: 16 },
  tokenInfo: { flex: 1 },
  tokenSymbol: { color: "#F5F8FC", fontWeight: "900", fontSize: 14, letterSpacing: 0.2 },
  tokenRight: { alignItems: "flex-end", marginLeft: 8 },
  tokenPrice: { color: "#F5F8FC", fontSize: 13, fontWeight: "800" },
  scanCard: { backgroundColor: "#101B2B", borderColor: "#26384E", borderWidth: 1, borderRadius: 17, padding: 16, marginTop: 18, marginBottom: 12, gap: 10 },
  snapshotMetric: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderBottomWidth: 1, borderBottomColor: "#26364A", paddingVertical: 10 },
  errorNotice: { backgroundColor: "#301B25", borderColor: "#74404D", borderWidth: 1, borderRadius: 15, padding: 15, marginTop: 16, gap: 7 },
  errorTitle: { color: "#FF9DAB", fontWeight: "900", fontSize: 13 },
  warningNotice: { backgroundColor: "#302819", borderColor: "#765C31", borderWidth: 1, borderRadius: 14, padding: 13, marginTop: 9 },
  warningTitle: { color: "#F2CB7B", fontWeight: "900", fontSize: 12 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  portfolioCard: { backgroundColor: "#101B2B", borderColor: "#2A4350", borderWidth: 1, borderRadius: 18, padding: 18, gap: 16 },
  balance: { color: "#F6FAFC", fontSize: 34, fontWeight: "900", letterSpacing: -0.8 },
  divider: { height: 1, backgroundColor: "#293A4D" },
  tabBar: { flexDirection: "row", backgroundColor: "#0E1827", borderTopWidth: 1, borderTopColor: "#1E2D41", paddingTop: 9, paddingBottom: 8, paddingHorizontal: 9 },
  tabButton: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 12, marginHorizontal: 4, borderRadius: 12 },
  tabText: { color: "#8291A6", fontSize: 12, fontWeight: "800" },
  tabTextActive: { color: "#07130F", backgroundColor: "#69E2BD", overflow: "hidden", borderRadius: 9, paddingHorizontal: 15, paddingVertical: 8 },
  footer: { textAlign: "center", color: "#596A80", fontSize: 9, letterSpacing: 1.1, paddingBottom: 8, paddingTop: 3 },
  authContent: { flexGrow: 1, justifyContent: "center", padding: 22 },
  authWrap: { width: "100%", maxWidth: 480, alignSelf: "center", backgroundColor: "#0E1827", borderColor: "#22354A", borderWidth: 1, borderRadius: 20, padding: 20 },
  authFootnote: { color: "#8291A6", fontSize: 11, lineHeight: 18, textAlign: "center", marginTop: 25 },
  input: { backgroundColor: "#0A1320", color: "#F5F8FC", borderColor: "#2A3C51", borderWidth: 1, borderRadius: 13, paddingHorizontal: 15, paddingVertical: 15, marginBottom: 12, fontSize: 14 },
  authMessage: { color: "#F2CB7B", fontSize: 12, lineHeight: 18, marginBottom: 12 },
  primaryButton: { backgroundColor: "#69E2BD", padding: 16, borderRadius: 13, alignItems: "center", marginTop: 5 },
  primaryButtonText: { color: "#07130F", fontWeight: "900", fontSize: 14, letterSpacing: 0.2 },
  secondaryButton: { backgroundColor: "#102820", borderColor: "#3A8A70", borderWidth: 1, padding: 15, borderRadius: 13, alignItems: "center", marginTop: 11 },
  secondaryButtonText: { color: "#7CE6C5", fontWeight: "900", fontSize: 13 },
  buttonDisabled: { opacity: 0.45 },
  switchAuth: { color: "#76E4C2", fontSize: 12, textAlign: "center", marginTop: 19, fontWeight: "800" },
  signOutButton: { backgroundColor: "#121E2D", borderColor: "#34475D", borderWidth: 1, borderRadius: 10, paddingHorizontal: 11, paddingVertical: 7 },
  signOutText: { color: "#C1CCDA", fontSize: 10, fontWeight: "800" },
  loading: { flex: 1, justifyContent: "center", alignItems: "center", gap: 14 }
});