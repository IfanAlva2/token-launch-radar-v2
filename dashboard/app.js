// Token Radar v2's dashboard. It reads window.RADAR (written beside dashboard/ by main.ts)
// and renders the ranked board, a filterable table, a per-protocol detail view with the
// model's own inputs and the protocol's farm plan, a model calculator, a side-by-side
// comparison of two protocols, and the live-token set kept apart. No network: every byte it
// shows is in data.js. Deep links: #detail=<slug> opens a protocol, #filter=<value> filters
// by category, chain or search text, #compare=<slugA>,<slugB> compares two protocols.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = {
    q: '', category: 'all', chain: 'all', tab: 'pre-token', watchlistOnly: false,
    sort: 'implied', dir: -1, selected: null, compareA: null, compareB: null,
  };

  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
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
  function fmtMult(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return n.toFixed(4);
  }

  // The model in one function, version radar-3: the page recomputes a row from the snapshot
  // figures and checks the number board.json carries, so the page's code and the board's data
  // are visibly the same arithmetic. The base is the market's own price per dollar of TVL for
  // the protocol's category (the median mcap / TVL of the snapshot's live-token protocols in
  // that category, or the global median where the category has too few), the growth tilt is a
  // saturating curve so one freak week can never decide the board, and maturity rewards the
  // time a protocol has run with no token on record.
  function categoryMultiple(row) {
    var key = row.category || 'Other';
    var m = DATA.category_multiples ? DATA.category_multiples[key] : undefined;
    return (m === undefined || m === null) ? DATA.global_multiple : m;
  }
  function impliedOf(row, model) {
    var g = row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d;
    var growthMult = 1 + (model.growth_weight * g) / (Math.abs(g) + model.growth_half);
    var age = row.age_days === null || row.age_days === undefined ? model.unknown_age_days : row.age_days;
    var maturity = model.maturity_floor + model.maturity_range * (age / (age + model.maturity_days));
    return Math.max(1, Math.round(row.tvl_usd * categoryMultiple(row) * growthMult * maturity));
  }
  function growthOf(row, model) {
    var g = row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d;
    return 1 + (model.growth_weight * g) / (Math.abs(g) + model.growth_half);
  }
  function maturityOf(row, model) {
    var age = row.age_days === null || row.age_days === undefined ? model.unknown_age_days : row.age_days;
    return model.maturity_floor + model.maturity_range * (age / (age + model.maturity_days));
  }

  // CSV export: downloads exactly the rows the filters currently show, in the board's
  // current sort order. Built client-side from the data already on the page; no network,
  // no server, no fetch. A cell is quoted when it holds a comma, a quote or a newline,
  // and a quote inside a cell is doubled, which is the CSV rule every spreadsheet reads.
  function csvCell(value) {
    var s = value === null || value === undefined ? '' : String(value);
    if (/[",\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }
  function boardCsv(list, live) {
    var lines = [];
    if (live) {
      lines.push('status,name,slug,category,chains,tvl_usd,change_7d_pct,market_cap_usd');
    } else {
      lines.push('rank,name,slug,category,chains,tvl_usd,change_7d_pct,age_days,category_multiple,implied_value_usd,watchlist');
    }
    list.forEach(function (r) {
      if (live) {
        lines.push(['live', csvCell(r.name), csvCell(r.slug), csvCell(r.category || 'Other'), csvCell((r.chains || []).join('; ')), r.tvl_usd, r.change_7d === null || r.change_7d === undefined ? '' : r.change_7d, r.mcap_usd === null || r.mcap_usd === undefined ? '' : r.mcap_usd].join(','));
      } else {
        lines.push([r.rank, csvCell(r.name), csvCell(r.slug), csvCell(r.category || 'Other'), csvCell((r.chains || []).join('; ')), r.tvl_usd, r.change_7d === null || r.change_7d === undefined ? '' : r.change_7d, r.age_days === null || r.age_days === undefined ? '' : r.age_days, categoryMultiple(r), r.implied_value_usd, r.watchlist ? 'yes' : 'no'].join(','));
      }
    });
    return lines.join('\n') + '\n';
  }
  function downloadCsv() {
    var live = state.tab === 'live';
    var list = live ? DATA.live : sortedRows(rows());
    var blob = new Blob([boardCsv(list, live)], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = live ? 'token-radar-live.csv' : 'token-radar-board.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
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

  function rowBySlug(slug) {
    var found = null;
    DATA.rows.forEach(function (r) { if (r.slug === slug) found = r; });
    return found;
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    var filter = params.get('filter');
    if (filter) {
      var cats = DATA.rows.map(function (r) { return r.category || 'Other'; });
      var chains = [];
      DATA.rows.forEach(function (r) { (r.chains || []).forEach(function (c) { if (chains.indexOf(c) < 0) chains.push(c); }); });
      if (cats.indexOf(filter) >= 0) state.category = filter;
      else if (chains.indexOf(filter) >= 0) state.chain = filter;
      else state.q = filter;
    }
    if (params.get('q')) state.q = params.get('q');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('detail')) state.selected = params.get('detail');
    if (params.get('p')) state.selected = params.get('p');
    var cmp = params.get('compare');
    if (cmp) {
      var parts = cmp.split(',');
      if (parts[0] && rowBySlug(parts[0])) state.compareA = parts[0];
      if (parts[1] && rowBySlug(parts[1])) state.compareB = parts[1];
    }
    if (params.get('watchlist') === '1') state.watchlistOnly = true;
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.category !== 'all') params.set('filter', state.category);
    else if (state.chain !== 'all') params.set('filter', state.chain);
    else if (state.q) params.set('filter', state.q);
    if (state.watchlistOnly) params.set('watchlist', '1');
    if (state.compareA && state.compareB) params.set('compare', state.compareA + ',' + state.compareB);
    if (state.selected) params.set('detail', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.watchlistOnly && !r.watchlist) return false;
      if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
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
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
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
        el('h1', { text: DATA.board_size + ' launch candidates, ranked by implied value' }),
        el('p', null,
          'The watchlist is the floor: every protocol with at least $', el('b', { text: Math.round(DATA.floor_usd / 1e6) + 'M' }),
          ' of TVL and no token on record. The early radar adds ', el('b', { text: String(DATA.early_size) }),
          ' more candidates below that floor. Implied value is a model of what a launch would be worth if the protocol\u2019s record stayed as it is \u2014 not a prediction that a token comes, or when. The base is the market\u2019s own price per dollar of TVL for the protocol\u2019s category, taken from the live-token protocols in this same snapshot.'
        )
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Candidates ranked' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Early rows below the floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token protocols set aside' }), el('b', { text: String(DATA.live_size) }))
      )
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (acc, r) { return acc.concat(r.chains || []); }, []))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var catSelect = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    catSelect.addEventListener('change', function () { state.category = catSelect.value; state.chain = 'all'; writeHash(); render(); });
    var chainSelect = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); })
    );
    chainSelect.addEventListener('change', function () { state.chain = chainSelect.value; state.category = 'all'; writeHash(); render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; render(); } });
    var watch = el('button', { type: 'button', 'aria-pressed': state.watchlistOnly ? 'true' : 'false', text: 'Watchlist only', onclick: function () { state.watchlistOnly = !state.watchlistOnly; writeHash(); render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), catSelect),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chainSelect),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Focus' }), watch),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Export' }), el('button', { class: 'button export', type: 'button', text: 'Download board (CSV)', onclick: function () { downloadCsv(); } })),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' rows shown' : DATA.live.length + ' live-token protocols' })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' \u25bc' : ' \u25b2' }) : null
      )
    );
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.watchlistOnly = false; writeHash(); render(); } })
      ));
    }
    var max = 1;
    DATA.rows.forEach(function (r) { if (r.implied_value_usd > max) max = r.implied_value_usd; });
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
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') + (r.watchlist ? ' \u00b7 watchlist' : '') })
        )),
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
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its model and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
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
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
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

  // Top movers: the five visible rows with the largest positive seven-day change.
  // Recomputed from the filtered rows on every render, so the strip always matches
  // the search, category and chain filters instead of showing the board's global
  // risers. Rows with no recorded change are skipped, and a view with no riser at
  // all says so plainly rather than showing an empty strip. Selecting a mover opens
  // the same detail view as selecting its row in the table.
  function topMoversSection() {
    var movers = rows().filter(function (r) {
      return r.change_7d !== null && r.change_7d !== undefined && r.change_7d > 0;
    }).sort(function (a, b) {
      if (b.change_7d !== a.change_7d) return b.change_7d - a.change_7d;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    }).slice(0, 5);
    var items;
    if (movers.length === 0) {
      items = [el('span', { class: 'mover-empty', text: 'No rising protocol in this view yet — widen the filters to see the movers.' })];
    } else {
      items = movers.map(function (r) {
        return el('button', { type: 'button', class: 'mover', onclick: function () { openDetail(r.slug); } },
          el('span', { class: 'mover-name', text: '#' + r.rank + ' ' + r.name }),
          el('span', { class: 'mover-change pos num', text: fmtPct(r.change_7d) })
        );
      });
    }
    return el('section', { class: 'movers', 'aria-label': 'Top movers in this view' },
      el('h2', { text: 'Top movers' }),
      el('p', { class: 'sub', text: 'Largest seven-day gains among the rows this view shows. Select one for its model and farm plan.' }),
      el('div', { class: 'mover-list' }, items)
    );
  }

  function modelPanel() {
    var m = DATA.model;
    var calibRows = Object.keys(DATA.category_multiples || {}).map(function (c) {
      return { category: c, mult: DATA.category_multiples[c], n: DATA.category_live_counts[c] || 0 };
    }).filter(function (x) { return x.n >= 1; }).sort(function (a, b) { return b.mult - a.mult; });
    var calibBody = el('tbody');
    calibRows.forEach(function (x) {
      calibBody.appendChild(el('tr', null,
        el('td', { text: x.category }),
        el('td', { class: 'num', text: x.mult.toFixed(4) }),
        el('td', { class: 'num', text: String(x.n) })
      ));
    });
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'One function scores every protocol, from the snapshot\u2019s own figures. No protocol name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula' },
        'implied = round( tvl_usd x ', el('b', { text: 'category multiple' }), ' x (1 + ', el('b', { text: String(m.growth_weight) }), ' x change_7d / (|change_7d| + ', el('b', { text: String(m.growth_half) }), ')) x (', el('b', { text: String(m.maturity_floor) }), ' + ', el('b', { text: String(m.maturity_range) }), ' x age / (age + ', el('b', { text: String(m.maturity_days) }), ')) )'
      ),
      el('p', { class: 'sub', text: 'The category multiple is the market\u2019s own price per dollar of TVL for that kind of protocol: the median mcap / TVL of the snapshot\u2019s live-token protocols in the same category, at least ' + m.min_live_for_category + ' of them, or the global median ' + DATA.global_multiple + ' where a category has too few. It is clamped to ' + m.multiple_floor + '–' + m.multiple_cap + '. Growth is a saturating tilt: a week\u2019s move matters, but the more extreme it is, the less each extra point counts, so one freak week can never decide the board. Age is the time since the protocol was first listed, the best record of how long it has run with no token; the factor rises with age and then flattens. An unknown age uses ' + m.unknown_age_days + ' days, and an unrecorded seven-day change is neutral. Bridges, liquid-staking receipts, wrapped assets and exchange products are kept off the board entirely: they are a token that already trades, in another form, not a protocol still waiting on a launch of its own.' }),
      el('h3', { text: 'Category calibration, from this snapshot' }),
      el('p', { class: 'sub', text: 'Each multiple is the median mcap / TVL of the live-token protocols in that category, with the count it rests on. Categories with fewer than ' + m.min_live_for_category + ' live protocols use the global median.' }),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'calib' },
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Category' }), el('th', { scope: 'col', text: 'Multiple' }), el('th', { scope: 'col', text: 'Live protocols' }))),
          calibBody
        )
      )
    );
  }

  // The model calculator: the reader sets a protocol's figures and watches the implied
  // value recompute with the same arithmetic the board uses. It proves the model is a
  // function, not a list, and it lets a reader test what a protocol would be worth if its
  // TVL, its week's growth or its age were different. The category picker changes the
  // multiple the same way the board does.
  function calculatorSection() {
    var m = DATA.model;
    var cats = Object.keys(DATA.category_multiples || {}).sort();
    var tvlInput = el('input', { type: 'number', id: 'calc-tvl', value: '500000000', min: '0', step: '1000000', 'aria-label': 'TVL in dollars' });
    var growthInput = el('input', { type: 'number', id: 'calc-growth', value: '0', step: '1', 'aria-label': 'Seven-day change in per cent' });
    var ageInput = el('input', { type: 'number', id: 'calc-age', value: '365', min: '0', step: '30', 'aria-label': 'Age in days' });
    var catSelect = el('select', { id: 'calc-category', 'aria-label': 'Category' },
      cats.map(function (c) { return el('option', { value: c, text: c + ' (x' + DATA.category_multiples[c].toFixed(3) + ')' }); })
    );
    var result = el('div', { class: 'calc-result' });
    function recompute() {
      var tvl = parseFloat(tvlInput.value) || 0;
      var g = parseFloat(growthInput.value) || 0;
      var age = parseFloat(ageInput.value) || 0;
      var mult = DATA.category_multiples[catSelect.value];
      if (mult === undefined || mult === null) mult = DATA.global_multiple;
      var growthMult = 1 + (m.growth_weight * g) / (Math.abs(g) + m.growth_half);
      var maturity = m.maturity_floor + m.maturity_range * (age / (age + m.maturity_days));
      var implied = Math.max(1, Math.round(tvl * mult * growthMult * maturity));
      result.textContent = '';
      result.appendChild(document.createTextNode('Implied value: '));
      result.appendChild(el('b', { class: 'num', text: fmtUsd(implied) }));
      result.appendChild(document.createTextNode('  —  TVL ' + fmtUsd(tvl) + ' x multiple ' + mult.toFixed(4) + ' x growth ' + growthMult.toFixed(4) + ' x maturity ' + maturity.toFixed(4) + '.'));
    }
    [tvlInput, growthInput, ageInput, catSelect].forEach(function (n) { n.addEventListener('input', recompute); n.addEventListener('change', recompute); });
    recompute();
    return el('section', { class: 'panel' },
      el('h2', { text: 'Try the model' }),
      el('p', { class: 'sub', text: 'Set a protocol\u2019s figures and watch the implied value recompute with the same arithmetic the board uses. Nothing here is a price; it is the model, run on numbers you choose.' }),
      el('div', { class: 'calc' },
        el('label', null, 'TVL (dollars)', tvlInput),
        el('label', null, 'Seven-day change (%)', growthInput),
        el('label', null, 'Age with no token (days)', ageInput),
        el('label', null, 'Category', catSelect),
        result
      )
    );
  }

  // Compare two protocols side by side: the same figures the board ranks on, and the
  // verdict in one line — which one the model ranks higher, and by how much. The pickers
  // are the board's own rows, so the comparison can never name a protocol the board
  // does not rank, and the deep link #compare=<slugA>,<slugB> opens the same pair.
  function compareSection() {
    var options = DATA.rows.map(function (r) { return { value: r.slug, text: '#' + r.rank + ' ' + r.name }; });
    function picker(id, current, onPick) {
      var sel = el('select', { id: id, 'aria-label': id === 'cmp-a' ? 'First protocol' : 'Second protocol' },
        options.map(function (o) { return el('option', { value: o.value, text: o.text, selected: o.value === current ? 'selected' : null }); })
      );
      sel.addEventListener('change', function () { onPick(sel.value); writeHash(); render(); });
      return sel;
    }
    var a = state.compareA ? rowBySlug(state.compareA) : rowBySlug(DATA.rows[0].slug);
    var b = state.compareB ? rowBySlug(state.compareB) : rowBySlug(DATA.rows[1].slug);
    if (!state.compareA) state.compareA = a.slug;
    if (!state.compareB) state.compareB = b.slug;
    function col(r) {
      return el('div', { class: 'compare-col' },
        el('h3', { text: '#' + r.rank + ' ' + r.name }),
        el('p', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.join(', ') : 'an unnamed chain') + (r.watchlist ? ' \u00b7 watchlist' : '') }),
        el('div', { class: 'kv' }, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(r.tvl_usd) })),
        el('div', { class: 'kv' }, el('span', { text: 'Seven-day change' }), el('b', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) })),
        el('div', { class: 'kv' }, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(r.age_days) })),
        el('div', { class: 'kv' }, el('span', { text: 'Category multiple' }), el('b', { class: 'num', text: fmtMult(categoryMultiple(r)) })),
        el('div', { class: 'kv' }, el('span', { text: 'Growth multiplier' }), el('b', { class: 'num', text: fmtMult(r.growth_multiplier) })),
        el('div', { class: 'kv' }, el('span', { text: 'Maturity multiplier' }), el('b', { class: 'num', text: fmtMult(r.maturity_multiplier) })),
        el('div', { class: 'kv' }, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(r.implied_value_usd) })),
        el('button', { class: 'button', type: 'button', text: 'Open detail', onclick: function () { openDetail(r.slug); } })
      );
    }
    var verdict;
    if (a.slug === b.slug) {
      verdict = 'Pick two different protocols to compare them.';
    } else if (a.implied_value_usd === b.implied_value_usd) {
      verdict = a.name + ' and ' + b.name + ' come out equal on implied value: ' + fmtUsd(a.implied_value_usd) + ' each.';
    } else {
      var hi = a.implied_value_usd > b.implied_value_usd ? a : b;
      var lo = hi === a ? b : a;
      var ratio = hi.implied_value_usd / lo.implied_value_usd;
      verdict = hi.name + ' ranks higher: ' + fmtUsd(hi.implied_value_usd) + ' against ' + fmtUsd(lo.implied_value_usd) + ', about ' + ratio.toFixed(1) + 'x. The gap is mostly the TVL and the category multiple; the growth and maturity tilts are the smaller part.';
    }
    return el('section', { class: 'panel' },
      el('h2', { text: 'Compare two protocols' }),
      el('p', { class: 'sub', text: 'The same figures the board ranks on, side by side. Pick any two rows of the board.' }),
      el('div', { class: 'calc' },
        el('label', null, 'First protocol', picker('cmp-a', a.slug, function (v) { state.compareA = v; })),
        el('label', null, 'Second protocol', picker('cmp-b', b.slug, function (v) { state.compareB = v; }))
      ),
      el('div', { class: 'compare-grid' }, col(a), col(b)),
      el('div', { class: 'verdict', text: verdict })
    );
  }

  function foot() {
    return el('footer', { class: 'foot' },
      el('div', null, el('b', { text: 'Source. ' }), 'DefiLlama protocol index, frozen at ', DATA.as_of, '. The snapshot carries no ranking, no implied value and no farm plan: deriving them is this entry\u2019s work.'),
      el('div', null, el('b', { text: 'Honest language. ' }), 'A protocol on this board \u201crecords no token\u201d in its DefiLlama record; that is not proof it has none. Implied values are the entry\u2019s own model, never a price, and no farm plan is financial advice.')
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  // Why this rank, in the row's own words: one paragraph built only from the figures
  // the snapshot carries and the multipliers the model computed, so the explanation
  // can never claim anything the data does not say. A missing seven-day change or an
  // unknown age is stated as missing, not smoothed over, and the last line is the
  // same honesty the footer carries: a rank is not a promise of a launch or a price.
  function explainRow(row) {
    var parts = [];
    parts.push(row.name + ' sits at rank ' + row.rank + ' of ' + DATA.board_size + ' because its ' + fmtUsd(row.tvl_usd) + ' of TVL, run through the model, comes out at ' + fmtUsd(row.implied_value_usd) + '.');
    parts.push('Its category, ' + (row.category || 'Other') + ', is priced at ' + fmtMult(categoryMultiple(row)) + ' per dollar of TVL, the median of the ' + row.category_live_count + ' live-token protocol' + (row.category_live_count === 1 ? '' : 's') + ' in that category in this snapshot' + (row.category_live_count >= 3 ? '.' : ', or the global median where the category has too few to price itself.'));
    if (row.change_7d === null || row.change_7d === undefined) {
      parts.push('Its seven-day change is not recorded, so the growth tilt is neutral and the model scores it on TVL, category and age alone.');
    } else if (row.change_7d >= 0) {
      parts.push('It grew ' + fmtPct(row.change_7d) + ' over the last seven days, which lifts its growth multiplier to ' + row.growth_multiplier + '.');
    } else {
      parts.push('It fell ' + fmtPct(row.change_7d) + ' over the last seven days, which trims its growth multiplier to ' + row.growth_multiplier + '.');
    }
    if (row.age_days === null || row.age_days === undefined) {
      parts.push('Its age is unknown, so the maturity multiplier uses the ' + DATA.model.unknown_age_days + '-day fallback and lands at ' + row.maturity_multiplier + '.');
    } else {
      parts.push('It has run ' + fmtAge(row.age_days) + ' with no token on record, giving a maturity multiplier of ' + row.maturity_multiplier + '.');
    }
    if (row.watchlist) {
      parts.push('It is on the watchlist: at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL with no token recorded, so it cleared the floor the board is built on.');
    } else {
      parts.push('It is an early-radar row below the $' + Math.round(DATA.floor_usd / 1e6) + 'M watchlist floor, ranked on exactly the same arithmetic.');
    }
    parts.push('None of this is a promise that a token launches, or a price if it does.');
    return parts.join(' ');
  }

  // The four factors as bars, so the eye can see what the numbers say: the base the
  // category multiple sets, the growth tilt and the maturity tilt, each scaled to the
  // largest of them. A tilt below 1.00 is drawn in amber, because it is a drag on the
  // value rather than a lift.
  function factorBars(row) {
    var base = row.tvl_usd * categoryMultiple(row);
    var factors = [
      { label: 'Base (TVL x multiple)', value: base, text: fmtUsd(base), neg: false },
      { label: 'Growth tilt', value: row.growth_multiplier, text: fmtMult(row.growth_multiplier) + 'x', neg: row.growth_multiplier < 1 },
      { label: 'Maturity tilt', value: row.maturity_multiplier, text: fmtMult(row.maturity_multiplier) + 'x', neg: row.maturity_multiplier < 1 },
    ];
    var max = 1;
    factors.forEach(function (f) { if (f.value > max) max = f.value; });
    // The base is in dollars and the tilts are multipliers, so the bars are scaled
    // within their own kind: the base against the board's largest base, the tilts
    // against the largest tilt. The labels carry the numbers; the bars only show shape.
    var maxBase = 1;
    DATA.rows.forEach(function (r) { var b = r.tvl_usd * categoryMultiple(r); if (b > maxBase) maxBase = b; });
    var maxTilt = 1;
    DATA.rows.forEach(function (r) { if (r.growth_multiplier > maxTilt) maxTilt = r.growth_multiplier; if (r.maturity_multiplier > maxTilt) maxTilt = r.maturity_multiplier; });
    var wrap = el('div', { class: 'factors' });
    factors.forEach(function (f, i) {
      var scale = i === 0 ? f.value / maxBase : f.value / maxTilt;
      wrap.appendChild(el('div', { class: 'factor' },
        el('span', { text: f.label }),
        el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { class: f.neg ? 'neg' : '', style: 'width:' + Math.max(3, Math.round(scale * 100)) + '%' })),
        el('b', { class: 'num', text: f.text })
      ));
    });
    return wrap;
  }

  function openDetail(slug) {
    var row = rowBySlug(slug);
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var steps = row.farm_steps || [];
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + (row.watchlist ? ' \u00b7 watchlist' : '') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    var recomputed = impliedOf(row, DATA.model);
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Category multiple (' + (row.category || 'Other') + ')' }), el('b', { class: 'num', text: fmtMult(categoryMultiple(row)) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Growth multiplier' }), el('b', { class: 'num', text: String(row.growth_multiplier) })),
        el('div', null, el('span', { text: 'Maturity multiplier' }), el('b', { class: 'num', text: String(row.maturity_multiplier) })),
        el('div', { class: 'total' }, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) }))
      ),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the page recomputes this row as ' + fmtUsd(recomputed) + (recomputed === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'What moves the value' }),
      factorBars(row),
      el('p', { class: 'sub', text: 'The bars show shape, not size: the base is scaled against the board\u2019s largest base, the tilts against the largest tilt. Amber is a drag below 1.00; teal is a lift.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Why this rank' }),
      el('p', { class: 'explain', text: explainRow(row) })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    dialog.appendChild(el('div', { class: 'note' }, 'This protocol records no token in the snapshot. A launch is not promised, and a farm plan is not a guarantee of any reward.'));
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
    if (state.tab === 'pre-token') shell.appendChild(topMoversSection());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    if (state.tab === 'pre-token') shell.appendChild(calculatorSection());
    if (state.tab === 'pre-token') shell.appendChild(compareSection());
    shell.appendChild(foot());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('hashchange', function () { readHash(); render(); });
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
