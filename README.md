# MUSEE TOOL: tạo video AI Muse 2 và prompt cảnh quay theo ngách

**Tiếng Việt** | [English](#english)

App Windows giúp hai việc: viết lời nhắc (prompt) cảnh quay theo công thức cho bất kỳ ngách nào, và tạo video AI Muse 2 dài 10 giây bằng API Key của chính bạn. Hợp với người làm YouTube, TikTok, Shorts và kênh không lộ mặt.

![MUSEE TOOL: chọn ngách mẫu, cảnh gợi ý và lấy prompt cảnh quay](docs/anh/cong-thuc.png)

## Có gì trong app

| Mục | Dùng để |
|---|---|
| Công thức & Góc quay | Chọn ngách mẫu, bấm cảnh gợi ý, chỉnh góc quay, chuyển động máy, ánh sáng rồi lấy lời nhắc |
| Xây ngách của bạn | Trả lời 5 câu, app sinh 6 cảnh cho bất kỳ chủ đề nào. Lưu lại, xuất ra tệp để chia sẻ |
| Muse API | Thêm nhiều key, xem hạn mức từng key, tạo video, theo dõi Tất cả, Đang chạy, Hoàn tất, Lỗi |
| Thumbnail A/B/C | Ba lời nhắc ảnh bìa theo ba hướng khác nhau cho cùng một video |

Ba ngách mẫu có sẵn: **Địa lý, thiên nhiên hùng vĩ**, **Kinh dị, bí ẩn**, **Thủ công mỹ nghệ, thẩm mỹ**.

## Cài và chạy

**Cách dễ nhất, không phải cài gì:** nhận tệp `MUSEE-TOOL-<phiên bản>-windows.zip` (Windows 10, 11 bản 64 bit), giải nén cả tệp, bấm đúp `MO MUSEE TOOL.cmd`.

**Chạy từ mã nguồn:** cài [Node.js](https://nodejs.org) 20 trở lên, tải mã về, bấm đúp `chay.cmd`.

App mở ở `http://127.0.0.1:47920`. Sau đó:

1. Chưa có API Key thì vào **Muse API**, bấm **Mua API Key**. Đây là cửa hàng bên ngoài, mở trên Telegram.
2. Vào **Muse API**, dán key của bạn, bấm **Thêm key**. Địa chỉ máy chủ đổi được trong **Cài đặt**. Trong app, máy chủ này được gọi là **KVAPI**.

Không cần cài gói nào khác. Mỗi video 10 giây trừ 2 lượt trong key. App chỉ gửi khi bạn bấm **Tạo** hoặc **Tạo lại**. Có nhiều key mà key đang dùng hết lượt hoặc bị từ chối thì app tự chuyển sang key kế và báo cho bạn.

Tắt app: vào **Cài đặt**, bấm **Tắt app**. Cổng 47920 bị chương trình khác dùng thì app tự sang cổng kế, địa chỉ hiện trong cửa sổ chạy app.

![Mục Muse API: thêm API Key, xem hạn mức và tạo video AI Muse 2](docs/anh/muse-api.png)

## Công thức xây một ngách

Mỗi ngách là 6 nhịp: **mở bối cảnh, giới thiệu chủ thể, chi tiết cận, hành động chính, cao trào, kết**. Để có 6 cảnh, trả lời 5 câu (nên viết bằng tiếng Anh):

| Câu hỏi | Ví dụ |
|---|---|
| Chủ thể là ai, là gì? | a young barista |
| Ở đâu, lúc nào? | a small wooden coffee shop at dawn |
| Chủ thể làm gì? | pours hot water over fresh coffee grounds |
| Chi tiết nào đáng nhìn cận? | dark coffee drops falling into a glass jug |
| Khoảnh khắc mạnh nhất? | thick steam bursts upward as the last pour lands |

![Trả lời 5 câu để sinh 6 cảnh cho ngách của bạn](docs/anh/xay-ngach.png)

Ngách mẫu cũng chỉnh được: sửa từng cảnh rồi bấm **Lưu thành ngách của bạn**, bản mẫu vẫn giữ nguyên.

Muốn cảnh rõ và ổn định: mỗi cảnh một hành động, hành động bắt đầu ngay từ khung đầu, luôn ghi khung kết, không đòi chữ hay logo trong hình.

## Dữ liệu của bạn

- Key được mã hoá bằng Windows trên máy bạn, màn hình chỉ hiện 4 ký tự cuối.
- Bản ZIP: key, lịch sử, ngách riêng nằm trong `%LOCALAPPDATA%\MUSEE TOOL`, video nằm trong `Videos\MUSEE TOOL`. Cập nhật thì giải nén bản mới rồi mở, dữ liệu còn nguyên. Chuyển từ chạy mã nguồn sang bản ZIP: tắt app, chép mọi thứ trong `data/` sang `%LOCALAPPDATA%\MUSEE TOOL`. Giữ lại thư mục `library/`, vì lịch sử vẫn mở video cũ ở đó.
- Chạy từ mã nguồn: dữ liệu nằm trong `data/`, video trong `library/`. Git bỏ qua cả hai.
- App chỉ nghe trên máy bạn (`127.0.0.1`) và chỉ gửi key, lời nhắc, ảnh tham chiếu tới máy chủ API ghi trong **Cài đặt**. Video được tải từ địa chỉ mà máy chủ đó trả về; nếu địa chỉ ở nơi khác thì app không gửi key kèm theo.

Tạo gói ZIP để gửi người khác: `npm run goi` (kèm sẵn Node.js, chỉ lấy tệp đã commit). Đổi hoặc ẩn nút mua key: sửa `lien-ket.json`.

Kiểm mã: `npm test` (dùng API giả, không tốn lượt). Cấu trúc mã: [ARCHITECTURE.md](ARCHITECTURE.md).

Made by [DUCPT](https://ducpt.com/?utm_source=github&utm_medium=readme&utm_campaign=musee-tool): AI agent, tự động hoá và sản phẩm số cho doanh nghiệp một người.

---

## English

**MUSEE TOOL: Muse 2 AI video creation and shot prompts by niche.** A Windows app that does two things: writes shot prompts from a formula for any niche, and creates 10-second Muse 2 AI videos with your own API key. Made for YouTube, TikTok, Shorts and faceless channels.

| Section | What it does |
|---|---|
| Formula & Camera | Pick a sample niche, click a suggested scene, adjust angle, movement and light, copy the prompt |
| Build your niche | Answer 5 questions and get 6 scenes for any topic. Save them or export a file to share |
| Muse API | Add several keys, see each key's quota, create videos, track All, Running, Done, Failed |
| Thumbnail A/B/C | Three thumbnail prompts with three different angles for one video |

Sample niches: **geography and grand nature**, **horror and mystery**, **crafts and aesthetics**.

**Easiest way, nothing to install:** get `MUSEE-TOOL-<version>-windows.zip` (64-bit Windows 10 or 11), extract the whole file, double-click `MO MUSEE TOOL.cmd`.

**From source:** install [Node.js](https://nodejs.org) 20 or later, download the code, double-click `chay.cmd`.

The app opens at `http://127.0.0.1:47920`. Open **Muse API** and add your key. If you do not have one, press **Mua API Key** (Buy an API key); it opens an outside shop on Telegram. You can change the server address in **Cài đặt** (Settings). The app calls this server **KVAPI**. Each 10-second video costs 2 credits, and nothing is sent until you press **Tạo** (Create) or **Tạo lại** (Retry). If the current key runs out or is rejected, the app switches to your next key and tells you. The interface is in Vietnamese.

**Stop it:** open **Cài đặt** and press **Tắt app**. If port 47920 is taken, the app moves to the next one and shows the address in its window.

**The formula:** every niche has 6 beats: setting, subject, close detail, main action, climax, ending. You get them by answering five questions:

| Question | Example |
|---|---|
| Who or what is the subject? | a young barista |
| Where and when? | a small wooden coffee shop at dawn |
| What does it do? | pours hot water over fresh coffee grounds |
| Which detail deserves a close-up? | dark coffee drops falling into a glass jug |
| What is the strongest moment? | thick steam bursts upward as the last pour lands |

You can also edit a sample niche and save it as your own; the sample stays unchanged. Keep one action per scene, start mid-action, always describe the final frame, and do not ask for text or logos.

**Your data:** keys are encrypted by Windows on your machine and only the last 4 characters are shown. With the ZIP version, keys, history and your niches stay in `%LOCALAPPDATA%\MUSEE TOOL` and videos in `Videos\MUSEE TOOL`; to update, extract the new version and open it. Moving from source to the ZIP version: stop the app and copy everything in `data/` to `%LOCALAPPDATA%\MUSEE TOOL`. Keep the `library/` folder: your history still opens old videos from there. From source they stay in `data/` and `library/`, and git ignores both. The app listens on `127.0.0.1` only and sends your key, prompts and reference images only to the API server set in **Cài đặt**. Videos are downloaded from the address that server returns; if it is on another host, your key is not sent there.

**Build the ZIP:** `npm run goi` (bundles Node.js, uses committed files only). Change or hide the buy button in `lien-ket.json`.

**Tests:** `npm test` uses a fake API and costs no credits. Code structure: [ARCHITECTURE.md](ARCHITECTURE.md) (in Vietnamese).

Made by [DUCPT](https://ducpt.com/?utm_source=github&utm_medium=readme&utm_campaign=musee-tool): AI agents, automation and digital products for one-person businesses.
