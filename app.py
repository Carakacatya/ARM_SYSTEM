from flask import Flask, render_template, request, jsonify
import pandas as pd
from mlxtend.frequent_patterns import apriori, association_rules
from mlxtend.preprocessing import TransactionEncoder
import json
import warnings
warnings.filterwarnings('ignore')

app = Flask(__name__)

# ── Global cache ─────────────────────────────────────────────────────────────
_df_raw       = None   # raw dataframe
_rules        = None   # association rules dataframe
_item_freq    = None   # item frequency series
_basket       = None   # encoded basket matrix

DATA_PATH = "data/online_retail_II.xlsx"

# ── Data loading & preprocessing ─────────────────────────────────────────────
def load_data():
    global _df_raw
    if _df_raw is None:
        df = pd.read_excel(DATA_PATH)
        # Drop cancelled invoices (start with C) & rows with no description
        df = df[~df['Invoice'].astype(str).str.startswith('C')]
        df = df.dropna(subset=['Description', 'Customer ID'])
        df['Description'] = df['Description'].str.strip().str.upper()
        df = df[df['Quantity'] > 0]
        _df_raw = df
    return _df_raw


def build_basket(df, country='United Kingdom'):
    """Build one-hot encoded basket matrix per invoice."""
    if country and country != 'All':
        df = df[df['Country'] == country]
    basket = (
        df.groupby(['Invoice', 'Description'])['Quantity']
        .sum()
        .unstack(fill_value=0)
    )
    basket = basket.map(lambda x: 1 if x > 0 else 0)
    return basket


def run_apriori(min_support=0.02, min_confidence=0.3, min_lift=1.0,
                country='United Kingdom', max_items=2):
    global _rules, _item_freq, _basket
    df = load_data()

    basket = build_basket(df, country)
    _basket = basket

    # Item frequency (for popularity chart)
    _item_freq = basket.sum().sort_values(ascending=False)

    # Apriori
    freq_items = apriori(basket, min_support=min_support,
                         use_colnames=True, max_len=max_items + 1)
    if freq_items.empty:
        return pd.DataFrame()

    rules = association_rules(freq_items, metric='confidence',
                              min_threshold=min_confidence)
    rules = rules[rules['lift'] >= min_lift].copy()
    rules = rules.sort_values('lift', ascending=False)
    _rules = rules
    return rules


# ── Routes ────────────────────────────────────────────────────────────────────
@app.route('/')
def index():
    return render_template('index.html')


@app.route('/api/run', methods=['POST'])
def api_run():
    data = request.get_json()
    min_support    = float(data.get('min_support', 0.02))
    min_confidence = float(data.get('min_confidence', 0.3))
    min_lift       = float(data.get('min_lift', 1.0))
    country        = data.get('country', 'United Kingdom')
    max_items      = int(data.get('max_items', 2))

    try:
        rules = run_apriori(min_support, min_confidence, min_lift,
                            country, max_items)
        if rules.empty:
            return jsonify({'status': 'ok', 'rules': [], 'count': 0,
                            'message': 'No rules found. Try lower thresholds.'})

        rules_out = []
        for _, row in rules.head(100).iterrows():
            rules_out.append({
                'antecedents': list(row['antecedents']),
                'consequents': list(row['consequents']),
                'support':     round(float(row['support']), 4),
                'confidence':  round(float(row['confidence']), 4),
                'lift':        round(float(row['lift']), 4),
            })
        return jsonify({'status': 'ok', 'rules': rules_out,
                        'count': len(rules)})
    except Exception as e:
        return jsonify({'status': 'error', 'message': str(e)}), 500


@app.route('/api/recommend', methods=['POST'])
def api_recommend():
    """Given a list of cart items, return recommended products."""
    data  = request.get_json()
    cart  = [i.strip().upper() for i in data.get('cart', [])]
    top_n = int(data.get('top_n', 5))

    if _rules is None:
        return jsonify({'status': 'error',
                        'message': 'Run the algorithm first!'}), 400

    recs = {}
    for _, row in _rules.iterrows():
        ants = set(row['antecedents'])
        cons = set(row['consequents'])
        if ants.issubset(set(cart)):
            for item in cons:
                if item not in cart:
                    if item not in recs or recs[item]['confidence'] < row['confidence']:
                        recs[item] = {
                            'item':       item,
                            'confidence': round(float(row['confidence']), 4),
                            'lift':       round(float(row['lift']), 4),
                            'support':    round(float(row['support']), 4),
                            'based_on':   list(ants),
                        }

    sorted_recs = sorted(recs.values(),
                         key=lambda x: (x['lift'], x['confidence']),
                         reverse=True)[:top_n]
    return jsonify({'status': 'ok', 'recommendations': sorted_recs})


@app.route('/api/popular', methods=['GET'])
def api_popular():
    """Return top-N most popular items."""
    if _item_freq is None:
        return jsonify({'status': 'error',
                        'message': 'Run the algorithm first!'}), 400
    n    = int(request.args.get('n', 15))
    data = [{'item': k, 'count': int(v)}
            for k, v in _item_freq.head(n).items()]
    return jsonify({'status': 'ok', 'items': data})


@app.route('/api/countries', methods=['GET'])
def api_countries():
    df = load_data()
    countries = ['All'] + sorted(df['Country'].unique().tolist())
    return jsonify({'status': 'ok', 'countries': countries})


@app.route('/api/items', methods=['GET'])
def api_items():
    """Autocomplete: return list of all product names."""
    df = load_data()
    items = sorted(df['Description'].unique().tolist())
    return jsonify({'status': 'ok', 'items': items})


@app.route('/api/stats', methods=['GET'])
def api_stats():
    df = load_data()
    return jsonify({
        'status':    'ok',
        'total_transactions': int(df['Invoice'].nunique()),
        'total_products':     int(df['Description'].nunique()),
        'total_records':      len(df),
        'countries':          int(df['Country'].nunique()),
    })


if __name__ == '__main__':
    print("Loading data...")
    load_data()
    print("Data loaded. Starting server at http://127.0.0.1:5000")
    app.run(debug=True, port=5000)
