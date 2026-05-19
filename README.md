# ARM Retail System — Sistem Rekomendasi Produk

## Cara Menjalankan

1. Install dependencies:
```bash
pip install -r requirements.txt
```

2. Pastikan file data ada di `data/online_retail_II.xlsx`

3. Jalankan server:
```bash
python app.py
```

4. Buka browser: http://127.0.0.1:5000

## Cara Penggunaan

1. **Atur Parameter**: Sesuaikan Min. Support, Confidence, Lift, dan pilih negara
2. **Klik "Jalankan Apriori"**: Tunggu proses (10–30 detik)
3. **Lihat Hasil**: Tab Aturan Asosiasi, Visualisasi, dan Produk Populer
4. **Gunakan Rekomendasi**: Ketik produk di keranjang, klik "Cari Rekomendasi"

## Struktur Proyek
```
arm_system/
├── app.py                  # Flask backend (API + logika ARM)
├── requirements.txt
├── data/
│   └── online_retail_II.xlsx
├── templates/
│   └── index.html          # Halaman utama
└── static/
    ├── css/style.css       # Tampilan
    └── js/main.js          # Logika frontend
```
