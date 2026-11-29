// Token Radar's scope dashboard, radar-3. It reads window.RADAR (written beside dashboard/ by
// main.ts) and renders the ranked board, a filterable table, a per-protocol detail drawer with the
// model's own inputs and the protocol's farm plan. No network: every byte it shows is in data.js.
//
// The model, radar-3, in one function: the page recomputes a row from the snapshot figures and
// checks the number board.json carries, so the page's code and the board's data are visibly the
// same arithmetic. TVL is hard log-compressed (55x the TVL is worth only about 2.4x), growth
// punishes falls 1.5x more than it rewards rises and is capped at +12% with a 0.30x floor, age
// peaks near two and a half years then bends down for protocols that never launch, chain breadth
// is a small factor, and the category precedent is the share of that category's snapshot protocols
// that record a token. No protocol name is special-cased, and no row is hand-picked.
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

  // radar-3, exactly as lib/model.ts scores it: tvl_base x growth x maturity x chains x precedent.
  function impliedOf(row, model) {
    var m = model;
    var tvlBase = m.tvl_scale * Math.pow(Math.max(0, row.tvl_usd) / 1e6, m.tvl_exponent);
    var growth = Math.min(m.growth_cap, Math.max(m.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = Math.max(m.growth_min, growth >= 0 ? 1 + growth * m.growth_up : 1 + growth * m.growth_down);
    var age = row.age_days === null || row.age_days === undefined ? m.unknown_age_days : row.age_days;
    var maturity = m.maturity_floor + (1 - m.maturity_floor) * (1 - Math.exp(-Math.max(0, age) / m.maturity_half_life_days));
    if (age > m.old_age_start_days) maturity *= 1 - m.old_age_max_discount * Math.min(1, (age - m.old_age_start_days) / m.old_age_span_days);
    var chains = row.chains ? row.chains.length : 0;
    var chainMult = 1 + m.chain_step * Math.min(Math.max(chains - 1, 0), m.chain_max_extra);
    var share = DATA.precedent && DATA.precedent[row.category || ''] !== undefined ? DATA.precedent[row.category || ''] : (DATA.precedent ? DATA.precedent[''] : 0.5);
    if (share === undefined || share === null) share = 0.5;
    var precedentMult = m.precedent_floor + m.precedent_span * share;
    var implied = Math.max(1, Math.round(tvlBase * growthMult * maturity * chainMult * precedentMult));
    return { implied: implied, tvlBase: Math.round(tvlBase), growth: growth, growthMult: growthMult, maturity: maturity, chainMult: chainMult, precedentMult: precedentMult, share: share, age: age };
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
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var gas = gasOn(chain);
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: gas + ' for the first transaction (estimate)', time: '5 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and ' + gas, time: '15 minutes to set up' },
      { text: weeklyFor(p, capital, chain), cost: gas + ' a week (estimate)', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: 'The snapshot carries no points program for this protocol, so do not trust any airdrop list. Check the protocol\'s own site for a rewards page it publishes itself, and never pay to claim.', cost: 'no fee to check', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost: 'nothing but the log', time: '5 minutes' }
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
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', null, 'The watchlist is the floor: every protocol with at least ', el('b', { text: '$' + Math.round(DATA.floor_usd / 1e6) + 'M' }), ' of TVL that ', el('b', { text: 'records no token' }), '. The early radar adds ' + DATA.early_size + ' pre-token protocols below that floor. Implied value is a model, not a promise — and "records no token" is what the snapshot says, never proof a protocol has none.')
      ),
      el('div', { class: 'stats' },
        el('div', { class: 'stat' }, el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size }), el('span', { text: 'Watchlist covered' })),
        el('div', { class: 'stat' }, el('b', { text: String(DATA.board_size) }), el('span', { text: 'Pre-token rows scored' })),
        el('div', { class: 'stat' }, el('b', { text: String(DATA.early_size) }), el('span', { text: 'Early rows below the floor' })),
        el('div', { class: 'stat' }, el('b', { text: fmtUsd(DATA.median_tvl_usd) }), el('span', { text: 'Median pre-token TVL' })),
        el('div', { class: 'stat' }, el('b', { text: fmtPct(DATA.median_growth_pct) }), el('span', { text: 'Median 7-day growth' })),
        el('div', { class: 'stat' }, el('b', { text: String(DATA.chain_count) }), el('span', { text: 'Chains tracked' }))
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
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', null, el('span', { class: 'status', text: 'no token' }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its model breakdown and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('score', 'Radar'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Implied value'),
            el('th', { scope: 'col', text: 'Token' })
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
    var m = DATA.model;
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed — model ' + DATA.model_version }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked. Implied value is an estimate, not a price.' }),
      el('div', { class: 'formula' },
        'implied = round( ', el('b', { text: 'tvl_base' }), ' x ', el('b', { text: 'growth' }), ' x ', el('b', { text: 'maturity' }), ' x ', el('b', { text: 'chains' }), ' x ', el('b', { text: 'precedent' }), ' )',
        el('br'),
        'tvl_base = $' + m.tvl_scale.toLocaleString('en-US') + ' x (tvl_usd / $1M) ^ ' + m.tvl_exponent + '   ·   growth = max(' + m.growth_min + ', 1 + clamp(7d, ' + m.growth_floor + ', ' + m.growth_cap + ') x ' + m.growth_up + ' up / ' + m.growth_down + ' down)',
        el('br'),
        'maturity = ' + m.maturity_floor + ' + ' + Math.round((1 - m.maturity_floor) * 100) / 100 + ' x (1 - e^(-age / ' + m.maturity_half_life_days + 'd)), -' + Math.round(m.old_age_max_discount * 100) + '% past ' + m.old_age_start_days + 'd   ·   chains = 1 + ' + m.chain_step + ' per extra chain (max ' + m.chain_max_extra + ')   ·   precedent = ' + m.precedent_floor + ' + ' + m.precedent_span + ' x category token share'
      ),
      el('ul', null,
        el('li', null, el('b', { text: 'TVL is log-compressed. ' }), 'A protocol with 55x the TVL is worth only about 2.4x as much: a token\'s implied value saturates fast, so this board is not a TVL ranking — the top is decided by the other four factors.'),
        el('li', null, el('b', { text: 'Falls punish more than rises reward. ' }), 'A 7-day fall is weighted 1.5x a rise of the same size, any print above +12% — the +4,448% outlier included — earns at most the +12% bonus, and a fall past -12% is floored at 0.30x: downside matters when you farm.'),
        el('li', null, el('b', { text: 'Age peaks, then bends down. ' }), 'Value rises with age to a peak near two and a half years, then a protocol that old with no token is also one that never got around to launching — up to 30% off past 900 days.'),
        el('li', null, el('b', { text: 'Precedent is the category\'s own record. ' }), 'The share of a category\'s snapshot protocols that already record a token, computed from this snapshot — categories where tokens usually launch are worth a little more.'),
        el('li', null, el('b', { text: 'The radar score is a stamp, not a second ranking. ' }), '0–100 from the log of implied value against the board\'s own range: STRONG 80+, WATCH 60+, EARLY 40+, LONG SHOT below.')
      )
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
    var v = impliedOf(row, DATA.model);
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
      el('h3', { text: 'Radar verdict' }),
      el('div', null, el('span', { class: stampClass(row.radar_label), text: row.radar_label + ' ' + row.radar_score }), el('span', { class: 'sub', text: '  score ' + row.radar_score + ' of 100, from the log of implied value against this board\'s range' }))
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value, recomputed' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL base (' + fmtUsd(row.tvl_usd) + ' ^ ' + DATA.model.tvl_exponent + ')' }), el('b', { class: 'num', text: fmtUsd(v.tvlBase) })),
        el('div', null, el('span', { text: 'Seven-day growth ' + fmtPct(row.change_7d) }), el('b', { class: 'num', text: 'x' + round4(v.growthMult) })),
        el('div', null, el('span', { text: 'Maturity (' + fmtAge(v.age) + ' with no token)' }), el('b', { class: 'num', text: 'x' + round4(v.maturity) })),
        el('div', null, el('span', { text: 'Chain breadth (' + (row.chains ? row.chains.length : 0) + ' chains)' }), el('b', { class: 'num', text: 'x' + round4(v.chainMult) })),
        el('div', null, el('span', { text: 'Category precedent (' + Math.round(v.share * 100) + '% of ' + (row.category || 'uncategorised') + ' record a token)' }), el('b', { class: 'num', text: 'x' + round4(v.precedentMult) })),
        el('div', { class: 'total' }, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(v.implied) }))
      ),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ' — the same function scores every protocol. Recomputed here as ' + fmtUsd(v.implied) + (v.implied === row.implied_value_usd ? ', the number board.json carries.' : ', not the number board.json carries.') + ' An estimate, not a price.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      })),
      el('div', { class: 'note', text: 'Gas figures are estimates — the snapshot carries no gas data and no points program.' })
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
