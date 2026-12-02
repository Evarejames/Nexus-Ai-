import { describe, expect, it } from "vitest";
import { buildRiskEvidenceReport } from "../apps/mobile/src/lib/risk-report";

const now = new Date("2026-12-02T12:00:00.000Z");
const market = {
  liquidityUsd: 100_000,
  volume24hUsd: 200_000,
  observedAt: now.toISOString()
};
const revoked = { status: "known" as const, value: true, observedAt: now.toISOString() };

describe("buildRiskEvidenceReport", () => {
  it("blocks when market, authority and critical safety evidence are missing", () => {
    const report = buildRiskEvidenceReport(null, null, null, null, now);
    expect(report.status).toBe("BLOCKED");
    expect(report.blockers).toContain("Live market snapshot has not been loaded");
    expect(report.blockers).toContain("True top-10 wallet concentration is unknown");
    expect(report.blockers).toContain("Token creation age has not been independently verified");
    expect(report.blockers).toContain("LP lock/burn status has not been verified");
  });

  it("still blocks when authorities are revoked but age, holder and LP evidence are incomplete", () => {
    const report = buildRiskEvidenceReport(market, revoked, revoked, null, now);
    expect(report.status).toBe("BLOCKED");
    expect(report.blockers).toHaveLength(3);
  });

  it("blocks active authorities and insufficient liquidity or volume", () => {
    const active = { status: "known" as const, value: false, observedAt: now.toISOString() };
    const report = buildRiskEvidenceReport(
      { ...market, liquidityUsd: 100, volume24hUsd: 100 },
      active,
      revoked,
      null,
      now
    );
    expect(report.blockers).toContain("Mint authority is still active");
    expect(report.blockers).toContain("Liquidity is below the $25,000 minimum");
    expect(report.blockers).toContain("24-hour volume is below the $50,000 minimum");
  });

  it("blocks stale evidence", () => {
    const stale = { ...revoked, observedAt: "2026-12-02T11:00:00.000Z" };
    const report = buildRiskEvidenceReport({ ...market, observedAt: stale.observedAt }, stale, revoked, null, now);
    expect(report.blockers).toContain("Market snapshot timestamp is invalid or older than five minutes");
    expect(report.blockers).toContain("Mint authority evidence is invalid or stale");
  });
});
