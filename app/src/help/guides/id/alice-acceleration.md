# Percepat ke tanggal target
keywords: percepat, target, urutan, biaya terendah, contoh

## Goal {#goal}
Perpendek jadwal dengan himpunan pemotongan terkecil yang memenuhi tanggal kontrak, pemotongan termurah lebih dulu.

## Open the sample {#sample}
Di **Proyek**, setel **Proyek demo** ke **Riverside Depot 30** lalu tekan **Buka demo**.

## Run the least-cost sequence {#steps}
1. Buka **Proyek**, lalu **Pengaturan**.
2. Di **B · Tanggal kontrak**, tekan **⤓ Impor dari register kontrak**. Pada demo ini register mengisi tanggal tonggak.
3. Buka **Sumber daya dan biaya**, lalu **SolvaCost**, lalu **Kandidat**.
4. Nyalakan **Mulai dari urutan biaya terendah**.
5. Buka tab samping **Urutan**. Keterangannya **termurah dahulu · berhenti di target**.
6. Tekan **Jadikan rencana** bila pemotongan itu ingin dipakai pada jadwal.

## What you should see {#result}
Bila tanggal target ada di register, urutan berhenti dengan **Target {date} tercapai di {wd} hk**. Baris yang tidak dipakai urutan menampilkan **tak perlu · target tercapai**. Jika impor dilewati, barisnya **Tidak ada tanggal target di register: proses berlanjut sampai tidak ada hasil**.
