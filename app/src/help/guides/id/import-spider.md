# Impor jadwal Spider Project
keywords: spider, spider project, json, teks tab, impor, import, jalan

## Ekspor dari Spider Project {#export}
Di Spider Project, ekspor proyek sebagai JSON, atau sebagai teks yang dipisah tab. Kedua format membawa aktivitas, durasi, tautan dan sumber daya.

## Buka file {#open}
Jatuhkan file `.json` atau teks pada jendela aplikasi, atau pilih **⋯ > Import file…**. Panel impor menampilkan jenis "SPJ" dengan jumlah data yang terbaca.

## Yang perlu dicek {#check}
- Jenis tautan dan lag terbawa sebagai FS, SS, FF dan SF dengan lag dalam hari.
- Sumber daya tetap memakai nama dan kapasitasnya, jadi leveling AIRL bisa langsung memakainya.
- Tab Projects punya lima demo jalan 1 km dari Spider Project untuk mencoba format ini lebih dulu.

## Leveling dan yang dihitungnya {#level}
Tanda panah di samping **Level · AIRL** menawarkan penjadwalan berkendala sumber daya milik Spider (Spider RSC). Penggunaan sumber daya dan jumlah kelebihan kapasitas sudah mencakup anggota kru dan anggota kelompok keahlian yang dipilih aturan Spider.
- Beban yang berubah menurut waktu (penugasan bertanda Variable = Yes di file) tidak dimodelkan. Beban itu dicatat sebesar Number × Load selama seluruh durasi, dan chip di header (misalnya "1 beban variabel") menunjukkan berapa penugasan yang terpengaruh.
- Drag RSC membutuhkan satu kali leveling per aktivitas. Perhitungan berjalan di latar belakang dengan bilah kemajuan dan tombol Batal, sehingga aplikasi tetap bisa dipakai.
