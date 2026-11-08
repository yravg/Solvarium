# Percepat ke tanggal target
keywords: percepat, target, urutan, biaya terendah, contoh

## Goal {#goal}
Pilih selesai proyek atau sebuah tonggak, lalu tanggal target atau jumlah hari lebih awal. Alat ini mencari himpunan aktivitas termurah untuk dipotong. Batas grup, bila diisi, adalah pemendekan maksimum untuk aktivitas pada WBS atau kode aktivitas itu.

## Open the sample {#sample}
Di **Proyek**, setel **Proyek demo** ke **Riverside Depot 30** lalu tekan **Buka demo**.

## Run targeted optimization {#steps}
1. Buka **Sumber daya dan biaya**, lalu **SolvaCost**, lalu **Kandidat**.
2. Di **Optimasi tertarget**, pilih **Selesai proyek** atau **Tonggak**. Jadwal tanpa tonggak hanya menawarkan selesai proyek.
3. Isi berapa hari lebih awal tujuan harus selesai, atau beralih ke **Tanggal** dan isi tanggal target.
4. Opsional: ketik persen maksimum pada sebuah grup. Biarkan grup kosong bila tanpa batas.
5. Tekan **Cari himpunan**. Selama proses berjalan, tombolnya berbunyi **Mencari himpunan…**.
6. Hasilnya menampilkan **tercapai** atau **tidak tercapai**, hari yang didapat, biaya tambahan, dan setiap aktivitas beserta id, nama, hari yang dipotong, serta biaya.

## What you should see {#result}
Target yang terjangkau berhenti pada **tercapai** dan hanya menampilkan aktivitas yang dipotong. Target yang tidak terjangkau menulis **tidak tercapai** dan menampilkan hasil terbaik. Tanpa biaya crash, baris biayanya berbunyi **tidak ada data biaya, diurutkan menurut hari**. Bila proses tidak bisa mulai, baris merah di bawah tombol menjelaskan penyebabnya.
