import React, { useState } from "react";
import {
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from "react-native";

type Tab = "Overview" | "Scanner" | "Portfolio";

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

export default function App() {
  const [tab, setTab] = useState<Tab>("Overview");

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
            <Text style={styles.description}>The live market-data connector is not configured yet. These rows are sample UI data.</Text>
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
      <Text style={styles.footer}>NEXUS AI · BUILD 0.1.0 · SAMPLE DATA</Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#080D18" },
  header: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 18, borderBottomWidth: 1, borderBottomColor: "#1B2638", flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  brand: { color: "#F4F7FC", fontSize: 23, fontWeight: "800", letterSpacing: 1.5 },
  brandAccent: { color: "#54D6B2" },
  muted: { color: "#8492A8", fontSize: 12 },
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
  footer: { textAlign: "center", color: "#526176", fontSize: 9, letterSpacing: 1, paddingBottom: 8 }
});
