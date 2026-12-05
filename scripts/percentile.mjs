// Top-percent estimate, as a BAND. Offline, no population data.
//
// HONESTY NOTE: a true percentile needs usage data from many people, which we do not have and will not fetch.
// What we have is one published benchmark: Anthropic's Claude Code cost documentation has said the average is about
// $13 per developer per active day, and that 90% of users stay under about $30 per active day. These figures are
// quoted from memory of that public page, cannot be verified offline, and may have changed. We model the
// distribution of daily cost as a log-normal and, because the benchmark does not pin the shape down, evaluate a
// grid of plausible shapes and report the range they cover. The result is an estimate with stated assumptions.

export const BENCHMARK = {
  meanPerDay: 13,
  p90PerDay: 30,
  source: "Anthropic Claude Code cost documentation (public). Unverified offline; may be out of date.",
};

const Z90 = 1.2815515655446004;
const SIGMAS = [0.8, 0.9, 1.0, 1.1, 1.2];           // log-normal spread: the benchmark does not fix it
const ANCHORS = ['mean', 'p90'];                    // the two published numbers cannot both fit one log-normal exactly
const SCALES = [0.8, 1, 1.25];                      // +/-25% for price drift, cache accounting and token-count noise
const EDGES = [0.1, 0.5, 1, 2, 3, 5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 100];
export const MIN_TOKEN_DAYS = 10;

// Standard normal CDF (Abramowitz-Stegun 26.2.17), same approximation the original script used.
export function phi(z) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp(-z * z / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
}

function medianFor(anchor, sigma) {
  return anchor === 'mean' ? BENCHMARK.meanPerDay / Math.exp(sigma * sigma / 2) : BENCHMARK.p90PerDay / Math.exp(Z90 * sigma);
}
// Share of users (percent) who spend MORE per day than perDay under a log-normal(median, sigma).
export function topPercent(perDay, median, sigma) {
  return (1 - phi((Math.log(perDay) - Math.log(median)) / sigma)) * 100;
}

// Original single-point estimate (median 8.33, sigma 1.0, bucketed). Kept for backward compatibility.
const LEGACY_BUCKETS = [0.01, 0.1, 0.5, 1, 2, 3, 5, 10, 15, 20, 25, 30, 40, 50];
export function legacyTopPct(perDay) {
  if (!(perDay > 0) || !Number.isFinite(perDay)) return null;
  const raw = topPercent(perDay, 8.33, 1.0);
  return LEGACY_BUCKETS.find(b => raw <= b) ?? null;
}

const fmtPct = n => String(n);
// input: { perDay, tokenDays, hasTokens, unknownModelShare, partialCoverage }
export function estimateTopBand({ perDay, tokenDays, hasTokens = true, unknownModelShare = 0, partialCoverage = false } = {}) {
  const sup = reason => ({ suppressed: true, reason });
  if (!hasTokens) return sup('no-tokens');
  if (!Number.isFinite(perDay) || perDay <= 0) return sup('no-usable-value');
  if (!Number.isFinite(tokenDays) || tokenDays < MIN_TOKEN_DAYS) return sup('too-few-days');
  if (unknownModelShare > 0.6) return sup('unknown-models');

  let lo = Infinity, hi = -Infinity, n = 0;
  for (const sigma of SIGMAS) for (const anchor of ANCHORS) for (const scale of SCALES) {
    const t = topPercent(perDay * scale, medianFor(anchor, sigma), sigma);
    if (!Number.isFinite(t)) continue;
    lo = Math.min(lo, t); hi = Math.max(hi, t); n++;
  }
  if (!n) return sup('no-usable-value');
  if (lo >= 50) return sup('below-typical');

  // Round outward to readable edges so the band is never narrower than the computed spread.
  const low = [...EDGES].reverse().find(e => e <= lo) ?? EDGES[0];
  const high = EDGES.find(e => e >= hi) ?? 100;
  const assumptions = ['benchmark-published', 'lognormal-spread', 'current-prices', 'measurement-noise'];
  if (partialCoverage) assumptions.push('partial-history');
  if (unknownModelShare > 0.2) assumptions.push('unknown-models');
  if (tokenDays < 30) assumptions.push('thin-data');
  const confidence = tokenDays >= 30 && unknownModelShare <= 0.2 && high / low <= 4 ? 'medium' : 'low';
  return {
    suppressed: false, low, high,
    label: low === high ? `top ${fmtPct(low)}%` : `top ${fmtPct(low)}-${fmtPct(high)}%`,
    confidence, basis: 'perActiveDay', perDay: Math.round(perDay * 100) / 100, tokenDays,
    benchmark: { meanPerDay: BENCHMARK.meanPerDay, p90PerDay: BENCHMARK.p90PerDay },
    assumptions, scenarios: n,
  };
}
