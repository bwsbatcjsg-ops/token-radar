// The token radar's model, radar-3: one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and adds
// pre-token protocols below the watchlist floor: the early rows the radar exists to find. A protocol
// is pre-token when its index entry records no token (no market cap, no CoinGecko id, no symbol);
// the snapshot's live-token protocols are kept apart and shown as the market's own values, never
// mixed into the ranked board. Say a protocol "records no token", never that it "has no token":
// the snapshot is DefiLlama's record, not proof.
//
// Implied value follows only from the snapshot's own figures, never from a hardcoded list of names:
//
//   tvl_base     = TVL_SCALE x (tvl_usd / 1,000,000) ^ 0.22
//                  TVL is hard log-compressed: a protocol with 55x the TVL is worth only about
//                  2.4x as much. A token's implied value saturates fast, so the board is not a
//                  TVL ranking: the top of the board is decided by the other four factors.
//   growth       = clamp(change_7d, -30, +12) per cent; the +4,448% outlier earns at most the
//                  +12% bonus, the same as any weekly print above +12%.
//   growthMult   = max(0.30, 1 + growth x 0.04 when growth is up, 1 + growth x 0.06 when it is
//                  down): a falling TVL punishes 1.5x more than a rising one rewards, and a fall
//                  past about -12% earns no less than 0.30x. Downside matters when you farm: a
//                  protocol bleeding TVL is bleeding the users a token would reward.
//   maturity     = 0.45 + 0.55 x (1 - exp(-age_days / 400))
//                  Age raises value to a peak near two and a half years: a protocol that has run
//                  that long with no token has a record worth pricing. Past 900 days the curve
//                  bends down again, up to 30% off: a protocol that old with no token is also a
//                  protocol that never got around to launching one.
//   chainMult    = 1 + 0.03 x min(chains - 1, 4): breadth is a small factor, never the story.
//   precedent    = 0.92 + 0.16 x (the share of this category's snapshot protocols that record a
//                  token): categories where tokens usually launch are worth a little more. The
//                  share is computed from this snapshot, per category; a category with fewer than
//                  five protocols uses the snapshot's overall share.
//   implied      = max(1, round(tvl_base x growthMult x maturity x chainMult x precedent))
//
// Every row also carries a radar score, 0-100, from the log of its implied value against the
// board's own range, and a label: STRONG (80+), WATCH (60+), EARLY (40+) or LONG SHOT. The
// score is a stamp on the row, not a second ranking: the board is ordered by implied value.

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

/** The model's constants, as the dashboard states them and the sandbox may change them. */
export interface ModelConstants {
  tvl_scale: number;
  tvl_exponent: number;
  growth_floor: number;
  growth_cap: number;
  growth_up: number;
  growth_down: number;
  /** The lowest the growth multiplier may go: a fall past about -12% earns no less than this. */
  growth_min: number;
  maturity_floor: number;
  maturity_half_life_days: number;
  old_age_start_days: number;
  old_age_max_discount: number;
  old_age_span_days: number;
  unknown_age_days: number;
  chain_step: number;
  chain_max_extra: number;
  precedent_floor: number;
  precedent_span: number;
  precedent_min_category: number;
}

