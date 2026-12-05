// Run: node --test scripts/percentile.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateTopBand, legacyTopPct, topPercent, MIN_TOKEN_DAYS } from './percentile.mjs';
import { loadPrices, prettyModel, priceFor, costUsd } from './pricing.mjs';

const ok = (o) => estimateTopBand({ tokenDays: 40, hasTokens: true, ...o });

test('zero, negative, NaN and Infinity are suppressed, never thrown', () => {
  for (const perDay of [0, -5, NaN, Infinity, undefined, null, '19']) {
    const r = ok({ perDay });
    assert.equal(r.suppressed, true, String(perDay));
    assert.equal(r.reason, 'no-usable-value');
  }
  assert.equal(estimateTopBand().suppressed, true);
});
test('chat-only (no tokens) is suppressed', () => {
  assert.equal(estimateTopBand({ perDay: 20, tokenDays: 40, hasTokens: false }).reason, 'no-tokens');
});
test('thin history is suppressed under the minimum number of token days', () => {
  assert.equal(estimateTopBand({ perDay: 20, tokenDays: MIN_TOKEN_DAYS - 1 }).reason, 'too-few-days');
  assert.equal(estimateTopBand({ perDay: 20, tokenDays: NaN }).reason, 'too-few-days');
  assert.equal(estimateTopBand({ perDay: 20, tokenDays: MIN_TOKEN_DAYS }).suppressed, false);
});
test('tiny usage is below typical and suppressed', () => {
  assert.equal(ok({ perDay: 0.01 }).reason, 'below-typical');
});
test('typical usage gives a band around the published average', () => {
  const r = ok({ perDay: 13 });
  assert.equal(r.suppressed, false);
  assert.ok(r.low < r.high && r.low >= 10 && r.high <= 60, r.label);
  assert.equal(r.basis, 'perActiveDay');
});
test('huge usage stays a valid, narrow top band', () => {
  const r = ok({ perDay: 1e7 });
  assert.equal(r.suppressed, false);
  assert.ok(r.high <= 0.5 && r.low >= 0.1, r.label);
});
test('band is monotonic: more usage never ranks worse', () => {
  let prev = { low: 101, high: 101 };
  for (const d of [3, 8, 13, 20, 30, 60, 150, 600]) {
    const r = ok({ perDay: d });
    if (r.suppressed) continue;
    assert.ok(r.low <= prev.low && r.high <= prev.high, `${d}: ${r.label}`);
    prev = r;
  }
});
test('band covers the single-point estimate', () => {
  for (const d of [8, 13, 19.34, 40, 120]) {
    const r = ok({ perDay: d }); const lp = legacyTopPct(d);
    if (!r.suppressed && lp != null) assert.ok(lp >= r.low && lp <= r.high, `${d}: legacy ${lp} vs ${r.label}`);
  }
});
test('unknown models and partial history lower confidence and are disclosed', () => {
  const r = ok({ perDay: 20, unknownModelShare: 0.3, partialCoverage: true });
  assert.equal(r.confidence, 'low');
  assert.ok(r.assumptions.includes('unknown-models') && r.assumptions.includes('partial-history'));
  assert.equal(ok({ perDay: 20, unknownModelShare: 0.9 }).reason, 'unknown-models');
});
test('confidence is never above medium (no population data)', () => {
  assert.notEqual(estimateTopBand({ perDay: 20, tokenDays: 400, hasTokens: true }).confidence, 'high');
});
test('topPercent is a proper tail probability', () => {
  assert.ok(Math.abs(topPercent(8.33, 8.33, 1) - 50) < 0.01);
  assert.ok(topPercent(100, 8.33, 1) < topPercent(10, 8.33, 1));
});
test('legacyTopPct handles junk', () => {
  for (const d of [0, -1, NaN, Infinity, undefined]) assert.equal(legacyTopPct(d), null);
  assert.equal(legacyTopPct(19.34), 20);
});

// ----- pricing -----
const cfg = loadPrices();
test('price table loads from config/prices.json', () => {
  assert.ok(cfg.version >= 1 && cfg.asOf && cfg.families.sonnet);
});
test('known models use the versioned rule, alias works', () => {
  assert.deepEqual(priceFor('sonnet', 5.5, cfg), { price: [2, 10, 0.1], known: true });
  assert.deepEqual(priceFor('opus', 4.7, cfg).price, [5, 25, 0.5]);
  assert.deepEqual(priceFor('opus', 4.1, cfg).price, [15, 75, 1.5]);
  assert.deepEqual(priceFor('mythos', 5.2, cfg), priceFor('fable', 5.2, cfg));
});
test('unknown models fall back and are flagged', () => {
  for (const [f, v] of [['other', 0], ['gpt', 4], ['sonnet', NaN], [undefined, undefined]]) {
    const r = priceFor(f, v, cfg);
    if (f === 'sonnet') assert.equal(r.known, true); // NaN version is treated as oldest sonnet rule
    else { assert.equal(r.known, false); assert.deepEqual(r.price, cfg.fallback); }
  }
});
test('missing or broken price file falls back to embedded defaults', () => {
  const c = loadPrices('/nonexistent/prices.json');
  assert.equal(priceFor('sonnet', 5.5, c).known, false);
  assert.deepEqual(c.fallback, [3, 15, 0.3]);
});
test('cost math, including cache writes at 1.25x input and missing fields', () => {
  assert.equal(costUsd({ input: 1e6, output: 1e6, cacheRead: 1e6, cacheWrite: 1e6 }, [2, 10, 0.1], 1.25), 2 + 10 + 0.1 + 2.5);
  assert.equal(costUsd({}, [2, 10, 0.1]), 0);
});
test('prettyModel parses current and legacy ids and survives junk', () => {
  assert.deepEqual(prettyModel('claude-sonnet-5-5-20260101'), { family: 'sonnet', ver: 5.5, name: 'Sonnet 5.5' });
  assert.equal(prettyModel('claude-3-5-sonnet-20241022').ver, 3.5);
  assert.equal(prettyModel('weird-model').family, 'other');
  assert.equal(prettyModel(undefined).family, 'other');
});
