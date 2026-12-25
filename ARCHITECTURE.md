# Kiến trúc MUSEE TOOL

## 1. Dự án là gì
App web chạy trên máy người dùng: công thức cảnh quay theo ngách, tạo video Muse 2 qua API Key riêng, lời nhắc thumbnail. Chạy bằng `chay.cmd` hoặc `npm start`, địa chỉ `http://127.0.0.1:47920`. Không có gói npm phụ thuộc.

## 2. Sơ đồ
```mermaid
flowchart LR
  N[Người dùng] --> T[Trình duyệt: public/]
  T -->|127.0.0.1| M[server.js]
  M --> C[cong-thuc/: ngách mẫu, khung 6 nhịp]
  M --> A[muse_api.js]
  A --> D[(data/: key mã hoá, sổ việc)]
  A --> V[(library/: video)]
  A -->|HTTPS, Bearer key| K[Máy chủ API]
```

## 3. Quy trình chính
1. Chọn ngách mẫu hoặc trả lời 5 câu để sinh 6 cảnh (`public/cong-thuc.js`).
2. Ghép cảnh thành lời nhắc một dòng, đưa sang mục Muse API. Bước này chưa gửi gì.
3. Bấm Tạo: ghi sổ trước, gửi sau, hỏi kết quả, tải video về `library/muse-api/clip/`.

## 4. Thành phần
| Tệp | Việc |
|---|---|
| `server.js` | Phục vụ trang, ngách riêng, cài đặt, xem video, nạp lại mã khi bấm F5, tắt app |
| `muse_api.js` | Key, hạn mức, sổ việc, gửi, đối chiếu, tải |
| `public/cong-thuc.js` | Công thức dùng chung cho giao diện và bài kiểm |
| `public/app.js`, `index.html`, `style.css` | Giao diện |
| `cong-thuc/ngach-mau.json` | Ba ngách mẫu, mỗi ngách 6 cảnh |
| `cong-thuc/khung.json` | Khung 6 nhịp, góc quay, chuyển động, ánh sáng, phong cách, thumbnail |
| `lien-ket.json` | Liên kết của nút Mua API Key; để trống `url` thì ẩn nút |
| `dong-goi.js`, `huong-dan.txt` | `npm run goi`: gói ZIP kèm Node.js chính thức (đối chiếu mã băm với nodejs.org) |
| `docs/anh/` | Ảnh trong README; `anh-chia-se.png` 1280x640 là ảnh xem trước khi chia sẻ link kho |
| `tests/` | `npm test` chạy bốn bài cùng lúc với API giả |

## 5. Dữ liệu và luật phải giữ
- Bản ZIP (có `runtime/node.exe`): `data/` là `%LOCALAPPDATA%\MUSEE TOOL`, `library/` là `Videos\MUSEE TOOL`. Mở bản mới thì bản cũ đang chạy tự tắt, trừ khi đang gửi hay tải video.
- Mỗi thư mục dữ liệu chỉ một app được dùng, giữ bằng named pipe trong `server.js`. Khác thư mục dữ liệu thì chạy song song ở cổng kế.
- `data/muse-api-keys.json`: key mã hoá DPAPI theo người dùng Windows. Không trả key thô ra giao diện hay nhật ký.
- `data/muse-api-viec.json`: lịch sử video, app không tự xoá. `data/muse-api-anh/`: ảnh tham chiếu đã gửi, để Tạo lại. `data/ngach-rieng.json`, `data/cai-dat.json`: người dùng tự tạo.
- Tệp trong `data/` hỏng thì báo lỗi, không ghi đè và không lùi về máy chủ API mặc định.
- Một yêu cầu chỉ trả lượt một lần: đứt mạng thì đối chiếu với máy chủ API, không tự gửi lại. "Tạo lại" chỉ gửi mới khi chắc lần trước đã hỏng.
- Máy chủ chỉ nghe `127.0.0.1`, từ chối Host và Origin lạ, chỉ đọc `.mp4` có trong sổ việc.
- `data/` và `library/` không lên git; chạy `npm test` trước mỗi lần đưa lên, trong đó `tests/khong-lo.js` quét key, email, đường dẫn cá nhân (không có gì tự chạy thay bạn).

## 6. Giới hạn đang biết
- Chỉ chạy trên Windows (mã hoá key và mở thư mục dùng thành phần của Windows). Key đã mã hoá không mở được trên máy khác: dán lại key là dùng tiếp.
- Hai video cùng lời nhắc nhưng khác ảnh, cùng đứt mạng ngay sau khi gửi, có thể kẹt ở "Đang đối chiếu". Nên đặt lời nhắc khác nhau cho mỗi ảnh.

## 7. Nhật ký thay đổi
| Ngày | Phiên bản | Đổi gì |
|---|---|---|
| 25/12/2026 | 1.1.0 | Nút Mua API Key, hướng dẫn 3 bước lần đầu, gói ZIP chạy không cần cài Node, dữ liệu nằm ngoài thư mục app |
| 25/12/2026 | 1.0.0 | Bản đầu |
