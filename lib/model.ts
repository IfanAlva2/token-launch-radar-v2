// The token radar's model, version radar-3: one sealed snapshot in, one ranked board out.
//
// The board's subject is the launch candidate: a protocol whose DefiLlama record carries no
// token (no market cap, no CoinGecko id, no symbol) and which is not a wrapped, staked or
// bridged product of a token that already trades. The snapshot's watchlist names 40 such
// protocols above a $50M TVL floor; the board ranks every protocol that passes the same test,
// so the watchlist is the floor and never the ceiling. A bridge, a liquid-staking receipt or
// a wrapped asset is not a launch candidate: WBTC is Bitcoin on Ethereum, a staked-ETH receipt
// is ETH in a staking product, and neither is a protocol still waiting on a launch of its
// own. Protocols whose token already trades are kept apart in a live set and shown with
// their market cap, never ranked as launches.
//
// Implied value follows only from the snapshot's own figures, one function for every protocol:
//
//   categoryMultiple = median mcap / TVL of the snapshot's live-token protocols in the
//                      same category (at least 3 of them, else the global median),
//                      clamped to [0.05, 1.00]
//   growthMult       = 1 + 0.50 x g / (|g| + 30)      (g = change_7d, unknown: 0)
//   maturityMult     = 0.70 + 0.30 x age / (age + 365) (age unknown: 365 days)
//   implied          = max(1, round(tvl x categoryMultiple x growthMult x maturityMult))
//
// Why this shape, and what it changes from the flat quarter of TVL a simpler radar uses.
//
// The base is the market's own price for that kind of protocol. A launch is worth a share
// of the value the protocol already secures, but the share is not the same for every kind of
// protocol: the market pays a lending token about 13 cents per dollar of TVL and a
// basis-trading token about 65 cents, so a flat multiple misprices both. The snapshot
// itself carries the evidence: the live-token protocols in it, grouped by category, show
// what the market pays per dollar of TVL for each kind. The multiple is the median of
// those ratios, which no single outlier can move, and a category with fewer than three
// live protocols falls back to the global median, so no thin sample sets a price. The
// clamp keeps the multiple inside a range a launch could plausibly sit in.
//
// Growth is a saturating tilt, not a hard clamp. A week's move matters, but the more
// extreme it is, the less each extra point counts, because one week is not a trend: a
// protocol up 4,400% in a week is worth more than one up 10%, but not forty-four times
// more, and a hard clamp would call +120% and +4,400% the same week. The curve rises
// steeply at first and then flattens toward a ceiling of 1.50, and it falls the same way
// on the downside, so a sharp weekly loss trims the value without erasing a protocol
// that has held its TVL for years.
//
// Maturity rewards survival with no token: a protocol that has run a year or more with
// real TVL has a user base a launch can reward, so the factor rises with age, but it
// saturates, because a five-year-old protocol with no token is not twice as
// launch-valuable as a two-year-old one, and a brand-new protocol is not worthless.
// No protocol name is ever special-cased: the same arithmetic scores every row.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them. */
export interface ModelConstants {
  /** How many live-token protocols a category needs before its own multiple is used. */
  min_live_for_category: number;
  /** The multiple's floor and ceiling, as a share of TVL. */
  multiple_floor: number;
  multiple_cap: number;
  /** The growth tilt's ceiling and the half-saturation point, in per cent. */
  growth_weight: number;
  growth_half: number;
  /** The maturity curve's floor, range and time constant, in days. */
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  /** The age used when a protocol's listing date is unknown. */
  unknown_age_days: number;
}

