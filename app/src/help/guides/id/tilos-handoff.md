# Serahkan jadwal ke TILOS
keywords: tilos, ekspor, jadwal linier, serah terima

## Ekspor P6 XML {#export}
Solvarium menulis jadwal yang terbuka sebagai P6 XML.

1. Buka **Rencana**, lalu **Berkas**, lalu **Ekspor**. Judul menu adalah **Export schedule**.
2. Pilih **Export dialog: every format, fidelity report…**.
3. Pilih **P6 XML**.
4. Bila suatu awal lebih lambat dari yang diizinkan logika, centang **Pertahankan tanggal Solvarium di P6**. Biarkan mati dan berkas tidak berubah. Laporan fidelitas menyebut berapa batasan Start On or After yang ditambahkan. Aktivitas yang sudah punya batasan dibiarkan apa adanya dan disebut di peringatan.
5. Tekan **Ekspor .xml**.

Jendela yang sama terbuka dari **Proyek**, lalu **Export**.

## Apa yang dibawa berkas {#carries}
Penulis P6 XML menyertakan:

- Kalender, dengan sif mingguan dan pengecualian hari libur.
- Awal proyek, Data Date, selesai terjadwal, dan tanggal harus-selesai bila ada.
- Setiap kode dan nama WBS.
- Aktivitas, dengan tipe, status, durasi dalam jam, Early Start, Early Finish, tanggal lambat, float total, tanggal aktual dan sisa tanggal awal.
- Hubungan FS, SS, FF dan SF, dengan lag dalam jam.
- Sumber daya dan penugasan terencana.
- Batasan primer dan sekunder. Dengan **Pertahankan tanggal Solvarium di P6** dicentang, awal yang lebih lambat ditulis sebagai Start On or After pada Early Start itu.

## Apa yang tidak ikut {#left}
Penulis P6 XML tidak menulis:

- Kode aktivitas atau bidang pengguna.
- Biaya, tarif sumber daya atau pos pengeluaran.
- Buku catatan.
- Float bebas. Aktivitas hanya membawa float total.
- Tanggal yang tersimpan pada hubungan ke proyek lain. Hubungan itu disebut dalam peringatan. Baris hubungan menyimpan tipe dan lag.
- Proyek baseline kedua.
