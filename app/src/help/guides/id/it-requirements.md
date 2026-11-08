# Persyaratan TI
keywords: ti, firewall, daftar izinkan, proksi, vpn, port, masuk, discovery

## Host yang diizinkan {#hosts}
Izinkan host yang disebut `DOMAIN` di `deploy/.env.example` dan host yang disebut `APP_URL` (tautan di email, dan cookie Secure). Templat mengosongkan keduanya. Berkas yang sama mencatat nama yang dimaksud `solvarium.yraveragehub.io`. Pengembangan lokal memakai `localhost`. Solvarium tidak menambahkan host lain miliknya sendiri. Bila masuk Google dinyalakan, peramban juga membuka `accounts.google.com`, alamat yang tertulis di `server/index.mjs`.

## Port {#ports}
Situs publik memakai `HTTP_PORT` 80 dan `HTTPS_PORT` 443 dari `deploy/.env.example`. Caddy (`deploy/caddy/Caddyfile.on`) meneruskan ke aplikasi di port 33033, `PORT` bawaan di `deploy/serve.mjs`. Port itu tidak dipublikasikan sendiri. Instans pratinjau memakai port 8081 (`docs/ops/DEPLOY.md`). PostgreSQL, bila basis data bawaan menyala, mendengar di `127.0.0.1` port 5432 (`POSTGRES_PORT`) dan harus tetap di luar jaringan kantor.

## Pembaruan langsung {#live}
Solvarium tidak membuka WebSocket. Pembaruan langsung memakai aliran server-sent events, `GET /api/orgs/:org/stream`, lewat EventSource peramban (`app/src/workspace/logic/collab.js`). Bila aliran terblokir, layar yang sama melakukan polling. Proksi harus mengizinkan respons panjang bertipe `text/event-stream` dan tidak boleh menahannya.

## Proksi dan VPN {#proxy}
Peramban harus menjangkau host situs di port 443. VPN harus merutekan host itu. Proksi yang memeriksa TLS harus memercayai sertifikat situs. `BUILD_CA_FILE` di `deploy/.env.example` hanya untuk build image, bukan untuk situs yang berjalan. WebSocket tidak diperlukan. Batas waktu diam pada proksi harus cukup panjang untuk aliran peristiwa, atau layar kembali ke polling.

## Apa yang keluar dari peramban {#data}
Tanpa akun, jadwal tetap di peramban. Setelah masuk, rekaman organisasi disimpan di server pada `APP_URL`. Halaman boleh memanggil penyedia model di host https mana pun, atau di localhost, karena `connect-src` di `deploy/serve.mjs` mengizinkannya. Kunci model organisasi tetap di server dan tidak ada di unduhan data. Masuk tunggal mengirim peramban ke penerbit yang disimpan pemilik. Rahasia klien hanya ditulis dan tidak pernah kembali.