export const MODEL: ModelConstants = {
  min_live_for_category: 3,
  multiple_floor: 0.05,
  multiple_cap: 1.0,
  growth_weight: 0.5,
  growth_half: 30,
  maturity_floor: 0.7,
  maturity_range: 0.3,
  maturity_days: 365,
  unknown_age_days: 365,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-3';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    category_multiple: number;
    category_live_count: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, farm plan included. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  category_multiple: number;
  category_live_count: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  watchlist: boolean;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, the model and its calibration. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  /** The global median mcap / TVL across the snapshot's live-token protocols. */
  global_multiple: number;
  /** The multiple each category was scored with (already clamped), by category name. */
  category_multiples: Record<string, number>;
  /** How many live-token protocols each category's multiple rests on, by category name. */
  category_live_counts: Record<string, number>;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The median of a list of numbers; null when the list is empty. */
function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

/**
 * The market's own price per dollar of TVL, by category, from the snapshot's live-token
 * protocols. A category's multiple is the median mcap / TVL of its live protocols with a
 * positive TVL and market cap; a category with too few live protocols takes the global
 * median instead. The result is clamped to the model's floor and ceiling, so no thin or
 * extreme sample sets a launch's price on its own.
 */
export function calibrateMultiples(
  snapshot: Snapshot,
  model: ModelConstants = MODEL,
): { global: number; byCategory: Record<string, number>; liveCounts: Record<string, number> } {
  const ratiosByCategory = new Map<string, number[]>();
  const allRatios: number[] = [];
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.tvl_usd <= 0 || p.mcap_usd <= 0) continue;
    const ratio = p.mcap_usd / p.tvl_usd;
    allRatios.push(ratio);
    const key = p.category ?? 'Other';
    const list = ratiosByCategory.get(key) ?? [];
    list.push(ratio);
    ratiosByCategory.set(key, list);
  }
  const global = median(allRatios) ?? 0.25;
  const clamp = (n: number): number => Math.min(model.multiple_cap, Math.max(model.multiple_floor, n));
  // Round the multiples to four decimals here, in the calibration itself, so the
  // board and the dashboard (which reads the same rounded table from data.js)
  // recompute a row to the exact same implied value: a detail view that disagrees
  // with its own board is a broken radar.
  const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
  const byCategory: Record<string, number> = {};
  const liveCounts: Record<string, number> = {};
  for (const [key, ratios] of ratiosByCategory) {
    liveCounts[key] = ratios.length;
    const own = ratios.length >= model.min_live_for_category ? median(ratios) : null;
    byCategory[key] = round4(clamp(own ?? global));
  }
  return { global: round4(clamp(global)), byCategory, liveCounts };
}

/** The multiple one protocol is scored with, from the calibration, by its category. */
export function multipleFor(
  p: SnapshotProtocol,
  calibration: { global: number; byCategory: Record<string, number>; liveCounts: Record<string, number> },
): { multiple: number; liveCount: number } {
  const key = p.category ?? 'Other';
  const own = calibration.byCategory[key];
  if (own !== undefined) return { multiple: own, liveCount: calibration.liveCounts[key] ?? 0 };
  return { multiple: calibration.global, liveCount: 0 };
}

/** The four factors and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  calibration: { global: number; byCategory: Record<string, number>; liveCounts: Record<string, number> },
  model: ModelConstants = MODEL,
): {
  implied: number;
  categoryMultiple: number;
  categoryLiveCount: number;
  growthPct: number;
  growthMult: number;
  maturityMult: number;
  age: number | null;
} {
  const age = ageDays(asOf, protocol.listed_at);
  const { multiple, liveCount } = multipleFor(protocol, calibration);
  const growthPct = finite(protocol.change_7d, 0);
  // Saturating growth: a week's move matters, but the more extreme it is, the less each
  // extra point counts. The curve rises steeply near zero and flattens toward
  // 1 + growth_weight, so one freak week can never decide the board.
  const growthMult = 1 + (model.growth_weight * growthPct) / (Math.abs(growthPct) + model.growth_half);
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult =
    model.maturity_floor + model.maturity_range * (ageForModel / (ageForModel + model.maturity_days));
  const implied = Math.max(1, Math.round(protocol.tvl_usd * multiple * growthMult * maturityMult));
  return { implied, categoryMultiple: multiple, categoryLiveCount: liveCount, growthPct, growthMult, maturityMult, age };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** The categories the watchlist rule keeps out: a bridge, a staking receipt or an exchange is not a launch. */
