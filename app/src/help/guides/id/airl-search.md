# Leveling AIRL dan ⚙ pengaturan Search
keywords: airl, level, leveling, optimasi, optimize, pencarian, search, pengaturan, aturan prioritas, seed, sumber daya

## Level jadwal {#level}
Tekan **Level · AIRL** di header. AIRL menggeser aktivitas agar tidak ada sumber daya yang dipakai melebihi kapasitasnya pada hari mana pun, dengan tetap menjaga setiap tautan logika. Finish CPM adalah batas bawah: finish hasil leveling bisa menyamainya tetapi tidak pernah lebih cepat.

## Bandingkan CPM dan AIRL {#compare}
Chip di samping Level mengganti tampilan, dan ekspor, antara jadwal CPM (belum di-level) dan jadwal hasil leveling AIRL.

## Optimasi {#optimize}
**Optimize** mencari finish hasil leveling yang lebih pendek (atau biaya lebih rendah) dari rencana saat ini. Grafik menampilkan hasil terbaik selama pencarian berjalan.

## ⚙ Pengaturan Search {#search}
Buka dengan ▾ di samping Optimize.
- **Objective**: Waktu atau Biaya. Dataset ARCL hanya waktu.
- **Search effort**: berapa lama pencarian berjalan.
- **Priority rule**: LST, LFT, SLK, ES atau MTS (successor total terbanyak). Aturan ini langsung mengurutkan ulang rencana.
- **SA iterations** dan **Samples**: kosongkan untuk anggaran otomatis.
- **Seed**: seed yang sama memberi hasil yang sama pada jadwal yang sama.
- **Dependency links**: aktif menjaga setiap tautan logika selama pencarian.
Perubahan selain aturan berlaku pada Optimize berikutnya.
