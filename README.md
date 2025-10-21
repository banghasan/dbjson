# DB JSON Server

Aplikasi web service sederhana menggunakan Deno dan Hono untuk menyimpan setiap item JSON ke file terpisah (<uuid>.json).

Ringkasan singkat
- Penyimpanan: setiap item disimpan sebagai file JSON di folder `data_dir` (default `data`).
- Konfigurasi: `config.yml` di root proyek (port, data_dir, auth_code).
- Auth: endpoint Create/Update/Delete memerlukan header `Authorization` yang cocok dengan `auth_code` pada config (default: `raH4SiAbangHasan`).
- Public: endpoint Read (list/detail) bersifat publik.
- Atomic write: penulisan file dilakukan secara atomik (tulis file sementara lalu rename).

File penting
- `server.ts` — implementasi server (Hono).
- `config.yml` — konfigurasi contoh.

Contoh `config.yml`
```yml
port: 8000
data_dir: data
auth_code: raH4SiAbangHasan
```

Menjalankan server

Pastikan Deno terpasang. Jalankan dari folder proyek:

```sh
deno run --allow-net --allow-read --allow-write server.ts
```

Endpoint

- GET / → greeting singkat (Hallo World)
- GET /items → daftar semua item (publik)
- GET /items/:id → baca item (publik)
- POST /items → buat item baru (requires Authorization)
- PATCH /items/:id → partial update (requires Authorization)
- PUT /items/:id → replace penuh (requires Authorization)
- DELETE /items/:id → hapus item (requires Authorization)

Autentikasi

Untuk operasi yang memodifikasi data (POST/PATCH/PUT/DELETE) sertakan header:

```
Authorization: <auth_code_dari_config>
```

Default `auth_code` di `config.yml` adalah `raH4SiAbangHasan`.

Pretty / Stringify

Untuk output JSON yang di-pretty-print, tambahkan query param `pretty` atau `stringify`:

```
GET /items?pretty=1
GET /items/<id>?stringify=true
```

Contoh penggunaan (curl)

1) Create (butuh Authorization)

```sh
curl -i -X POST http://localhost:8000/items \
  -H "Content-Type: application/json" \
  -H "Authorization: raH4SiAbangHasan" \
  -d '{ "title": "Halo", "content": "Via Hono" }'
```

Response sukses (201):

```json
{
  "id": "<uuid>",
  "url": "http://localhost:8000/items/<uuid>",
  "data": { "title": "Halo", "content": "Via Hono" }
}
```

2) List (publik, pretty)

```sh
curl -i "http://localhost:8000/items?pretty=1"
```

Response:

```json
{
  "items": [
    { "id": "<uuid>", "data": { ... } },
    ...
  ]
}
```

3) Read detail (publik)

```sh
curl -i "http://localhost:8000/items/<uuid>"
```

4) Patch (partial update, membutuhkan Authorization)

```sh
curl -i -X PATCH http://localhost:8000/items/<uuid> \
  -H "Content-Type: application/json" \
  -H "Authorization: raH4SiAbangHasan" \
  -d '{ "content": "diubah" }'
```

5) Put (replace penuh, membutuhkan Authorization)

```sh
curl -i -X PUT http://localhost:8000/items/<uuid> \
  -H "Content-Type: application/json" \
  -H "Authorization: raH4SiAbangHasan" \
  -d '{ "title": "baru", "content": "seluruh objek" }'
```

6) Delete (membutuhkan Authorization)

```sh
curl -i -X DELETE http://localhost:8000/items/<uuid> \
  -H "Authorization: raH4SiAbangHasan"
```

Kesalahan & status code

- 400 — JSON invalid (payload tidak valid)
- 401 — Unauthorized (header Authorization tidak ada/keliru)
- 404 — Not Found (file/id tidak ada)
- 405 — Method Not Allowed
- 500 — I/O/internal server error

Catatan teknis singkat
- ID dibuat dengan `crypto.randomUUID()`.
- Parsing `config.yml` menggunakan `std/yaml` dari Deno std.
- Tidak memakai `data.json` sebagai indeks; setiap item adalah file terpisah `<data_dir>/<uuid>.json`.
- CORS: aplikasi mengizinkan method/headers yang dibutuhkan.