const NOT_A_LAUNCH_CATEGORY = new Set([
  'Bridge',
  'Canonical Bridge',
  'Cross Chain Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);

/** An exchange's name at the start of a protocol's name. */
const EXCHANGE_NAME = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;

/** A whole word wrapped, staked or staking in a protocol's name. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** Whether a protocol records no token at all. Say that, never that it has none. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/**
 * Whether a protocol is a launch candidate the board may rank: it records no token, and it is not
 * a wrapped, staked or bridged product of a token that already trades, not a versioned pool of
 * another protocol, and not an exchange's own product. This is the watchlist's rule, applied to
 * the whole board instead of only to the floor.
 */
export function isLaunchCandidate(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && NOT_A_LAUNCH_CATEGORY.has(p.category)) return false;
  if (VERSIONED.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_NAME.test(p.name)) return false;
  return true;
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const calibration = calibrateMultiples(snapshot, model);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug it names is ranked, whatever its TVL.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every other launch candidate in the snapshot, at any TVL. No cutoff by TVL,
  // no hand-picked list: the board is the whole candidate universe the snapshot holds.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isLaunchCandidate(p)) chosen.set(p.slug, p);
  }

  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, calibration, model);
    return { p, v };
  });
  scored.sort((a, b) => b.v.implied - a.v.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.v.age,
    implied_value_usd: s.v.implied,
    model: {
      category_multiple: round4(s.v.categoryMultiple),
      category_live_count: s.v.categoryLiveCount,
      growth_pct: round4(s.v.growthPct),
      growth_multiplier: round4(s.v.growthMult),
      maturity_multiplier: round4(s.v.maturityMult),
      age_days: s.v.age,
    },
    farm_steps: farmSteps(s.p, s.v.age).map(stepText),
  }));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/**
 * What one ordinary transaction costs on a chain, as the farm plan states it: the dollar
 * figure first, then the native token where the chain's fee is small enough to name in it.
 * These are rough estimates for planning, not live quotes; the dollar figure is the one to
 * budget by, and the native figure is only there so a farmer can see the fee in the token
 * they actually hold.
 */
export function gasFor(chain: string): string {
  if (chain === 'Ethereum') return '$4–$10 of gas (about 0.002–0.005 ETH)';
  if (chain === 'Solana') return 'under $0.10 of gas (about 0.0005 SOL)';
  if (chain === 'Base') return 'under $0.10 of gas (a fraction of an ETH)';
  if (chain === 'Arbitrum') return 'under $0.50 of gas (a fraction of an ETH)';
  if (chain === 'Optimism') return 'under $0.50 of gas (a fraction of an ETH)';
  if (chain === 'Polygon') return 'under $0.10 of gas (a fraction of a MATIC)';
  if (chain === 'BSC') return 'under $0.20 of gas (a fraction of a BNB)';
  if (chain === 'Bitcoin') return '$2–$5 of gas';
  if (chain === 'Tron') return 'about $1 of gas';
  if (chain === 'Avalanche') return 'under $0.50 of gas (a fraction of an AVAX)';
  if (chain === 'Sui') return 'under $0.10 of gas (a fraction of a SUI)';
  if (chain === 'Aptos') return 'under $0.10 of gas (a fraction of an APT)';
  return 'under $1 of gas';
}

/** The wallet app a farmer opens on a chain, named so the first step is a concrete tap. */
function walletFor(chain: string): string {
  if (chain === 'Solana') return 'a fresh Phantom or Solflare wallet';
  if (chain === 'Bitcoin') return 'a fresh wallet that can hold the chain token';
  if (chain === 'Sui') return 'a fresh Sui wallet';
  if (chain === 'Aptos') return 'a fresh Petra wallet';
  return 'a fresh MetaMask or Rabby wallet';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's core action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('yield aggregator')) return `Deposit $${capital} of USDC into ${name}'s top vault on ${chain} and keep the vault shares.`;
  if (c.includes('yield')) return `Deposit $${capital} of USDC into ${name}'s main vault on ${chain} and keep the shares.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt token.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedged position.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the vault shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold it.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield-bearing asset on ${chain} and hold it.`;
  if (c.includes('basis')) return `Deposit $${capital} of USDC into ${name}'s basis vault on ${chain} and keep the shares.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active.`;
  if (c.includes('farm')) return `Deposit $${capital} of USDC into ${name}'s farm on ${chain} and keep the position open.`;
  if (c.includes('chain')) return `Bridge $${capital} of USDC to ${chain} and use it inside ${name}'s own apps.`;
  if (c.includes('payment')) return `Send $${capital} through ${name} on ${chain} and keep the receipt.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** The second surface: a different action in the same protocol, so the wallet reads as a user, not a single deposit. */
function secondActionFor(p: SnapshotProtocol, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Borrow $20 against the deposit once, then repay it in the same week, so the wallet counts as a borrower as well as a lender.`;
  if (c.includes('dex')) return `Swap $25 of USDC for another asset through ${name} once, on the same wallet, so the wallet has a trade as well as a position.`;
  if (c.includes('yield') || c.includes('curator') || c.includes('allocator')) return `Add $25 to the vault once, so the deposit grows in a second transaction on the same wallet.`;
  if (c.includes('staking') || c.includes('restak')) return `Restake the staking rewards once instead of withdrawing them, so the position compounds.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Open and close one small trade, keeping the total margin near the original deposit.`;
  if (c.includes('prediction')) return `Place a second small position on a different market, on the same wallet.`;
  if (c.includes('rwa') || c.includes('basis')) return `Top up the position by $25 once, on the same wallet.`;
  return `Make one more qualifying action on ${chain}, such as a deposit, a swap, a vote or a claim.`;
}

