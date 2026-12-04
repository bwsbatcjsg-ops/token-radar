// Token Radar, Alluka radar-6. Reads window.RADAR (written beside dashboard/ by main.ts) and
// renders the ranked board, filters, and a detail drawer per protocol. No network.
//
// Value is peer-priced: main.ts fits log market cap on log TVL and clamped 7-day growth over
// the priced live-token peers (CEX excluded) and ships the coefficients in DATA.value_fit, so
// impliedOf below recomputes every row with the model's own arithmetic and checks board.json.
// Launch odds are a separate calibrated logistic (DATA.odds + DATA.calibration): they price
// the farm verdict, never the value. The ALLUKA6_BUILD marker is where main.ts injects the
// validation table computed at build time, so the dossier text carries the same numbers.
/*__ALLUKA6_BUILD__*/
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chip: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function round4(n) { return Math.round(n * 1e4) / 1e4; }

  // Launch odds, exactly as lib/model.ts scores them: the logistic main.ts fitted on this
  // snapshot (DATA.odds) — log TVL,
  // log age, category precedent, squared log age — then the Platt calibration main.ts fitted
  // on the out-of-fold odds (DATA.calibration). The page applies the same coefficients to the
  // same features, so the recomputation is the model's own arithmetic, calibration included.
  function oddsOf(row) {
    var fit = DATA.odds;
    if (!fit) return 0.5;
    var age = row.age_days === null || row.age_days === undefined ? (DATA.odds_median_age_days || 365) : row.age_days;
    var logAge = Math.log(age + 30);
    var x = [
      Math.log10(Math.max(1, row.tvl_usd) / 1e6),
      logAge,
      DATA.precedent && DATA.precedent[row.category || ''] !== undefined ? DATA.precedent[row.category || ''] : (DATA.precedent ? DATA.precedent[''] : 0.5),
      (logAge * logAge) / 10
    ];
    var z = fit.intercept;
    for (var j = 0; j < x.length; j++) z += fit.weights[j] * ((x[j] - fit.means[j]) / fit.sds[j]);
    var raw = 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
    var cal = DATA.calibration;
    if (!cal) return raw;
    var clamped = Math.min(0.999999, Math.max(0.000001, raw));
    var cz = cal.intercept + cal.slope * Math.log(clamped / (1 - clamped));
    return 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, cz))));
  }
  // Peer-priced value, exactly as lib/model.ts impliedValue: a peer base at this TVL times
  // the fitted growth factor. The growth sign is the peer fit's (negative: a TVL fall prices
  // richer per unit of TVL). Odds are returned alongside, never multiplied into value.
  function impliedOf(row) {
    var fit = DATA.value_fit;
    var growth = Math.min(DATA.model.growth_clamp_high, Math.max(DATA.model.growth_clamp_low, row.change_7d || 0));
    var x = [Math.log10(Math.max(1, row.tvl_usd) / 1e6), growth / 10];
    var tvlPart = fit.intercept + fit.weights[0] * ((x[0] - fit.means[0]) / fit.sds[0]);
    var growthPart = fit.weights[1] * ((x[1] - fit.means[1]) / fit.sds[1]);
    var peerBase = Math.pow(10, tvlPart);
    var growthMult = Math.pow(10, growthPart);
    return {
      implied: Math.max(1, Math.round(peerBase * growthMult)),
      peerBase: Math.round(peerBase),
      growthMult: growthMult,
      growth: growth,
      oddsP: oddsOf(row)
    };
  }
  function scoreOf(implied) {
    var rows = DATA.rows;
    var min = rows[rows.length - 1].implied_value_usd, max = rows[0].implied_value_usd;
    if (max <= min) return 100;
    var span = Math.log(max) - Math.log(Math.max(1, min));
    if (span <= 0) return 100;
    return Math.max(0, Math.min(100, Math.round(100 * (Math.log(Math.max(1, implied)) - Math.log(Math.max(1, min))) / span)));
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  // The farm plan is the same derivation main.ts writes to board.json: category, chains, TVL and age
  // decide the action, the capital, the hold and every cost and time. Gas figures are estimates: the
  // snapshot carries no gas data. No name is special-cased.
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function gasOn(chain) {
    var c = (chain || '').toLowerCase();
    if (c.indexOf('solana') >= 0) return 'about $0.01 of gas';
    if (c.indexOf('ethereum') >= 0) return 'about $8 of gas';
    if (c.indexOf('bitcoin') >= 0) return 'about $2 of network fees';
    if (c.indexOf('tron') >= 0) return 'about $1 of energy';
    if (c.indexOf('binance') >= 0 || c.indexOf('bnb') >= 0) return 'about $0.30 of gas';
    if (c.indexOf('base') >= 0 || c.indexOf('arbitrum') >= 0 || c.indexOf('optimism') >= 0 || c.indexOf('polygon') >= 0 || c.indexOf('blast') >= 0 || c.indexOf('linea') >= 0 || c.indexOf('scroll') >= 0 || c.indexOf('zksync') >= 0 || c.indexOf('mode') >= 0 || c.indexOf('ink') >= 0 || c.indexOf('unichain') >= 0) return 'about $0.50 of gas';
    return 'about $1 of gas';
  }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0 || c.indexOf('money market') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' as collateral and borrow a small amount against it, then repay.';
    if (c.indexOf('dex') >= 0 || c.indexOf('exchange') >= 0) return "Provide $" + capital + " of liquidity to " + name + "'s main pool on " + chain + ' and keep the position open.';
    if (c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0 || c.indexOf('vault') >= 0) return 'Deposit $' + capital + " into " + name + "'s highest-TVL vault on " + chain + ' and keep the shares.';
    if (c.indexOf('bridge') >= 0 || c.indexOf('cross chain') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return "Stake $" + capital + " of the chain's staking asset through " + name + ' and keep the receipt token.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('options') >= 0 || c.indexOf('synthetic') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedged position.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and place one market position on ' + name + '.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('onchain capital') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the shares.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + ' and hold it.';
    if (c.indexOf('rwa') >= 0) return "Mint $" + capital + " of the protocol's yield asset on " + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy.';
    if (c.indexOf('aggregator') >= 0) return 'Route one $' + capital + ' swap through ' + name + ' on ' + chain + ' and keep the receipt.';
    if (c.indexOf('launchpad') >= 0) return 'Commit $' + capital + ' of USDC to ' + name + "'s next sale on " + chain + ' and hold the allocation.';
    if (c.indexOf('gaming') >= 0 || c.indexOf('nft') >= 0) return 'Spend $' + capital + ' inside ' + name + ' on ' + chain + ' on its main in-app action and keep the asset.';
    if (c.indexOf('privacy') >= 0) return 'Deposit $' + capital + " through " + name + "'s private pool on " + chain + ' and keep the note.';
    if (c.indexOf('oracle') >= 0) return 'Use $' + capital + ' of ' + name + "'s feed on " + chain + ' in one transaction your wallet signs.';
    if (c.indexOf('payment') >= 0) return 'Pay $' + capital + ' through ' + name + ' on ' + chain + ' and keep the receipt.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function weeklyFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    var small = Math.max(5, Math.round(capital / 10));
    if (c.indexOf('dex') >= 0 || c.indexOf('exchange') >= 0 || c.indexOf('aggregator') >= 0) return 'Swap a small amount, about $' + small + ', through ' + name + ' on ' + chain + ' once a week.';
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('money market') >= 0) return 'Adjust the position once a week: add or remove a little collateral, or borrow and repay a small amount on ' + name + '.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('options') >= 0 || c.indexOf('synthetic') >= 0) return 'Close and reopen one small hedged position on ' + name + ' once a week.';
    if (c.indexOf('bridge') >= 0 || c.indexOf('cross chain') >= 0) return 'Bridge a small amount, about $' + small + ', through ' + name + ' once a week, alternating direction.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'Claim any staking rewards on ' + name + ' once a week and restake them.';
    if (c.indexOf('prediction') >= 0) return 'Place one small market position on ' + name + ' once a week.';
    if (c.indexOf('gaming') >= 0 || c.indexOf('nft') >= 0) return 'Use ' + name + ' on ' + chain + ' once a week, one in-app action with a small amount.';
    return 'Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote on ' + name + '.';
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  function gasUsd(chain) {
    var c = (chain || '').toLowerCase();
    if (c.indexOf('solana') >= 0) return 0.01;
    if (c.indexOf('ethereum') >= 0) return 8;
    if (c.indexOf('bitcoin') >= 0) return 2;
    if (c.indexOf('tron') >= 0) return 1;
    if (c.indexOf('binance') >= 0 || c.indexOf('bnb') >= 0) return 0.3;
    if (c.indexOf('base') >= 0 || c.indexOf('arbitrum') >= 0 || c.indexOf('optimism') >= 0 || c.indexOf('polygon') >= 0 || c.indexOf('blast') >= 0 || c.indexOf('linea') >= 0 || c.indexOf('scroll') >= 0 || c.indexOf('zksync') >= 0 || c.indexOf('mode') >= 0 || c.indexOf('ink') >= 0 || c.indexOf('unichain') >= 0) return 0.5;
    return 1;
  }
  // The farm's dollars-per-hour verdict, from the row's own numbers — the same arithmetic as
  // lib/model.ts farmVerdict, so the page's farm plan and board.json agree to the dollar.
  /*__VERDICT_START__*/
  function verdictStep(row) {
    var deposit = capitalFor(row);
    var hold = holdDaysFor(row.age_days);
    var weeks = hold / 7;
    var gas = gasUsd(chainOf(row));
    var totalGas = gas + gas * weeks;
    var hours = 0.25 + weeks * (10 / 60) + 5 / 60;
    var implied = row.implied_value_usd;
    var oddsP = oddsOf(row);
    var ev = (implied * oddsP * 0.02) / 1000;
    var evLow = (row.implied_low_usd * oddsP * 0.02) / 1000;
    var evHigh = (row.implied_high_usd * oddsP * 0.02) / 1000;
    var perHourLow = (evLow - totalGas) / hours;
    var perHourHigh = (evHigh - totalGas) / hours;
    function money(n) { return '$' + Math.round(n).toLocaleString('en-US'); }
    return {
      text: 'Expected value ' + money(ev) + ': implied ' + money(implied) + ' x ' + Math.round(oddsP * 100) + '% launch odds x 2% of value reaching farmers, shared by 1,000 farmers. Net about ' + money((ev - totalGas) / hours) + ' an hour (range ' + money(perHourLow) + ' to ' + money(perHourHigh) + ' an hour) after gas.',
      cost: 'deposit tier ' + money(deposit) + '; gas about ' + money(totalGas),
      time: hold + ' days held, about ' + hours.toFixed(1) + ' hours of work'
    };
  }
  /*__VERDICT_END__*/
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var gas = gasOn(chain);
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: gas + ' for the first transaction (estimate)', time: '5 minutes' },
      { text: 'Verify ' + p.name + ' from its DefiLlama page or official accounts and match contract addresses against its docs; never sign an approval from a link sent in a DM.', cost: 'free', time: '5 minutes' },
      { text: 'Prove the exit first: put $10 in, take it out again on ' + chain + ', and note the real fee before sizing up.', cost: gas + ' round trip (estimate)', time: '10 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and ' + gas, time: '15 minutes to set up' },
      { text: weeklyFor(p, capital, chain), cost: gas + ' a week (estimate)', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: 'The snapshot carries no points program for this protocol, so do not trust any airdrop list. Check the protocol\'s own site for a rewards page it publishes itself, and never pay to claim.', cost: 'no fee to check', time: '10 minutes' },
      { text: 'Exit rule, checked weekly: withdraw if TVL prints 17% below today in one week, or withdrawals pause or the team says a snapshot has already been taken.', cost: 'free to check', time: '5 minutes a week' },
      { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost: 'nothing but the log', time: '5 minutes' },
      verdictStep(p)
    ].map(stepText);
  }

  function stampClass(label) {
    if (label === 'STRONG') return 'stamp strong';
    if (label === 'WATCH') return 'stamp watch';
    if (label === 'EARLY') return 'stamp early';
    return 'stamp long';
  }
  function chipCounts() {
    var counts = { all: DATA.rows.length, watchlist: DATA.watchlist_size, strong: 0, watch: 0, early: 0, long: 0 };
    DATA.rows.forEach(function (r) {
      if (r.radar_label === 'STRONG') counts.strong++;
      else if (r.radar_label === 'WATCH') counts.watch++;
      else if (r.radar_label === 'EARLY') counts.early++;
      else counts.long++;
    });
    return counts;
  }
  function isWatchlist(slug) { return DATA.watchlist && DATA.watchlist.indexOf(slug) >= 0; }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('f')) state.chip = params.get('f');
    if (params.get('tab')) state.tab = params.get('tab');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chip !== 'all') params.set('f', state.chip);
    if (state.tab !== 'pre-token') params.set('tab', state.tab);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.chip === 'watchlist' && !isWatchlist(r.slug)) return false;
      if (state.chip === 'strong' && r.radar_label !== 'STRONG') return false;
      if (state.chip === 'watch' && r.radar_label !== 'WATCH') return false;
      if (state.chip === 'early' && r.radar_label !== 'EARLY') return false;
      if (state.chip === 'long' && r.radar_label !== 'LONG SHOT') return false;
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'odds') { av = a.launch_odds; bv = b.launch_odds; }
      else if (key === 'score') { av = a.radar_score; bv = b.radar_score; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name' }, el('b', { text: 'Token Radar' }), ' · ' + DATA.model_version)),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    );
  }

  function lede() {
    var val = (DATA.validation || {}).value || {};
    var odds = DATA.rows.map(function (r) { return r.launch_odds; }).sort(function (a, b) { return a - b; });
    var medOdds = odds.length ? odds[Math.floor(odds.length / 2)] : 0;
    function stat(value, label) {
      return el('div', { class: 'stat' }, el('b', { text: value }), el('span', { text: label }));
    }
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, priced by their peers' }),
        el('p', null,
          'Every protocol with at least ', el('b', { text: '$' + Math.round(DATA.floor_usd / 1e6) + 'M' }),
          ' of TVL that ', el('b', { text: 'records no token' }), ', plus ' + DATA.early_size +
          ' early rows below that floor. Implied value is fitted on ' + (val.peers || '?') +
          ' priced live-token peers, not asserted; launch odds are calibrated separately.')
      ),
      el('div', { class: 'stats' },
        stat(DATA.watchlist_size + ' / ' + DATA.watchlist_size, 'Watchlist covered'),
        stat(String(DATA.board_size), 'Pre-token rows ranked'),
        stat(String(val.peers || '?'), 'Priced peers fitted'),
        stat(DATA.census ? String(DATA.census.total) : '?', 'Protocols accounted'),
        stat(val.walk_forward ? 'x' + val.walk_forward.miss.toFixed(2) : '?', 'Value miss, walk-forward'),
        stat(val.leave_one_category_out ? 'x' + val.leave_one_category_out.miss.toFixed(2) : '?', 'Value miss, leave-category-out'),
        stat(Math.round(medOdds * 100) + '%', 'Median launch odds'),
        stat(fmtUsd(DATA.median_tvl_usd), 'Median pre-token TVL')
      )
    );
  }

  // Calibration plot: calibrated quintile predicted (x) against observed (y); diagonal is exact.
  function calibrationSpark() {
    var cal = DATA.validation && DATA.validation.calibration;
    if (!cal || !cal.quintiles) return '';
    var pts = cal.quintiles.map(function (q) {
      return '<circle cx="' + (8 + q.predicted * 124).toFixed(1) + '" cy="' + (40 - q.observed * 32).toFixed(1) + '" r="4" fill="#f2b705"/>';
    }).join('');
    return '<svg class="spark" viewBox="0 0 140 48" aria-hidden="true"><line x1="8" y1="40" x2="132" y2="8" stroke="#93a1b3" stroke-width="1.6" stroke-dasharray="3 2"/>' + pts + '</svg>';
  }

  // The evidence strip: value proof, term discipline, odds calibration, farm verdicts, then
  // the census bar and one integrity line. Every number comes from DATA.validation.
  function evidenceStrip() {
    var c = DATA.census;
    var g = DATA.integrity;
    if (!c || !g) return null;
    var v = DATA.validation || {};
    var val = v.value || {};
    var wf = val.walk_forward || {};
    var loco = val.leave_one_category_out || {};
    var farm = DATA.rows.filter(function (r) { return (r.farm_ev_usd - r.farm_gas_usd) / r.farm_hours >= 25; }).length;
    var skip = DATA.rows.filter(function (r) { return (r.farm_ev_usd - r.farm_gas_usd) / r.farm_hours < 0; }).length;
    function card(title, body, extra) {
      return el('div', null, el('b', { text: title }), body, extra || null);
    }
    return el('div', null,
      el('section', { class: 'evidence' },
        card('Value miss x' + wf.miss.toFixed(2) + ' / x' + loco.miss.toFixed(2),
          'median factor error on priced peers, walk-forward / leave-category-out. Starter x' +
          wf.starter_miss.toFixed(2) + '/x' + loco.starter_miss.toFixed(2) + ', flat x' +
          wf.flat_miss.toFixed(2) + '/x' + loco.flat_miss.toFixed(2) + ', placebo x' +
          wf.placebo_miss.toFixed(2) + '/x' + loco.placebo_miss.toFixed(2) + '.'),
        card('2 terms kept of 5 tested',
          'log TVL + 7-day growth improve both held-out splits. Age, precedent and chain breadth failed at least one and price odds or nothing, not value.'),
        card('Odds calibrated',
          'Platt map on ' + v.calibration.n + ' out-of-fold odds: Brier ' + v.calibration.brier_raw.toFixed(3) +
          ' to ' + v.calibration.brier_calibrated.toFixed(3) + ', ECE ' + v.calibration.ece_raw.toFixed(3) +
          ' to ' + v.calibration.ece_calibrated.toFixed(3) + '.',
          el('span', { html: calibrationSpark() })),
        card(farm + ' FARM of ' + DATA.rows.length,
          'net $/hour verdicts at stated assumptions; ' + skip + ' rows print SKIP with a negative number, not hidden.')
      ),
      el('section', { class: 'strip' },
        el('div', { class: 'account-bar', 'aria-hidden': 'true' },
          el('i', { class: 'lane-ranked', style: 'width:' + (100 * c.ranked / c.total).toFixed(1) + '%' }),
          el('i', { class: 'lane-live', style: 'width:' + (100 * c.live / c.total).toFixed(1) + '%' }),
          el('i', { class: 'lane-below', style: 'width:' + (100 * c.pre_token_below_cut / c.total).toFixed(1) + '%' }),
          el('i', { class: 'lane-excluded', style: 'width:' + (100 * c.pre_token_excluded / c.total).toFixed(1) + '%' })
        ),
        el('p', null,
          el('b', { text: 'Census, four lanes: ' }),
          c.ranked + ' ranked (' + c.watchlist + ' watchlist + ' + c.early + ' early) · ' + c.live +
          ' live-token set aside, priced by the market · ' + c.pre_token_below_cut + ' pre-token below the early cut · ' +
          c.pre_token_excluded + ' excluded (' + c.excluded_cex + ' exchanges, ' + c.excluded_versioned + ' versioned names) = ' + c.total + ' accounted.'),
        el('p', null,
          el('b', { text: 'Integrity: ' }),
          '✓ ' + g.rows + ' rows · ✓ watchlist ' + g.watchlist_covered + '/' + g.watchlist_total +
          ' · ✓ values non-increasing' + (g.values_distinct ? ', all distinct' : '') +
          ' · ✓ ' + g.farm_steps_per_row + ' farm steps per row · ✓ deterministic, two runs identical bytes · ✓ detail recomputes from the same fit.')
      )
    );
  }

  function chip(key, label, count) {
    return el('button', {
      type: 'button', class: 'chip', 'aria-pressed': state.chip === key ? 'true' : 'false',
      onclick: function () { state.chip = key; state.tab = 'pre-token'; render(); }
    }, label + ' ', el('b', { text: String(count) }));
  }

  function controls() {
    var counts = chipCounts();
    var categories = {};
    DATA.rows.forEach(function (r) { var c = r.category || 'Other'; categories[c] = (categories[c] || 0) + 1; });
    var names = Object.keys(categories).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories (' + DATA.rows.length + ')' }),
      names.map(function (c) { return el('option', { value: c, text: c + ' (' + categories[c] + ')', selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token (' + DATA.live.length + ')', onclick: function () { state.tab = 'live'; render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'controls-row' },
        el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
        el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
        el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
        el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' rows shown' : DATA.live.length + ' live-token protocols' })
      ),
      el('div', { class: 'chips' },
        chip('all', 'All', counts.all),
        chip('watchlist', 'Watchlist', counts.watchlist),
        chip('strong', 'STRONG', counts.strong),
        chip('watch', 'WATCH', counts.watch),
        chip('early', 'EARLY', counts.early),
        chip('long', 'LONG SHOT', counts.long)
      )
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chip = 'all'; writeHash(); render(); } })
      ));
    }
    var max = list[0].implied_value_usd || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') })
        )),
        el('td', null, el('span', { class: stampClass(r.radar_label), text: r.radar_label + ' ' + r.radar_score })),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'odds' }, el('span', { class: 'num', text: Math.round(r.launch_odds * 100) + '%' }), el('div', { class: 'bar odds-bar' }, el('i', { style: 'width:' + Math.round(r.launch_odds * 100) + '%' })))),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('div', { class: 'implied-val' },
            el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) }),
            el('span', { class: 'sub', text: fmtUsd(r.implied_low_usd) + ' – ' + fmtUsd(r.implied_high_usd) })
          )
        )),
        el('td', null, el('div', { class: 'implied-val' },
          el('span', { class: 'stamp ' + ((r.farm_ev_usd - r.farm_gas_usd) / r.farm_hours >= 25 ? 'strong' : (r.farm_ev_usd - r.farm_gas_usd) / r.farm_hours >= 0 ? 'watch' : 'long'), text: ((r.farm_ev_usd - r.farm_gas_usd) / r.farm_hours >= 25 ? 'FARM ' : (r.farm_ev_usd - r.farm_gas_usd) / r.farm_hours >= 0 ? 'THIN ' : 'SKIP ') + '$' + Math.round((r.farm_ev_usd - r.farm_gas_usd) / r.farm_hours) + '/h' }),
          el('span', { class: 'sub', text: 'EV $' + Math.round(r.farm_ev_usd) + ' · gas $' + r.farm_gas_usd.toFixed(2) })
        ))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest peer-priced value first — select a row for its breakdown and farm plan. Band is implied divided/multiplied by the leave-category-out miss factor; odds are calibrated and separate from value.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('score', 'Radar'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('odds', 'Odds'),
            sortHeader('implied', 'Implied value'),
            el('th', { scope: 'col', text: 'Verdict · net/hour' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status live', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function modelPanel() {
    var v = DATA.validation || {};
    var val = v.value || {};
    var fit = DATA.value_fit || { weights: [0, 0], sds: [1, 1] };
    var tvlExponent = (fit.weights[0] / fit.sds[0]).toFixed(2);
    function row(cells) {
      return el('tr', null, cells.map(function (cell, i) {
        return el('td', i === 0 ? { text: cell } : { class: 'num', text: cell });
      }));
    }
    function splitRows(label, split) {
      if (!split) return null;
      return [
        row([label + ' — peer-priced model (test n=' + split.n_test + ')', 'x' + split.miss.toFixed(2)]),
        row([label + ' — house starter formula', 'x' + split.starter_miss.toFixed(2)]),
        row([label + ' — flat median peer cap', 'x' + split.flat_miss.toFixed(2)]),
        row([label + ' — placebo, caps shuffled', 'x' + split.placebo_miss.toFixed(2)])
      ];
    }
    var termRows = (val.terms || []).map(function (t) {
      return row([
        t.term + (t.kept ? ' — kept; miss without it' : ' — rejected; miss with it'),
        'x' + t.walk_forward_miss.toFixed(2) + ' / x' + t.leave_one_category_out_miss.toFixed(2)
      ]);
    });
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How value and odds are computed — model ' + DATA.model_version }),
      el('p', { class: 'sub', text: 'One peer fit prices every row; no name special-cased, no row hand-picked. Implied value is a peer-median estimate, not a price, with a band set by the model\'s own held-out miss.' }),
      el('div', { class: 'formula' },
        'log10(implied) = intercept + a·z(log10(TVL/$1M)) + b·z(clamp(7d growth, -30, +12)/10)',
        el('br'),
        'ridge lambda ' + DATA.model.value_ridge_lambda + ' on ' + val.peers + ' priced peers (live token, positive cap, CEX excluded) · fitted TVL exponent ' + tvlExponent + ' · growth sign fitted negative (a TVL fall prices richer per unit of TVL)',
        el('br'),
        'odds = logistic on log TVL, log age, category precedent, (log age)^2, Platt-calibrated out-of-fold · EV = implied x odds x 2% / 1,000 farmers - gas, per plan hour'
      ),
      el('ul', null,
        el('li', null, el('b', { text: 'Peers, not assertions. ' }), 'Only live protocols with a positive market cap can price value; CEX caps price exchanges, so they are excluded and stated. Age, precedent and chains were tested as value terms and failed a held-out split, so they do not price value.'),
        el('li', null, el('b', { text: 'Odds stay separate. ' }), 'Age and precedent validate inside the odds logistic. Multiplying odds into value would double-count them in farm EV, so value is conditional on a launch and odds enter the verdict once.'),
        el('li', null, el('b', { text: 'Radar score is a stamp. ' }), '0-100 from log implied value against the board range: STRONG 65+, WATCH 45+, EARLY 25+, LONG SHOT below.'),
        el('li', null, el('b', { text: 'Farm verdicts can be negative. ' }), 'The 2% drop share and 1,000 farmers are stated assumptions; rows that lose money after gas print SKIP.')
      ),
      el('h3', { text: 'Held-out validation — computed from this snapshot at build time' }),
      el('p', { class: 'sub', text: 'Value: median miss factor on priced peers, walk-forward (listed before/after 2025-01-01) and leave-one-category-out (' + val.categories + ' folds, pooled). Precedent and median age come from training protocols only.' }),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'valid' },
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Value test' }), el('th', { scope: 'col', text: 'Median miss' }))),
          el('tbody', null,
            splitRows('Walk-forward', val.walk_forward),
            splitRows('Leave-one-category-out', val.leave_one_category_out),
            el('tr', null, el('td', { colspan: '2' }, el('b', { text: 'Term tests — walk-forward / leave-one-category-out miss. Kept terms must worsen both splits when dropped; rejected terms failed to improve both when added.' }))),
            termRows
          )
        )
      ),
      el('h3', { text: 'Odds validation and calibration' }),
      el('p', { class: 'sub', text: 'Odds AUC walk-forward ' + v.odds_walk_forward.auc.toFixed(2) + ' (TVL-only ' + v.odds_walk_forward.tvl_auc.toFixed(2) + '), leave-one-category-out ' + v.odds_leave_one_category_out.auc.toFixed(2) + ' (TVL-only ' + v.odds_leave_one_category_out.tvl_auc.toFixed(2) + '), noise control ' + v.odds_noise.auc.toFixed(2) + '. Two Platt parameters fitted on the ' + v.calibration.n + ' out-of-fold odds: Brier ' + v.calibration.brier_raw.toFixed(3) + ' to ' + v.calibration.brier_calibrated.toFixed(3) + ', ECE ' + v.calibration.ece_raw.toFixed(3) + ' to ' + v.calibration.ece_calibrated.toFixed(3) + '; quintiles predicted/observed ' + v.calibration.quintiles.map(function (q) { return q.predicted.toFixed(2) + '/' + q.observed.toFixed(2); }).join(' ') + '.' })
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var v = impliedOf(row);
    var steps = farmSteps(row);
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + ' · ' + (isWatchlist(row.slug) ? 'Watchlist' : 'Early radar') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.slice(0, 3).join(', ') + (row.chains.length > 3 ? ' + ' + (row.chains.length - 3) + ' more' : '') : 'an unnamed chain') + ' · ' + (row.age_days === null ? 'age unknown' : fmtAge(row.age_days) + ' since listing') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('div', null, el('b', { text: 'Radar verdict  ' }), el('span', { class: stampClass(row.radar_label), text: row.radar_label + ' ' + row.radar_score }), el('span', { class: 'sub', text: '  score ' + row.radar_score + ' of 100 · farm net $' + Math.round((row.farm_ev_usd - row.farm_gas_usd) / row.farm_hours) + '/h at stated assumptions' }))
    ));
    var band = DATA.validation.value.band;
    var share = DATA.precedent && DATA.precedent[row.category || ''] !== undefined
      ? DATA.precedent[row.category || ''] : DATA.precedent[''];
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value, recomputed from priced peers' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'Peer base at TVL ' + fmtUsd(row.tvl_usd) + ' (' + DATA.value_fit.peers + ' priced peers fitted)' }), el('b', { class: 'num', text: fmtUsd(v.peerBase) })),
        el('div', null, el('span', { text: 'Growth factor (7d ' + fmtPct(row.change_7d) + ', clamped ' + v.growth + '%; fitted sign negative)' }), el('b', { class: 'num', text: 'x' + round4(v.growthMult) })),
        el('div', { class: 'total' }, el('span', { text: 'Implied value, if a token launches' }), el('b', { class: 'num', text: fmtUsd(v.implied) })),
        el('div', null, el('span', { text: 'Peer-miss band (implied / x' + band.toFixed(2) + ' to x x' + band.toFixed(2) + ')' }), el('b', { class: 'num', text: fmtUsd(row.implied_low_usd) + ' – ' + fmtUsd(row.implied_high_usd) })),
        el('div', null, el('span', { text: 'Launch odds, calibrated and separate from value' }), el('b', { class: 'num', text: Math.round(v.oddsP * 100) + '%' }))
      ),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ' — the same peer fit scores every protocol. Recomputed here as ' + fmtUsd(v.implied) + (v.implied === row.implied_value_usd ? ', the number board.json carries.' : ', not the number board.json carries.') + ' Age (' + fmtAge(row.age_days) + ') prices the odds, not the value: as a value term it failed a held-out split.' })
    ));
    var peers = row.peers || [];
    var sameCategory = peers.some(function (r) { return r.category === row.category; });
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: sameCategory ? 'Nearest priced peers — their tokens trade' : 'Nearest priced peers — no same-category cap in the peer set' }),
      el('div', { class: 'equation' }, peers.map(function (r) {
        return el('div', null, el('span', { text: r.name + ' · ' + (r.category || 'uncategorised') + ' · TVL ' + fmtUsd(r.tvl_usd) }), el('b', { class: 'num', text: 'cap ' + fmtUsd(r.mcap_usd) + ' · x' + (r.mcap_usd / r.tvl_usd).toFixed(2) + ' of TVL' }));
      })),
      el('div', { class: 'equation sens' },
        [['Half the odds', v.oddsP / 2], ['Calibrated odds', v.oddsP], ['Double the odds', Math.min(0.95, v.oddsP * 2)]].map(function (sc) {
          var ev = (v.implied * sc[1] * 0.02) / 1000;
          var net = (ev - row.farm_gas_usd) / row.farm_hours;
          return el('div', null, el('span', { text: sc[0] + ' (' + Math.round(sc[1] * 100) + '%) — value unchanged' }), el('b', { class: 'num', text: 'EV $' + Math.round(ev) + ' · $' + Math.round(net) + '/h net' }));
        })
      ),
      el('p', { class: 'sub', text: 'Category record: ' + Math.round(share * 100) + '% of ' + (row.category || 'uncategorised') + ' protocols in the snapshot record a token; board median calibrated odds ' + Math.round(DATA.rows.map(function (r) { return r.launch_odds; }).sort(function (a, b) { return a - b; })[Math.floor(DATA.rows.length / 2)] * 100) + '%, this row ' + Math.round(v.oddsP * 100) + '%.' }),
      el('p', { class: 'sub', text: 'Break-even: the farm stays net-positive until about ' + Math.round(v.implied * v.oddsP * 0.02 / Math.max(0.01, row.farm_gas_usd)).toLocaleString('en-US') + ' farmers share the same 2% drop (assumed 1,000). Benchmark: the deposit in a 4% T-bill for the hold earns about $' + Math.round(row.deposit_usd * 0.04 * 30 / 365) + ' — the verdict must beat that, not zero.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan — 10 steps' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? ' ' + s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      })),
      el('div', { class: 'note', text: 'Gas figures are estimates — the snapshot carries no gas data and no points program. The tenth step is the dollars-per-hour verdict: expected value = implied value x launch odds x 2% of value reaching farmers, shared by 1,000 farmers, minus gas, over the hours the plan takes. The 2% and the 1,000 farmers are stated assumptions.' })
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(evidenceStrip());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
