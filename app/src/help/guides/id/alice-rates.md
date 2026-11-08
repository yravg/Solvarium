# Durasi dari laju produksi
keywords: laju, kuantitas, regu, durasi, contoh

## Goal {#goal}
Tetapkan durasi tugas dari kuantitas yang diselesaikan satu regu per hari kerja: kuantitas / (laju × regu).

## Open the sample {#sample}
Di **Proyek**, setel **Proyek demo** ke **Riverside Depot 30** lalu tekan **Buka demo**. Contoh bawaan ini punya regu dan belum punya kuantitas.

## Set one quantity and one rate {#steps}
1. Di Gantt, pilih **A3 Site clearing**.
2. Buka **Properti**, lalu **Properti aktivitas lengkap**.
3. Di halaman **Data**, isi **Volume [Sisa]** dengan 80 lalu tekan **OK**.
4. Buka **Model**, lalu **Metode**, lalu **Durasi dari laju**.
5. Di **Durasi dari laju produksi**, ketik 10 di samping **Laborers**. Biarkan regu lain kosong.
6. Tekan **Tetapkan durasi dari laju**.

## What you should see {#result}
Baris status berbunyi **1 durasi ditetapkan dari laju produksi**. A3 memakai 4 Laborers, jadi 80 / (10 × 4) adalah 2 hari kerja. Buka A3 lagi: **Durasi** menjadi 2 (semula 6). Tugas tanpa kuantitas tetap seperti semula.
