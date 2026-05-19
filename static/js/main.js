/* ── State ───────────────────────────────────────────────────── */
let allItems  = [];
let cartItems = [];
let chartLift, chartScatter, chartFreq;

/* ── Init ─────────────────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', () => {
  fetchStats();
  fetchCountries();
  fetchItems();
});

/* ── Helpers ──────────────────────────────────────────────────── */
function fmt(n) { return (n * 100).toFixed(2) + '%'; }
function fmtLift(n) { return n.toFixed(3); }

function showTab(id, btn) {
  document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
  document.querySelectorAll('.tab').forEach(el => el.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  btn.classList.add('active');
}

/* ── Fetch stats ──────────────────────────────────────────────── */
async function fetchStats() {
  const r = await fetch('/api/stats');
  const d = await r.json();
  document.getElementById('statTx').textContent      = d.total_transactions.toLocaleString();
  document.getElementById('statProd').textContent    = d.total_products.toLocaleString();
  document.getElementById('statCountry').textContent = d.countries;
}

async function fetchCountries() {
  const r = await fetch('/api/countries');
  const d = await r.json();
  const sel = document.getElementById('selCountry');
  sel.innerHTML = d.countries.map(c => `<option value="${c}">${c}</option>`).join('');
  sel.value = 'United Kingdom';
}

async function fetchItems() {
  const r = await fetch('/api/items');
  const d = await r.json();
  allItems = d.items;
}

/* ── Run Algorithm ────────────────────────────────────────────── */
async function runAlgorithm() {
  const btn  = document.getElementById('btnRun');
  const load = document.getElementById('rulesLoading');
  const info = document.getElementById('rulesInfo');
  const body = document.getElementById('rulesTbody');

  btn.disabled = true;
  btn.textContent = '⏳ Memproses…';
  load.style.display = 'block';
  info.style.display = 'none';
  body.innerHTML = '';

  const payload = {
    min_support:    parseFloat(document.getElementById('ranSup').value),
    min_confidence: parseFloat(document.getElementById('ranConf').value),
    min_lift:       parseFloat(document.getElementById('ranLift').value),
    max_items:      parseInt(document.getElementById('ranMax').value),
    country:        document.getElementById('selCountry').value,
  };

  try {
    const r = await fetch('/api/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const d = await r.json();
    load.style.display = 'none';
    btn.disabled = false;
    btn.textContent = '▶ Jalankan Apriori';

    if (d.status !== 'ok') {
      body.innerHTML = `<tr><td colspan="7" class="empty">Error: ${d.message}</td></tr>`;
      return;
    }
    if (!d.rules.length) {
      body.innerHTML = `<tr><td colspan="7" class="empty">${d.message || 'Tidak ada rules ditemukan.'}</td></tr>`;
      return;
    }

    // Info bar
    info.style.display = 'block';
    info.innerHTML = `✅ Ditemukan <strong>${d.count.toLocaleString()}</strong> association rules. Menampilkan top 100.`;

    // Fill table
    body.innerHTML = d.rules.map((row, i) => {
      const lift    = row.lift;
      const badge   = lift >= 3   ? '<span class="badge badge-high">Kuat</span>'
                    : lift >= 1.5 ? '<span class="badge badge-medium">Sedang</span>'
                    :               '<span class="badge badge-low">Lemah</span>';
      const ants = row.antecedents.map(a => `<span class="item-pill" title="${a}">${a}</span>`).join('');
      const cons = row.consequents.map(c => `<span class="item-pill" title="${c}">${c}</span>`).join('');
      return `<tr>
        <td>${i + 1}</td>
        <td>${ants}</td>
        <td><span class="arrow">→</span>${cons}</td>
        <td>${fmt(row.support)}</td>
        <td>${fmt(row.confidence)}</td>
        <td><strong>${fmtLift(row.lift)}</strong></td>
        <td>${badge}</td>
      </tr>`;
    }).join('');

    // Draw charts
    drawCharts(d.rules);

    // Load popular
    loadPopular();

    // Show recommender
    document.getElementById('cardRecommend').style.display = 'block';

  } catch (e) {
    load.style.display = 'none';
    btn.disabled = false;
    btn.textContent = '▶ Jalankan Apriori';
    body.innerHTML = `<tr><td colspan="7" class="empty">Error: ${e.message}</td></tr>`;
  }
}

/* ── Charts ───────────────────────────────────────────────────── */
function drawCharts(rules) {
  const top50 = rules.slice(0, 50);
  const labels = top50.map((_, i) => `R${i + 1}`);

  // Destroy old
  if (chartLift)    { chartLift.destroy();    chartLift = null;    }
  if (chartScatter) { chartScatter.destroy(); chartScatter = null; }
  if (chartFreq)    { chartFreq.destroy();    chartFreq = null;    }

  const opts = {
    responsive: true,
    plugins: { legend: { labels: { color: '#8892a4' } } },
    scales: {
      x: { ticks: { color: '#8892a4' }, grid: { color: 'rgba(255,255,255,.05)' } },
      y: { ticks: { color: '#8892a4' }, grid: { color: 'rgba(255,255,255,.05)' } },
    }
  };

  // Bar: Lift
  chartLift = new Chart(document.getElementById('chartLift'), {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: 'Lift',
        data: top50.map(r => r.lift),
        backgroundColor: top50.map(r =>
          r.lift >= 3 ? 'rgba(34,197,94,.7)' :
          r.lift >= 1.5 ? 'rgba(245,158,11,.7)' : 'rgba(148,163,184,.5)'
        ),
        borderRadius: 4,
      }]
    },
    options: { ...opts, plugins: { ...opts.plugins, title: { display: false } } }
  });

  // Scatter: Support vs Confidence
  chartScatter = new Chart(document.getElementById('chartScatter'), {
    type: 'scatter',
    data: {
      datasets: [{
        label: 'Rules',
        data: rules.map(r => ({ x: r.support, y: r.confidence })),
        backgroundColor: 'rgba(108,99,255,.5)',
        pointRadius: 5,
      }]
    },
    options: {
      ...opts,
      scales: {
        x: { ...opts.scales.x, title: { display: true, text: 'Support', color: '#8892a4' } },
        y: { ...opts.scales.y, title: { display: true, text: 'Confidence', color: '#8892a4' } },
      }
    }
  });

  // Bar: Item frequency in rules
  const itemCount = {};
  rules.forEach(r => {
    [...r.antecedents, ...r.consequents].forEach(item => {
      itemCount[item] = (itemCount[item] || 0) + 1;
    });
  });
  const sorted = Object.entries(itemCount).sort((a, b) => b[1] - a[1]).slice(0, 20);

  chartFreq = new Chart(document.getElementById('chartFreq'), {
    type: 'bar',
    data: {
      labels: sorted.map(([k]) => k.length > 30 ? k.slice(0, 30) + '…' : k),
      datasets: [{
        label: 'Kemunculan dalam Rules',
        data: sorted.map(([, v]) => v),
        backgroundColor: 'rgba(0,210,255,.6)',
        borderRadius: 4,
      }]
    },
    options: {
      ...opts,
      indexAxis: 'y',
      scales: {
        x: opts.scales.x,
        y: { ...opts.scales.y, ticks: { color: '#8892a4', font: { size: 11 } } }
      }
    }
  });
}

