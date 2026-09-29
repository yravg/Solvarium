# Impor workbook Gantt Excel
keywords: excel, xlsx, xlsm, gantt, workbook, kapal, impor, import

## Workbook yang didukung {#supported}
SchedMate membaca workbook Gantt Excel (`.xlsx` dan `.xlsm`) dengan satu baris per aktivitas beserta tanggal atau durasinya, termasuk tata letak vessel-Gantt.

## Buka file {#open}
Jatuhkan workbook pada jendela aplikasi, atau pilih **⋯ > Import file…**. Panel impor menampilkan jenis "XLSX" dan sheet yang dibaca.

## Setelah impor {#after}
- Cek tab Gantt: batang mengikuti tanggal di workbook.
- Workbook tidak punya tautan logika kecuali mencantumkan predecessor. Tambahkan tautan di tab Data sebelum leveling, atau CPM tidak punya apa pun untuk diikuti.
- Simpan di tab Projects agar tersimpan sebagai proyek dengan versi.