export const MODEL: ModelConstants = {
  tvl_scale: 30_000_000,
  tvl_exponent: 0.22,
  growth_floor: -30,
  growth_cap: 12,
  growth_up: 0.04,
  growth_down: 0.06,
  growth_min: 0.3,
  maturity_floor: 0.45,
  maturity_half_life_days: 400,
  old_age_start_days: 900,
  old_age_max_discount: 0.3,
  old_age_span_days: 945,
  unknown_age_days: 365,
  chain_step: 0.03,
  chain_max_extra: 4,
  precedent_floor: 0.92,
  precedent_span: 0.16,
  precedent_min_category: 5,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-3';

/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 160;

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
  radar_score: number;
  radar_label: 'STRONG' | 'WATCH' | 'EARLY' | 'LONG SHOT';
  model: {
    tvl_base_usd: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    chain_multiplier: number;
    precedent_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with farm plans generated in the page. */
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
  radar_score: number;
  radar_label: 'STRONG' | 'WATCH' | 'EARLY' | 'LONG SHOT';
  tvl_base_usd: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  chain_multiplier: number;
  precedent_multiplier: number;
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

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  /** The watchlist slugs themselves: the chip filter and the detail view need them in the page. */
  watchlist: string[];
  board_size: number;
  early_size: number;
  live_size: number;
  median_tvl_usd: number;
  median_growth_pct: number | null;
  chain_count: number;
  /** The category precedent shares the model uses, per category; '' is the snapshot's overall share. */
  precedent: Record<string, number>;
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

/**
 * The share of a category's snapshot protocols that record a token, per category, from this
 * snapshot alone. A category with fewer than `min` protocols, and a null category, use the
 * snapshot's overall share. The map's keys are the categories exactly as the snapshot writes
 * them; the empty key '' is the overall share.
 */
export function precedentMap(protocols: SnapshotProtocol[], min: number): Map<string, number> {
  const byCat = new Map<string, { live: number; total: number }>();
  const all = { live: 0, total: 0 };
  for (const p of protocols) {
    const key = p.category ?? '';
    const slot = byCat.get(key) ?? { live: 0, total: 0 };
    slot.total++;
    if (!isPreToken(p)) slot.live++;
    byCat.set(key, slot);
    all.total++;
    if (!isPreToken(p)) all.live++;
  }
  const overall = all.total > 0 ? all.live / all.total : 0.5;
  const out = new Map<string, number>();
  out.set('', overall);
  for (const [key, slot] of byCat) {
    out.set(key, slot.total >= min ? slot.live / slot.total : overall);
  }
  return out;
}

/** The three multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  precedent: Map<string, number>,
): {
  implied: number;
  tvlBase: number;
  growthPct: number;
  growthMult: number;
  maturityMult: number;
  chainMult: number;
  precedentMult: number;
  age: number | null;
} {
  const age = ageDays(asOf, protocol.listed_at);
  const tvlBase = model.tvl_scale * Math.pow(Math.max(0, protocol.tvl_usd) / 1_000_000, model.tvl_exponent);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = Math.max(
    model.growth_min,
    growthPct >= 0 ? 1 + growthPct * model.growth_up : 1 + growthPct * model.growth_down,
  );
  const ageForModel = age ?? model.unknown_age_days;
  let maturityMult = model.maturity_floor + (1 - model.maturity_floor) * (1 - Math.exp(-Math.max(0, ageForModel) / model.maturity_half_life_days));
  if (ageForModel > model.old_age_start_days) {
    const past = Math.min(1, (ageForModel - model.old_age_start_days) / model.old_age_span_days);
    maturityMult *= 1 - model.old_age_max_discount * past;
  }
  const chainMult = 1 + model.chain_step * Math.min(Math.max(protocol.chains.length - 1, 0), model.chain_max_extra);
  const share = precedent.get(protocol.category ?? '') ?? precedent.get('') ?? 0.5;
  const precedentMult = model.precedent_floor + model.precedent_span * share;
  const implied = Math.max(1, Math.round(tvlBase * growthMult * maturityMult * chainMult * precedentMult));
  return { implied, tvlBase: Math.round(tvlBase), growthPct, growthMult, maturityMult, chainMult, precedentMult, age };
}

/** The radar score: the log of the implied value against the board's own range, 0 to 100. */
export function radarScore(implied: number, minImplied: number, maxImplied: number): number {
  if (maxImplied <= minImplied) return 100;
  const span = Math.log(maxImplied) - Math.log(Math.max(1, minImplied));
  if (span <= 0) return 100;
  return Math.max(0, Math.min(100, Math.round((100 * (Math.log(Math.max(1, implied)) - Math.log(Math.max(1, minImplied)))) / span)));
}

/** The stamp a radar score earns. */
export function radarLabel(score: number): 'STRONG' | 'WATCH' | 'EARLY' | 'LONG SHOT' {
  if (score >= 80) return 'STRONG';
  if (score >= 60) return 'WATCH';
  if (score >= 40) return 'EARLY';
  return 'LONG SHOT';
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The median of a sorted number list, or null when it is empty. */
function medianOf(sorted: number[]): number | null {
  if (sorted.length === 0) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const precedent = precedentMap(snapshot.protocols, model.precedent_min_category);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot, but the
  // board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: pre-token protocols below the watchlist floor, by TVL, capped. Never a replacement
  // for a watchlist row: a chosen protocol stays chosen.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, model, precedent);
    return { p, ...v };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  const minImplied = scored.length > 0 ? scored[scored.length - 1]!.implied : 1;
  const maxImplied = scored.length > 0 ? scored[0]!.implied : 1;
  return scored.map((s, i) => {
    const score = radarScore(s.implied, minImplied, maxImplied);
    return {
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
      token_status: 'pre-token' as const,
      age_days: s.age,
      implied_value_usd: s.implied,
      radar_score: score,
      radar_label: radarLabel(score),
      model: {
        tvl_base_usd: s.tvlBase,
        growth_pct: s.growthPct,
        growth_multiplier: round4(s.growthMult),
        maturity_multiplier: round4(s.maturityMult),
        chain_multiplier: round4(s.chainMult),
        precedent_multiplier: round4(s.precedentMult),
        age_days: s.age,
      },
      farm_steps: farmSteps(s.p, s.age).map(stepText),
    };
  });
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

/** What one transaction costs on a chain, as an estimate: gas is not in the snapshot. */
function gasOn(chain: string): string {
  const c = chain.toLowerCase();
  if (c.includes('solana')) return 'about $0.01 of gas';
  if (c.includes('ethereum')) return 'about $8 of gas';
  if (c.includes('bitcoin')) return 'about $2 of network fees';
  if (c.includes('tron')) return 'about $1 of energy';
  if (c.includes('binance') || c.includes('bnb')) return 'about $0.30 of gas';
  if (c.includes('base') || c.includes('arbitrum') || c.includes('optimism') || c.includes('polygon') || c.includes('blast') || c.includes('linea') || c.includes('scroll') || c.includes('zksync') || c.includes('mode') || c.includes('ink') || c.includes('unichain')) return 'about $0.50 of gas';
  return 'about $1 of gas';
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

/** The category's one action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral') || c.includes('money market')) return `Supply $${capital} of USDC to ${name} on ${chain} as collateral and borrow a small amount against it, then repay.`;
  if (c.includes('dex') || c.includes('exchange')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('yield') || c.includes('leveraged farm') || c.includes('vault')) return `Deposit $${capital} into ${name}'s highest-TVL vault on ${chain} and keep the shares.`;
  if (c.includes('bridge') || c.includes('cross chain')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt token.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options') || c.includes('synthetic')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedged position.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('onchain capital')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold it.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  if (c.includes('aggregator')) return `Route one $${capital} swap through ${name} on ${chain} and keep the receipt.`;
  if (c.includes('launchpad')) return `Commit $${capital} of USDC to ${name}'s next sale on ${chain} and hold the allocation.`;
  if (c.includes('gaming') || c.includes('nft')) return `Spend $${capital} inside ${name} on ${chain} on its main in-app action and keep the asset.`;
  if (c.includes('privacy')) return `Deposit $${capital} through ${name}'s private pool on ${chain} and keep the note.`;
  if (c.includes('oracle')) return `Use $${capital} of ${name}'s feed on ${chain} in one transaction your wallet signs.`;
  if (c.includes('payment')) return `Pay $${capital} through ${name} on ${chain} and keep the receipt.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** The category's weekly action: what "stay active" means for this kind of protocol. */
function weeklyFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('dex') || c.includes('exchange') || c.includes('aggregator')) return `Swap a small amount, about $${Math.max(5, Math.round(capital / 10))}, through ${name} on ${chain} once a week.`;
  if (c.includes('lend') || c.includes('cdp') || c.includes('money market')) return `Adjust the position once a week: add or remove a little collateral, or borrow and repay a small amount on ${name}.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options') || c.includes('synthetic')) return `Close and reopen one small hedged position on ${name} once a week.`;
  if (c.includes('bridge') || c.includes('cross chain')) return `Bridge a small amount, about $${Math.max(5, Math.round(capital / 10))}, through ${name} once a week, alternating direction.`;
  if (c.includes('staking') || c.includes('restak')) return `Claim any staking rewards on ${name} once a week and restake them.`;
  if (c.includes('prediction')) return `Place one small market position on ${name} once a week.`;
  if (c.includes('gaming') || c.includes('nft')) return `Use ${name} on ${chain} once a week, one in-app action with a small amount.`;
  return `Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote on ${name}.`;
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time. The plan is derived from
 * the protocol's own record (category, chains, TVL, age), never from a hand-written list of names.
 * Gas figures are estimates: the snapshot carries no gas data. The snapshot also carries no points
 * program, so no step invents one: step five says so plainly.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = gasOn(chain);
  const action = actionFor(p, capital, chain);
  const weekly = weeklyFor(p, capital, chain);
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: `${gas} for the first transaction (estimate)`,
      time: '5 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital and ${gas}`,
      time: '15 minutes to set up',
    },
    {
      text: weekly,
      cost: `${gas} a week (estimate)`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `The snapshot carries no points program for this protocol, so do not trust any airdrop list. Check the protocol's own site for a rewards page it publishes itself, and never pay to claim.`,
      cost: 'no fee to check',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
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

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: BoardRow): RadarRow {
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
    radar_score: row.radar_score,
    radar_label: row.radar_label,
    tvl_base_usd: row.model.tvl_base_usd,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    chain_multiplier: row.model.chain_multiplier,
    precedent_multiplier: row.model.precedent_multiplier,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const pre = snapshot.protocols.filter(isPreToken);
  const tvls = pre.map((p) => p.tvl_usd).sort((a, b) => a - b);
  const growths = pre.map((p) => p.change_7d).filter((g): g is number => typeof g === 'number').sort((a, b) => a - b);
  const chainSet = new Set<string>();
  for (const p of snapshot.protocols) for (const c of p.chains) chainSet.add(c);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    watchlist: snapshot.watchlist,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    median_tvl_usd: medianOf(tvls) ?? 0,
    median_growth_pct: medianOf(growths),
    chain_count: chainSet.size,
    precedent: Object.fromEntries(precedentMap(snapshot.protocols, model.precedent_min_category)),
    rows: board.map(radarRow),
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
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
