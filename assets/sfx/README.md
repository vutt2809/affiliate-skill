# Hiệu ứng âm thanh cho video motion

Marker trong `voiceover.segments` → file có tên bắt đầu bằng tiền tố (xem `sfx` trong voice.config.mjs):

| Marker | Tên file | Ví dụ |
|---|---|---|
| `[cười]` | `laugh*.mp3` | `laugh-1.mp3`, `laugh-2.mp3` |
| `[cạch]` | `click*.mp3` | `click-1.mp3` |
| `[woa]` | `wow*.mp3` | `wow-1.mp3` |

Có nhiều file cùng tiền tố thì mỗi video bốc một file. Chưa có file thì marker được bỏ qua (có cảnh báo).
Chỉ dùng âm thanh bạn có quyền dùng (tự thu, thư viện miễn phí bản quyền).
