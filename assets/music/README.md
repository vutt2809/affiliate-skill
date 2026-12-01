# Nhạc nền

Bỏ file mp3 vào thư mục này. Tên file bắt đầu bằng loại nhạc, theo style của video (xem `MUSIC_BY_STYLE` trong `scripts/assemble.mjs`):

| Tiền tố | Dùng cho style |
|---|---|
| `funny-` | motion, hai_huoc |
| `upbeat-` | motion, lifestyle, pov |
| `chill-` | cinematic, cam_xuc, lifestyle, pov |
| `epic-` | drama, cinematic |
| `mystery-` | drama |
| `sad-` | cam_xuc |

Ví dụ: `chill-1.mp3`, `upbeat-nhac-sang.mp3`. Có nhiều file cùng loại thì mỗi video bốc một file.

Nhạc cần ghi công (CC BY…) thì thêm `credits.json` cùng thư mục, dạng `{"chill-1.mp3": "Tên bài - Tác giả (CC BY 4.0)"}`. Dòng ghi công được tự chèn vào mô tả bài đăng.

Không có file nào thì video ra không có nhạc nền (không lỗi). Chỉ dùng nhạc bạn có quyền dùng. Muốn dùng kho nhạc ở chỗ khác thì đổi `assemble.musicDir` trong `affiliate.config.mjs`.
