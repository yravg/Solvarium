# Kalender lembur
keywords: lembur, kalender, jam, resep, contoh

## Goal {#goal}
Ubah operasi 9 jam menjadi satu hari kerja dengan menerapkan kalender lembur 10 jam.

## Open the sample {#sample}
Berkas contoh adalah `/uploads/alice-examples/sample-overtime-recipes.csv`. Isinya satu operasi, **Sample excavate**, 9 jam, pada resep **Sample footing**.

## Apply the overtime calendar {#steps}
1. Buka **Model**, lalu **Metode**, lalu **Buka Recipe Matrix**.
2. Tekan **Buka Recipe Matrix** dan pilih `sample-overtime-recipes.csv`.
3. Pada baris **Sample excavate**, setel **Kalender** ke **Overtime Calendar**.
4. Tekan **Terapkan ke jadwal**.
5. Pilih **Sample excavate**, buka **Properti aktivitas lengkap**, dan baca **Durasi** di halaman **Data**.

## What you should see {#result}
Baris status berbunyi **Jadwal dibangun ulang dari resep**. Sembilan jam pada **Default Calendar** (8 jam sehari) adalah 2 hari kerja. Pada **Overtime Calendar** (10 jam sehari) 9 jam yang sama adalah 1 hari kerja, jadi **Durasi** menjadi 1.