/* ── Popular Products ─────────────────────────────────────────── */
async function loadPopular() {
  const cont = document.getElementById('popularContent');
  cont.innerHTML = '';
  document.getElementById('popularLoading').style.display = 'block';

  const r = await fetch('/api/popular?n=20');
  const d = await r.json();
  document.getElementById('popularLoading').style.display = 'none';

  const medals = ['🥇', '🥈', '🥉'];
  const grid = document.createElement('div');
  grid.className = 'popular-grid';

  d.items.forEach((item, i) => {
    const card = document.createElement('div');
    card.className = 'pop-card';
    card.innerHTML = `
      <div class="pop-rank">${i < 3 ? medals[i] : i + 1}</div>
      <div>
        <div class="pop-name">${item.item}</div>
        <div class="pop-count">${item.count.toLocaleString()} transaksi</div>
      </div>`;
    grid.appendChild(card);
  });
  cont.appendChild(grid);
}

/* ── Autocomplete ─────────────────────────────────────────────── */
function autocomplete(val) {
  const list = document.getElementById('acList');
  if (!val || val.length < 2) { list.classList.remove('open'); return; }
  const q = val.toUpperCase();
  const matches = allItems.filter(i => i.includes(q)).slice(0, 10);
  if (!matches.length) { list.classList.remove('open'); return; }
  list.innerHTML = matches.map(m =>
    `<div class="ac-item" onclick="addToCart('${m.replace(/'/g, "\\'")}')">${m}</div>`
  ).join('');
  list.classList.add('open');
}

function addToCart(item) {
  if (!cartItems.includes(item)) {
    cartItems.push(item);
    renderCart();
  }
  document.getElementById('cartInput').value = '';
  document.getElementById('acList').classList.remove('open');
}

function removeFromCart(item) {
  cartItems = cartItems.filter(i => i !== item);
  renderCart();
}

function renderCart() {
  const wrap = document.getElementById('cartItems');
  wrap.innerHTML = cartItems.map(item =>
    `<span class="cart-tag">${item.length > 25 ? item.slice(0, 25) + '…' : item}
      <button onclick="removeFromCart('${item.replace(/'/g, "\\'")}')">×</button>
    </span>`
  ).join('');
}

/* ── Recommendations ──────────────────────────────────────────── */
async function getRecommendations() {
  if (!cartItems.length) {
    document.getElementById('recResults').innerHTML =
      '<p class="hint" style="color:#ef4444">Tambahkan produk ke keranjang dahulu.</p>';
    return;
  }

  const r = await fetch('/api/recommend', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cart: cartItems, top_n: 5 }),
  });
  const d = await r.json();
  const cont = document.getElementById('recResults');

  if (d.status !== 'ok' || !d.recommendations.length) {
    cont.innerHTML = '<p class="hint">Tidak ada rekomendasi untuk produk ini. Coba produk lain.</p>';
    return;
  }

  cont.innerHTML = '<div class="rec-list">' +
    d.recommendations.map(rec => `
      <div class="rec-item">
        <div class="rec-name">🛍️ ${rec.item}</div>
        <div class="rec-meta">
          <span>Conf: <strong>${fmt(rec.confidence)}</strong></span>
          <span>Lift: <strong>${fmtLift(rec.lift)}</strong></span>
          <span>Sup: <strong>${fmt(rec.support)}</strong></span>
        </div>
        <div class="rec-meta" style="margin-top:4px">
          Berdasarkan: ${rec.based_on.map(b => `<em>${b}</em>`).join(', ')}
        </div>
      </div>`
    ).join('') +
  '</div>';
}

/* ── Close autocomplete on outside click ─────────────────────── */
document.addEventListener('click', e => {
  if (!e.target.closest('.autocomplete-wrap'))
    document.getElementById('acList').classList.remove('open');
});
