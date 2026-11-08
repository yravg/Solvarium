# Impor berkas dan baca kartu kualitas
keywords: wizard, contoh, kualitas, jadwal baru, letakkan

## Goal {#goal}
Bangun jadwal dari berkas yang diletakkan dan baca kartu kualitas sebelum menerimanya.

## Open the sample {#sample}
Berkas contoh adalah `/uploads/new-schedule-sample.csv` (aktivitas S100 sampai S190, bertanda contoh). Berkas XER memakai langkah letakkan yang sama.

## Build and read the card {#steps}
1. Di **Proyek**, tekan **Jadwal baru**.
2. Tekan **Letakkan berkas**, lalu **Pilih berkas**, dan pilih `new-schedule-sample.csv`.
3. Tekan **Bangun jadwal**.
4. Baca kartu berjudul **DCMA 14 ketat**. Kartu itu menunjukkan berapa pemeriksaan yang lulus.
5. Tekan **Terima: buka sebagai proyek baru (versi 1)**.
6. Buka **Lab**, lalu **Validasi**, untuk membaca kesehatan proyek yang baru dibuka.

## What you should see {#result}
Kartu tetap di langkah hasil sampai Anda menerima. Terima membuka jadwal yang dibangun sebagai versi 1, dengan satu langkah urung. Meletakkan berkas di jendela beranda tidak menampilkan kartu ini; jendela **Jadwal baru** yang menampilkannya.
