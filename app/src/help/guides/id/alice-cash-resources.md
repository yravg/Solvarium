# Arus kas dan kebutuhan sumber daya
keywords: kas, pendanaan, sumber daya, puncak, contoh

## Goal {#goal}
Baca contoh arus kas, lalu lihat permintaan sumber daya terhadap kapasitas dan rencana yang diratakan.

## Cash flow {#cash}
1. Buka **Sumber daya dan biaya**, lalu **Fitur**, lalu **Biaya dan material**.
2. Buka **Funding, financing, cost of money and currencies**.
3. Alihkan sumber ke **Contoh House A**.
4. Buka tab **Arus kas**.

Catatan itu menyatakan House A adalah contoh hanya-baca, bukan bagian proyek Anda: tujuh tahap pendanaan, R$, mingguan. Kembali ke **Proyek ini** sebelum mengubah pendanaan Anda sendiri.

## Realistic needs {#needs}
1. Di **Proyek**, setel **Proyek demo** ke **Riverside Depot 30** lalu tekan **Buka demo**.
2. Buka **Sumber daya dan biaya**, lalu **Fitur**, lalu **Sumber daya**, lalu **Resource loading**.
3. Setel sakelar tampilan ke **Belum diratakan (CPM)**.
4. Buka **Tabel puncak** dan **Kelebihan beban**.

Permintaan di atas kapasitas sumber daya adalah kebutuhan nyata yang tidak muat pada rencana CPM. Grup di jendela ini adalah Sumber daya, Pusat, dan Departemen.

## Smoothing {#smooth}
Di jendela **Resource loading** yang sama, tekan **Ratakan sekarang**, lalu setel sakelar tampilan ke **Diratakan**. Tabel puncak menunjukkan beban setelah aktivitas ditunda sehingga tiap sumber daya muat pada kapasitasnya.

## Load resources by code {#code-load}
Berkas contoh adalah `/uploads/alice-examples/sample-resource-by-code.xer`: jadwal sintetis yang aktivitasnya memuat jenis kode contoh **Trade** (Earthworks, Piling, Other).
1. Letakkan berkas contoh di **Proyek** dan terima impor.
2. Buka **Penugasan** (cari di daftar Fitur menurut nama).
3. Di bawah baris Tambah, temukan **Muat menurut kode** dan setel **Kode aktivitas** ke **Trade**.
4. Untuk **Earthworks**, pilih sumber daya **EXC** dan biarkan unit kosong agar memakai bawaan sumber daya, atau ketik angka. Lakukan hal sama untuk **Piling** dengan **PIL**. Nilai yang dibiarkan pada **Tanpa sumber daya** dilewati.
5. Tekan **Muat sumber daya**.

Setiap aktivitas kerja dengan nilai kode itu mendapat penugasan (Earthworks 4 aktivitas, Piling 2). Milestone dan aktivitas yang sudah punya sumber daya itu dilewati, dan pesan menyebut jumlahnya. Unit kosong pada sumber daya tanpa bawaan ditolak, tidak ditebak. **Urungkan** membatalkan seluruh pemuatan dalam satu langkah.

## Area density {#area-density}
Kepadatan area adalah jumlah orang yang bekerja di tiap area pada tiap hari. Memakai berkas contoh yang sama, `/uploads/alice-examples/sample-resource-by-code.xer`, yang aktivitasnya memuat jenis kode contoh **Area** (North, South).
1. Letakkan berkas contoh di **Proyek**, terima impor, lalu buka **Sumber daya dan biaya**, **Fitur**, **Sumber daya**, lalu **Resource loading**.
2. Buka tab **Kepadatan area**. Baris di samping kotak batas menyebut asal area: blok kanvas lokasi bila proyek punya, jika tidak kode aktivitas bernama seperti lokasi (Area, Zone, Level, Floor), jika tidak WBS.
3. North memuncak pada 13 orang di hari 18 dan South pada 17 di hari 71. Peralatan tidak dihitung, hanya unit tenaga kerja dan regu.
4. Ketik **15** di **Batas orang per area**. South ditandai **Di atas batas** selama 3 hari; North tetap dalam batas.

Batang menunjukkan orang per hari tiap area, dengan batas sebagai garis putus-putus. Batas kosong tidak menandai apa pun. Batas disimpan bersama proyek dan **Urungkan** membatalkannya.
