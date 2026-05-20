from flask import Flask, render_template, request, jsonify
import pandas as pd
from mlxtend.frequent_patterns import apriori, association_rules
import warnings
warnings.filterwarnings('ignore')

app = Flask(__name__)

# ── Global cache ──────────────────────────────────────────────────────────────
_df_raw    = None   # raw dataframe (di-cache setelah load pertama)
_rules     = None   # association rules terakhir
_item_freq = None   # frekuensi item
_all_items = None   # list semua nama produk (di-cache)

# Kunci cache: kalau parameter sama, tidak perlu hitung ulang
_last_params = {}

DATA_PATH = "data/online_retail_II.xlsx"

# ── Load & preprocess data ────────────────────────────────────────────────────
def load_data():
    global _df_raw, _all_items
    if _df_raw is None:
        print("[INFO] Loading Excel file…")
        df = pd.read_excel(DATA_PATH)
        df = df[~df['Invoice'].astype(str).str.startswith('C')]
        df = df.dropna(subset=['Description', 'Customer ID'])
        df['Description'] = df['Description'].str.strip().str.upper()
        df = df[df['Quantity'] > 0]
        _df_raw = df
        _all_items = sorted(df['Description'].unique().tolist())
        print(f"[INFO] Data loaded: {len(df)} rows, {len(_all_items)} products")
    return _df_raw


def build_basket(df, country='United Kingdom'):
    if country and country != 'All':
        df = df[df['Country'] == country]
    basket = (
        df.groupby(['Invoice', 'Description'])['Quantity']
        .sum()
        .unstack(fill_value=0)
        .map(lambda x: 1 if x > 0 else 0)
    )
    return basket


def run_apriori(min_support, min_confidence, min_lift, country, max_items):
    global _rules, _item_freq, _last_params

    # Cek cache — kalau parameter persis sama, kembalikan hasil lama
    params = dict(s=min_support, c=min_confidence, l=min_lift,
                  country=country, m=max_items)
    if params == _last_params and _rules is not None:
        print("[INFO] Returning cached rules")
        return _rules

    df = load_data()
    print(f"[INFO] Building basket for country={country}…")
    basket = build_basket(df, country)
    _item_freq = basket.sum().sort_values(ascending=False)

    print(f"[INFO] Running Apriori (support={min_support}, conf={min_confidence})…")
    freq_items = apriori(basket, min_support=min_support,
                         use_colnames=True, max_len=max_items + 1)

    if freq_items.empty:
        _rules = pd.DataFrame()
        _last_params = params
        return _rules

    rules = association_rules(freq_items, metric='confidence',
                              min_threshold=min_confidence)
    rules = rules[rules['lift'] >= min_lift].copy()
    rules = rules.sort_values('lift', ascending=False)

    _rules = rules
    _last_params = params
    print(f"[INFO] Done — {len(rules)} rules found")
    return rules


# ── Routes ─────────────────────────────────────────────────────────────────────
@app.route('/')
def index():
    return render_template('index.html')


@app.route('/api/run', methods=['POST'])
def api_run():
    data           = request.get_json()
    min_support    = float(data.get('min_support', 0.02))
    min_confidence = float(data.get('min_confidence', 0.3))
    min_lift       = float(data.get('min_lift', 1.0))
    country        = data.get('country', 'United Kingdom')
    max_items      = int(data.get('max_items', 2))

    try:
        rules = run_apriori(min_support, min_confidence, min_lift, country, max_items)
        if rules is None or rules.empty:
            return jsonify({'status': 'ok', 'rules': [], 'count': 0,
                            'message': 'Tidak ada rules. Coba turunkan threshold.'})

        out = []
        for _, row in rules.head(100).iterrows():
            out.append({
                'antecedents': list(row['antecedents']),
                'consequents': list(row['consequents']),
                'support':     round(float(row['support']), 4),
                'confidence':  round(float(row['confidence']), 4),
                'lift':        round(float(row['lift']), 4),
            })
        return jsonify({'status': 'ok', 'rules': out, 'count': len(rules)})
    except Exception as e:
        import traceback; traceback.print_exc()
        return jsonify({'status': 'error', 'message': str(e)}), 500


@app.route('/api/recommend', methods=['POST'])
def api_recommend():
    data  = request.get_json()
    cart  = [i.strip().upper() for i in data.get('cart', [])]
    top_n = int(data.get('top_n', 5))

    if _rules is None or _rules.empty:
        return jsonify({'status': 'error',
                        'message': 'Jalankan algoritma Apriori terlebih dahulu!'}), 400

    recs = {}
    for _, row in _rules.iterrows():
        ants = set(row['antecedents'])
        cons = set(row['consequents'])
        if ants.issubset(set(cart)):
            for item in cons:
                if item not in cart:
                    if item not in recs or recs[item]['lift'] < float(row['lift']):
                        recs[item] = {
                            'item':       item,
                            'confidence': round(float(row['confidence']), 4),
                            'lift':       round(float(row['lift']), 4),
                            'support':    round(float(row['support']), 4),
                            'based_on':   list(ants),
                        }

    result = sorted(recs.values(), key=lambda x: (x['lift'], x['confidence']), reverse=True)[:top_n]
    return jsonify({'status': 'ok', 'recommendations': result})


@app.route('/api/popular', methods=['GET'])
def api_popular():
    if _item_freq is None:
        return jsonify({'status': 'error', 'message': 'Jalankan algoritma dulu!'}), 400
    n    = int(request.args.get('n', 20))
    data = [{'item': k, 'count': int(v)} for k, v in _item_freq.head(n).items()]
    return jsonify({'status': 'ok', 'items': data})


@app.route('/api/countries', methods=['GET'])
def api_countries():
    df = load_data()
    countries = ['All'] + sorted(df['Country'].unique().tolist())
    return jsonify({'status': 'ok', 'countries': countries})


@app.route('/api/items', methods=['GET'])
def api_items():
    """Autocomplete: cari produk berdasarkan keyword q."""
    global _all_items
    if _all_items is None:
        load_data()   # pastikan data sudah di-load

    q = request.args.get('q', '').strip().upper()
    if len(q) < 2:
        return jsonify({'status': 'ok', 'items': []})

    matches = [i for i in _all_items if q in i][:15]
    return jsonify({'status': 'ok', 'items': matches})


@app.route('/api/stats', methods=['GET'])
def api_stats():
    df = load_data()
    return jsonify({
        'status':             'ok',
        'total_transactions': int(df['Invoice'].nunique()),
        'total_products':     int(df['Description'].nunique()),
        'total_records':      len(df),
        'countries':          int(df['Country'].nunique()),
    })


if __name__ == '__main__':
    print("=" * 50)
    print("  ARM Retail System")
    print("=" * 50)
    load_data()   # pre-load data saat startup
    print("[INFO] Server siap di http://127.0.0.1:5000")
    print("=" * 50)
    app.run(debug=False, port=5000)   # debug=False lebih cepat