/** The weekly qualifying action, by category: the rhythm that keeps the wallet active. */
function weeklyFor(p: SnapshotProtocol, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Each week, borrow $10 and repay it, or add $10 to the deposit, so the wallet stays active as both a lender and a borrower.`;
  if (c.includes('dex')) return `Each week, swap $25 of USDC for another asset through ${name}, on the same wallet.`;
  if (c.includes('yield') || c.includes('curator') || c.includes('allocator')) return `Each week, add $25 to the vault, so the deposit grows in more than one snapshot.`;
  if (c.includes('staking') || c.includes('restak')) return `Each week, restake the rewards instead of withdrawing them.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Each week, open and close one small trade, keeping the total margin near the original deposit.`;
  if (c.includes('prediction')) return `Each week, place one small position on a different market.`;
  if (c.includes('rwa') || c.includes('basis')) return `Each week, top up the position by $25, on the same wallet.`;
  return `Each week, make one qualifying action on ${chain}, such as a deposit, a swap, a vote or a claim.`;
}

/**
 * A protocol's farm plan: seven steps, eight when it runs on more than one chain. Every step
 * names what to do, what it costs and how long it takes, and every figure comes from the
 * protocol's own record (category, chains, TVL, age), never from a hand-written list of names.
 * Gas is stated in dollars and, where the chain's fee is small enough to name, in the native
 * token too, so a farmer can budget in the token they hold.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const gas = gasFor(chain);
  const wallet = walletFor(chain);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const action = actionFor(p, capital, chain);
  const steps: FarmStep[] = [
    {
      text: `Open ${wallet} on ${chain} that holds only the funds you plan to farm, write its seed phrase on paper offline, and check the address on the chain's own block explorer before you send anything to it.`,
      cost: `${gas} for the first transaction`,
      time: '10 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital plus ${gas}`,
      time: '15 minutes to set up',
    },
    {
      text: secondActionFor(p, chain),
      cost: `${gas}`,
      time: '10 minutes',
    },
    {
      text: weeklyFor(p, chain),
      cost: `${gas} a week`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot; a younger protocol gets a longer window because its qualifying period is still being set.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Open ${p.name}'s own points or rewards page from its official site and check the position is counted; claim only from the link it publishes, never from a message, a search ad or a DM, and never pay anyone to claim for you.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction hash in a farm log, and plan the exit now: withdrawing costs ${gas} and the position may take a day to unwind, so do not leave the exit to the last hour.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
  if (p.chains.length > 1) {
    const second = p.chains[1]!;
    steps.splice(4, 0, {
      text: `Repeat the same deposit on ${second} as well, so the activity spans two chains instead of one, and keep the same wallet address on both.`,
      cost: `$${capital} of capital on the second chain, plus ${gasFor(second)}`,
      time: '15 minutes',
    });
  }
  return steps;
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js, farm plan included. */
export function radarRow(row: BoardRow, watchlist: boolean): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    category_multiple: row.model.category_multiple,
    category_live_count: row.model.category_live_count,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    watchlist,
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const calibration = calibrateMultiples(snapshot, model);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const roundedMultiples: Record<string, number> = {};
  for (const [key, value] of Object.entries(calibration.byCategory)) roundedMultiples[key] = round4(value);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    global_multiple: round4(calibration.global),
    category_multiples: roundedMultiples,
    category_live_counts: calibration.liveCounts,
    rows: board.map((r) => radarRow(r, snapshot.watchlist.includes(r.slug))),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 100_000_000_000_000) {
      return `${r.slug} has implied value ${r.implied_value_usd}`;
    }
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
