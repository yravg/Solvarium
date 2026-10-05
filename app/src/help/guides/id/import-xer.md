# Impor file P6 .xer
keywords: p6, primavera, xer, xml, impor, import, batasan, kalender

## Buka file {#open}
Jatuhkan file `.xer` di mana saja pada jendela aplikasi, atau pilih **⋯ > Import file…** di header. P6 XML dan MS Project XML (`.xml`) diimpor dengan cara yang sama.

## Baca panel impor {#panel}
Panel impor terbuka di kanan atas. Panel ini mencantumkan proyek, Data Date, jumlah aktivitas, relasi, sumber daya dan kalender, serta tanda untuk apa pun yang harus diubah Solvarium. Buka scorecard dari panel untuk melihat kesehatan jadwal file sebelum Anda mengerjakannya.

## Apa yang ikut terbawa {#carries}
- Aktivitas, WBS, relasi dengan lag (FS, SS, FF, SF) dan kalender beserta pengecualiannya.
- Batasan primer dan sekunder. Batasan tampil sebagai "diterapkan" di ringkasan impor.
- Aktual sampai Data Date, dengan logika yang dipertahankan.
- Aktivitas level-of-effort (LOE).

## Simpan sebagai proyek {#save}
File yang diimpor adalah salinan kerja. Simpan di tab Projects untuk menyimpan versi per Data Date. File dari proyek yang sudah ada disimpan sebagai versi berikutnya.

## Saat impor gagal {#errors}
File kosong, format yang tidak didukung, atau file rusak ditolak dengan pesan sederhana yang menyebut alasannya. Dalam hal itu tidak ada yang diimpor. Pastikan file bisa dibuka di P6, lalu ekspor lagi.
