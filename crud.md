## Create

```sh
curl -X POST http://localhost:8000/items \
  -H "Content-Type: application/json" \
  -H "Authorization: raH4SiAbangHasan" \
  -d '{
    "title": "Rahasia",
    "content": "semua tentang rahasia",
    "author": "bangHasan"
  }'
  ```