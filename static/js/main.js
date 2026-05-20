/* ─────────────────────────────────────────────
   STATE
───────────────────────────────────────────── */
let cartItems = [];
let chartLift, chartScatter, chartFreq;
let acTimer   = null;

/* ─────────────────────────────────────────────
   INIT
───────────────────────────────────────────── */
window.addEventListener('DOMContentLoaded', () => {
  fetchStats();
  fetchCountries();

  // Pasang event listener ke input — ini kunci agar dropdown muncul
  const inp = document.getElementById('cartInput');
  inp.addEventListener('input', function() {
    doSearch(this.value);
  });
  inp.addEventListener('focus', function() {
    if (this.value.length >= 2) doSearch(this.value);
  });
});

/* ─────────────────────────────────────────────
   HELPERS
───────────────────────────────────────────── */
function fmt(n)     { return (n * 100).toFixed(2) + '%'; }
function fmtLift(n) { return n.toFixed(3); }

function showTab(id, btn) {
  document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
  document.querySelectorAll('.tab').forEach(el => el.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  btn.classList.add('active');
}

function closeDropdown() {
  const list = document.getElementById('acList');
  list.innerHTML = '';
  list.classList.remove('open');
}

/* ─────────────────────────────────────────────
   STATS & COUNTRIES
───────────────────────────────────────────── */
async function fetchStats() {
  try {
    const r = await fetch('/api/stats');
    const d = await r.json();
    document.getElementById('statTx').textContent      = d.total_transactions.toLocaleString();
    document.getElementById('statProd').textContent    = d.total_products.toLocaleString();
    document.getElementById('statCountry').textContent = d.countries;
  } catch(e) { console.error('fetchStats error', e); }
}

async function fetchCountries() {
  try {
    const r = await fetch('/api/countries');
    const d = await r.json();
    const sel = document.getElementById('selCountry');
    sel.innerHTML = d.countries.map(c => `<option value="${c}">${c}</option>`).join('');
    sel.value = 'United Kingdom';
  } catch(e) { console.error('fetchCountries error', e); }
}

/* ─────────────────────────────────────────────
   AUTOCOMPLETE — SEARCH KE BACKEND
───────────────────────────────────────────── */
function doSearch(val) {
  clearTimeout(acTimer);
  const list = document.getElementById('acList');

  if (!val || val.trim().length < 2) {
    closeDropdown();
    return;
  }

  // Tampilkan indikator mencari
  list.innerHTML = '<div class="ac-item ac-loading">🔍 Mencari…</div>';
  list.classList.add('open');

  // Debounce 300ms
  acTimer = setTimeout(async () => {
    try {
      const res = await fetch('/api/items?q=' + encodeURIComponent(val.trim()));
      const data = await res.json();

      list.innerHTML = '';

      if (!data.items || data.items.length === 0) {
        list.innerHTML = '<div class="ac-item ac-empty">Produk tidak ditemukan</div>';
        list.classList.add('open');
        return;
      }

      data.items.forEach(itemName => {
        const div = document.createElement('div');
        div.className   = 'ac-item';
        div.textContent = itemName;

        // PENTING: mousedown bukan click, supaya tidak kalah dengan blur
        div.addEventListener('mousedown', function(e) {
          e.preventDefault();
          e.stopPropagation();
          addToCart(itemName);
        });

        list.appendChild(div);
      });

      list.classList.add('open');
    } catch(err) {
      list.innerHTML = '<div class="ac-item ac-empty" style="color:#ef4444">Gagal memuat produk</div>';
    }
  }, 300);
}

/* ─────────────────────────────────────────────
   CART
───────────────────────────────────────────── */
function addToCart(itemName) {
  // Tutup dropdown & kosongkan input
  closeDropdown();
  document.getElementById('cartInput').value = '';
  document.getElementById('cartHint').style.display = 'none';

  // Tambah ke cart jika belum ada
  if (!cartItems.includes(itemName)) {
    cartItems.push(itemName);
    renderCart();
  }
}

function removeFromCart(idx) {
  cartItems.splice(idx, 1);
  renderCart();
}

function renderCart() {
  const wrap = document.getElementById('cartItems');
  if (cartItems.length === 0) {
    wrap.innerHTML = '';
    return;
  }
  wrap.innerHTML = cartItems.map((item, i) =>
    `<span class="cart-tag">
      <span title="${item}">${item.length > 22 ? item.slice(0,22)+'…' : item}</span>
      <button onmousedown="event.preventDefault(); removeFromCart(${i})">×</button>
    </span>`
  ).join('');
}

/* ─────────────────────────────────────────────
   REKOMENDASI
───────────────────────────────────────────── */
async function getRecommendations() {
  const cont = document.getElementById('recResults');

  if (cartItems.length === 0) {
    document.getElementById('cartHint').style.display = 'block';
    cont.innerHTML = '';
    return;
  }

  document.getElementById('cartHint').style.display = 'none';
  cont.innerHTML = '<div class="loading"><div class="spinner"></div> Mencari rekomendasi…</div>';

  try {
    const r = await fetch('/api/recommend', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cart: cartItems, top_n: 5 }),
    });
    const d = await r.json();

    if (d.status !== 'ok') {
      cont.innerHTML = `<p class="hint" style="color:#ef4444">${d.message}</p>`;
      return;
    }

    if (!d.recommendations || d.recommendations.length === 0) {
      cont.innerHTML = `<p class="hint">Tidak ada rekomendasi untuk produk ini.<br>
        Coba: turunkan Min. Support/Confidence, lalu jalankan ulang Apriori.</p>`;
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
          <div class="rec-based">Berdasarkan: ${rec.based_on.map(b=>`<em>${b}</em>`).join(', ')}</div>
        </div>`
      ).join('') + '</div>';
  } catch(e) {
    cont.innerHTML = `<p class="hint" style="color:#ef4444">Error: ${e.message}</p>`;
  }
}

/* ─────────────────────────────────────────────
   RUN APRIORI
───────────────────────────────────────────── */
async function runAlgorithm() {
  const btn  = document.getElementById('btnRun');
  const load = document.getElementById('rulesLoading');
  const info = document.getElementById('rulesInfo');
  const body = document.getElementById('rulesTbody');

  btn.disabled    = true;
  btn.textContent = '⏳ Memproses…';
  load.style.display = 'block';
  info.style.display = 'none';
  body.innerHTML  = '';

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
    btn.disabled    = false;
    btn.textContent = '▶ Jalankan Apriori';

    if (d.status !== 'ok') {
      body.innerHTML = `<tr><td colspan="7" class="empty" style="color:#ef4444">Error: ${d.message}</td></tr>`;
      return;
    }
    if (!d.rules || d.rules.length === 0) {
      body.innerHTML = `<tr><td colspan="7" class="empty">${d.message || 'Tidak ada rules. Coba turunkan threshold.'}</td></tr>`;
      return;
    }

    info.style.display = 'block';
    info.innerHTML = `✅ Ditemukan <strong>${d.count.toLocaleString()}</strong> association rules. Menampilkan top 100.`;

    body.innerHTML = d.rules.map((row, i) => {
      const lift  = row.lift;
      const badge = lift >= 3   ? '<span class="badge badge-high">Kuat</span>'
                  : lift >= 1.5 ? '<span class="badge badge-medium">Sedang</span>'
                  :               '<span class="badge badge-low">Lemah</span>';
      const ants = row.antecedents.map(a => `<span class="item-pill" title="${a}">${a}</span>`).join('');
      const cons = row.consequents.map(c => `<span class="item-pill" title="${c}">${c}</span>`).join('');
      return `<tr>
        <td>${i+1}</td>
        <td>${ants}</td>
        <td><span class="arrow">→</span>${cons}</td>
        <td>${fmt(row.support)}</td>
        <td>${fmt(row.confidence)}</td>
        <td><strong>${fmtLift(row.lift)}</strong></td>
        <td>${badge}</td>
      </tr>`;
    }).join('');

    drawCharts(d.rules);
    loadPopular();

  } catch(e) {
    load.style.display  = 'none';
    btn.disabled        = false;
    btn.textContent     = '▶ Jalankan Apriori';
    body.innerHTML = `<tr><td colspan="7" class="empty" style="color:#ef4444">Error: ${e.message}</td></tr>`;
  }
}

/* ─────────────────────────────────────────────
   CHARTS
───────────────────────────────────────────── */
function drawCharts(rules) {
  const top50  = rules.slice(0, 50);
  const labels = top50.map((_, i) => `R${i+1}`);

  if (chartLift)    { chartLift.destroy();    chartLift    = null; }
  if (chartScatter) { chartScatter.destroy(); chartScatter = null; }
  if (chartFreq)    { chartFreq.destroy();    chartFreq    = null; }

  const base = {
    responsive: true,
    plugins: { legend: { labels: { color: '#8892a4' } } },
    scales: {
      x: { ticks: { color: '#8892a4' }, grid: { color: 'rgba(255,255,255,.05)' } },
      y: { ticks: { color: '#8892a4' }, grid: { color: 'rgba(255,255,255,.05)' } },
    }
  };

  chartLift = new Chart(document.getElementById('chartLift'), {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: 'Lift',
        data: top50.map(r => r.lift),
        backgroundColor: top50.map(r =>
          r.lift >= 3   ? 'rgba(34,197,94,.7)'  :
          r.lift >= 1.5 ? 'rgba(245,158,11,.7)' : 'rgba(148,163,184,.5)'
        ),
        borderRadius: 4,
      }]
    },
    options: base
  });

  chartScatter = new Chart(document.getElementById('chartScatter'), {
    type: 'scatter',
    data: {
      datasets: [{
        label: 'Rules',
        data: rules.map(r => ({ x: r.support, y: r.confidence })),
        backgroundColor: 'rgba(108,99,255,.6)',
        pointRadius: 5,
      }]
    },
    options: {
      ...base,
      scales: {
        x: { ...base.scales.x, title: { display:true, text:'Support',    color:'#8892a4' } },
        y: { ...base.scales.y, title: { display:true, text:'Confidence', color:'#8892a4' } },
      }
    }
  });

  const cnt = {};
  rules.forEach(r => [...r.antecedents, ...r.consequents].forEach(it => { cnt[it] = (cnt[it]||0)+1; }));
  const sorted = Object.entries(cnt).sort((a,b)=>b[1]-a[1]).slice(0,20);

  chartFreq = new Chart(document.getElementById('chartFreq'), {
    type: 'bar',
    data: {
      labels: sorted.map(([k]) => k.length>30 ? k.slice(0,30)+'…' : k),
      datasets: [{
        label: 'Kemunculan dalam Rules',
        data: sorted.map(([,v]) => v),
        backgroundColor: 'rgba(0,210,255,.6)',
        borderRadius: 4,
      }]
    },
    options: { ...base, indexAxis: 'y',
      scales: { x: base.scales.x, y: { ...base.scales.y, ticks: { color:'#8892a4', font:{size:11} } } }
    }
  });
}

/* ─────────────────────────────────────────────
   POPULAR
───────────────────────────────────────────── */
async function loadPopular() {
  const cont = document.getElementById('popularContent');
  cont.innerHTML = '';
  document.getElementById('popularLoading').style.display = 'block';
  try {
    const r = await fetch('/api/popular?n=20');
    const d = await r.json();
    document.getElementById('popularLoading').style.display = 'none';
    const medals = ['🥇','🥈','🥉'];
    const grid = document.createElement('div');
    grid.className = 'popular-grid';
    d.items.forEach((item, i) => {
      const card = document.createElement('div');
      card.className = 'pop-card';
      card.innerHTML = `
        <div class="pop-rank">${i < 3 ? medals[i] : i+1}</div>
        <div>
          <div class="pop-name">${item.item}</div>
          <div class="pop-count">${item.count.toLocaleString()} transaksi</div>
        </div>`;
      grid.appendChild(card);
    });
    cont.appendChild(grid);
  } catch(e) {
    document.getElementById('popularLoading').style.display = 'none';
  }
}

/* ─────────────────────────────────────────────
   TUTUP DROPDOWN KLIK DI LUAR
───────────────────────────────────────────── */
document.addEventListener('mousedown', function(e) {
  if (!e.target.closest('.autocomplete-wrap')) {
    closeDropdown();
  }
});
