# Kesehatan jadwal DCMA
keywords: dcma, kesehatan, health, skor, validasi, validation, metrik, logika, float, batasan, kualitas

## Letaknya {#where}
Buka **Lab ▾ > Validation**. Skor kesehatan ada di atas, dengan setiap cek di bawahnya. Tab Assurance memuat cek yang sama lebih rinci (Quality, Metrics, Scorecard).

## Skor kesehatan {#score}
Skor berkisar 0 sampai 100 dan mengikuti set metrik yang aktif. Set bawaan adalah preset "Validation tab". Ubah satu band di layar Metrics dan skor, scorecard serta ribbon ikut berubah. Bobot metrik tidak harus berjumlah 100%; totalnya ditampilkan sebagai informasi.

## Membaca sebuah cek {#checks}
Setiap cek menampilkan jumlah, ambang dan lulus atau gagal. Klik sebuah cek untuk melihat aktivitas di baliknya, seperti logika yang hilang, float tinggi, batasan keras atau float negatif, lalu buka salah satunya di Gantt.

## Ekspor {#export}
**↓ Report .md** menulis laporan kesehatan dalam Markdown. **↓ Failing activities .csv** mencantumkan setiap aktivitas yang ditandai beserta cek, nilai dan ambangnya.
