# AntiWidget — Google Antigravity (`agy`) Quota Dashboard & Widgets

Ứng dụng web Dashboard cục bộ kèm bộ Widget đa nền tảng (**iPhone, Android, Linux**) giúp theo dõi quota, model, tốc độ tiêu thụ và phân bổ context của **Google Antigravity CLI (`agy`)**.

## 🔒 Bảo mật & Ràng buộc
- **Không** dựng proxy trung gian, **không** chặn bắt (intercept) traffic của Antigravity.
- **Không** đọc, sao chép hay lưu trữ token/credentials đăng nhập.
- **Chỉ** thu thập dữ liệu qua lệnh CLI chính thức ở local:
  1. Lệnh chính: `agy usage --json`
  2. Fallback: `agy -p "/usage" --output-format json`
- Nếu lệnh `agy` chưa đăng nhập, lỗi hoặc không có sẵn, ứng dụng tự động fallback sang **Mock Data** (hiển thị badge cảnh báo rõ ràng, **không** ghi đè dữ liệu giả vào lịch sử thật trong SQLite).

## ✨ Tính năng chính
- **Backend Node.js (Express + SQLite `node:sqlite`)** gộp chung 1 port phục vụ cả API lẫn Web Dashboard build sẵn (không cần native C++ addons).
- **Overview Cards**: Theo dõi riêng quota **5 giờ** và **Tuần** cho từng nhóm model (`Gemini Models`, `Claude and GPT models`), kèm danh sách model thành viên, đồng hồ đếm ngược trực tiếp (1 giây) và đổi màu theo ngưỡng **Xanh / Vàng / Đỏ**.
- **Usage Trends & Dự báo tiêu thụ**: Biểu đồ Area/Line cho khung **24 giờ / 7 ngày**, tự động loại bỏ bước nhảy khi quota reset để ước tính tốc độ tiêu thụ (`%/giờ`) và so sánh ETA cạn quota với thời gian reset.
- **Quản lý Model & Ngưỡng cảnh báo**: Bảng mở rộng xem từng model con, nút **Refresh Now**, tùy chỉnh tần suất polling, ngưỡng Vàng/Đỏ chung hoặc riêng từng nhóm, lưu bền vững trong SQLite (`data/usage.db`), tự động dọn snapshot cũ (mặc định 30 ngày).
- **Thông báo cảnh báo (tùy chọn)**: Hỗ trợ Browser Notification và `notify-send` trên Linux khi quota xuống dưới ngưỡng Đỏ.
- **Phân tích `/context`**: Dán output text hoặc JSON từ lệnh `/context` trong TUI của `agy` (có nút dữ liệu mẫu & lưu `localStorage`) để vẽ biểu đồ tròn phân bổ **Rules, Skills, Subagents, Workflows, Plugins, MCP Tools** kèm thanh ngân sách **20,000 token**.
- **Đa ngôn ngữ trên Dashboard**: Chuyển đổi nhanh **Tiếng Việt / English** (mặc định Tiếng Việt).
- **Đồng bộ & Widget đa nền tảng**: Đồng nhất 1 cấu trúc JSON phẳng giữa `/api/usage/current` và Firebase Realtime Database (`PUT`) cho iOS Scriptable, Android Termux/KWGT, Linux GNOME Argos/Executor và Waybar.

## 🚀 Yêu cầu hệ thống
- **Node.js >= 22.5** (khuyến nghị Node 24 LTS — dùng sẵn `node:sqlite`)
- **Antigravity CLI (`agy`)** đã cài đặt & đăng nhập (tùy chọn — vẫn test được với Demo Mock Data nếu chưa đăng nhập)
- Công cụ cho widget Linux/Android: `curl`, `jq` (và `notify-send` nếu bật thông báo Linux)

## ▶️ Khởi chạy nhanh
```bash
# Chạy chế độ production (1 port duy nhất, tự tạo .env, cài deps và build UI nếu thiếu)
./start.sh

# Build lại frontend rồi chạy
./start.sh --build

# Chế độ phát triển (Backend + Vite dev server có hot-reload)
./start.sh --dev
```

Mặc định ứng dụng lắng nghe trên `http://0.0.0.0:3456` (có thể truy cập trực tiếp từ máy local, LAN hoặc Tailscale).

## ⚙️ Cấu hình `.env`
Sao chép `.env.example` thành `.env` (hoặc để `./start.sh` tự tạo):

| Biến | Mặc định | Mô tả |
| :--- | :--- | :--- |
| `HOST` | `0.0.0.0` | Địa chỉ lắng nghe (`127.0.0.1` nếu chỉ dùng nội bộ máy) |
| `PORT` | `3456` | Cổng HTTP chung cho API và Dashboard |
| `AGY_BIN` | `agy` | Tên hoặc đường dẫn file thực thi `agy` |
| `AGY_TIMEOUT_MS` | `15000` | Thời gian chờ tối đa mỗi lần gọi CLI (ms) |
| `POLL_INTERVAL_MINUTES` | `5` | Chu kỳ polling mặc định (phút) |
| `WARNING_THRESHOLD_PCT` | `50` | Ngưỡng cảnh báo Vàng (%) |
| `CRITICAL_THRESHOLD_PCT` | `20` | Ngưỡng cảnh báo Đỏ (%) |
| `RETENTION_DAYS` | `30` | Số ngày lưu lịch sử SQLite trước khi tự dọn |
| `DEMO_MOCK_MODE` | `false` | Bật sẵn chế độ dữ liệu Demo Mock khi khởi động |
| `LINUX_NOTIFY_ENABLED` | `false` | Bật cảnh báo `notify-send` khi quota dưới ngưỡng Đỏ |
| `API_TOKEN` | *(trống)* | Token bảo vệ API (tùy chọn, dùng header `Bearer` hoặc `?token=`) |
| `FIREBASE_DB_URL` | *(trống)* | URL Firebase Realtime Database để đồng bộ từ xa (trống = tắt) |
| `FIREBASE_DB_SECRET` | *(trống)* | Auth token/secret cho Firebase RTDB (không bao giờ lộ qua API) |
| `FIREBASE_NODE_PATH` | `/agy_usage/current.json` | Đường dẫn node JSON trên Firebase RTDB |

## 📡 Danh sách REST API
- `GET /api/health` — Kiểm tra trạng thái server, chế độ dữ liệu, trạng thái Firebase sync và yêu cầu `API_TOKEN`.
- `GET /api/usage/current` — Trả về JSON phẳng gọn nhẹ cho widget + cấu trúc `groups`/`buckets` cho Dashboard. Thêm `?mock=1` để xem dữ liệu mẫu.
- `GET /api/usage/history?range=24h|7d` — Trả về chuỗi dữ liệu vẽ biểu đồ, metadata và dự báo tốc độ tiêu thụ (`forecasts`).
- `POST /api/usage/refresh` — Ép gọi lại `agy usage --json` ngay lập tức.
- `GET /api/models` — Danh sách nhóm model, model thành viên, trạng thái và ngưỡng cảnh báo hiện tại.
- `GET /api/settings` / `PATCH /api/settings` — Đọc và cập nhật cài đặt (tần suất polling, ngưỡng Vàng/Đỏ chung & theo nhóm, số ngày lưu lịch sử, Demo Mock Mode, `notify-send`).

> Khi cấu hình `API_TOKEN`, gửi kèm header `Authorization: Bearer <token>` hoặc query `?token=<token>`.

## 🌐 Xem từ xa trên điện thoại (4G/5G)

### Cách 1: Tailscale (khuyến nghị — riêng tư, không cần cloud)
1. Cài **Tailscale** trên máy Linux và điện thoại (iOS/Android), đăng nhập cùng tài khoản.
2. Lấy IP Tailscale (`tailscale ip -4`, ví dụ `100.x.y.z`) hoặc MagicDNS hostname.
3. Mở dashboard trên điện thoại tại `http://100.x.y.z:3456`.
4. Đặt `API_URL` trong widget là `http://100.x.y.z:3456/api/usage/current` (nếu bật `API_TOKEN`, thêm `?token=YOUR_TOKEN`).

### Cách 2: Firebase Realtime Database (xem khi không bật VPN/Tailscale)
1. Tạo dự án trên Firebase Console → **Realtime Database** (chọn region gần bạn).
2. Điền vào `.env`:
   ```env
   FIREBASE_DB_URL=https://your-project-default-rtdb.asia-southeast1.firebasedatabase.app
   FIREBASE_DB_SECRET=YOUR_DB_SECRET_OR_AUTH_TOKEN
   FIREBASE_NODE_PATH=/agy_usage/current.json
   ```
3. Khởi động lại `./start.sh` (bắt buộc chạy để server đẩy snapshot đầu tiên lên Firebase — nếu chưa đẩy, Firebase sẽ trả về `null`).
4. Trỏ `API_URL` của widget tới **đầy đủ đường dẫn `.json`**: `https://your-project-default-rtdb.asia-southeast1.firebasedatabase.app/agy_usage/current.json` (không dùng URL gốc thiếu `.json`, vì sẽ trả về trang HTML thay vì JSON).
   - Nếu rule Firebase không mở public read, điền `FIREBASE_DB_SECRET` vào biến `FIREBASE_AUTH` của widget (hoặc thêm `?auth=YOUR_FIREBASE_DB_SECRET` cuối `API_URL`).
   - **Không** dùng `API_TOKEN` (của server local) khi gọi Firebase — các widget sẽ tự bỏ qua header `Bearer API_TOKEN` với domain `firebasedatabase.app` / `firebaseio.com` và tự nối `/agy_usage/current.json` nếu bạn lỡ nhập URL gốc.

> Lưu ý: Để đảm bảo an toàn, nên khóa rule ghi (`.write`) chỉ cho auth token/secret và chỉ mở đọc hợp lý cho widget cá nhân.

## 📱 Hướng dẫn cài Widget đa nền tảng

Tất cả widget dùng chung `API_URL` ở đầu file và hiển thị nhãn tiếng Anh ngắn gọn để tránh lỗi font/encoding trên thanh bar.

### 1. iPhone (`widgets/ios/antigravity-widget.js` — Scriptable)
1. Cài ứng dụng **Scriptable** từ App Store.
2. Tạo script mới, dán toàn bộ nội dung `widgets/ios/antigravity-widget.js`.
3. Sửa biến `API_URL` ở đầu script:
   - Nếu dùng LAN/Tailscale: `http://<IP>:3456/api/usage/current` (kèm `API_TOKEN` nếu server có bật bảo vệ).
   - Nếu dùng Firebase RTDB: `https://<project>.firebasedatabase.app/agy_usage/current.json`, **để trống** hoặc bỏ qua `API_TOKEN` và điền `FIREBASE_AUTH` nếu database khóa đọc.
   - Tùy chọn điền `DASHBOARD_URL` để chạm vào widget mở thẳng trang web Dashboard (tránh mở URL Firebase có `?auth=...`).
4. Chạy thử trong app để xem preview.
5. Ra màn hình chính → thêm widget **Scriptable** (cỡ **Small** hoặc **Medium**) → giữ chọn **Edit Widget** → chọn script vừa tạo.
- Widget có sẵn cache cục bộ: nếu mất mạng tạm thời vẫn hiện dữ liệu gần nhất kèm ký hiệu `CACHE`.
- Nếu thấy lỗi `HTML instead of JSON`, kiểm tra lại đuôi `/agy_usage/current.json`; nếu thấy `Firebase has no data yet`, hãy chạy `./start.sh` trên máy tính trước.

### 2. Android — Termux:Widget (`widgets/android/termux-widget.sh`)
1. Cài **Termux** và **Termux:Widget** (từ F-Droid).
2. Trong Termux:
   ```bash
   pkg install -y curl jq
   mkdir -p ~/.shortcuts
   cp widgets/android/termux-widget.sh ~/.shortcuts/agy-quota
   chmod +x ~/.shortcuts/agy-quota
   ```
3. Sửa `API_URL` trong `~/.shortcuts/agy-quota` (hoặc đặt biến môi trường `API_URL`).
4. Thêm widget **Termux:Widget** ra màn hình chính và chạm vào `agy-quota` để xem.

### 3. Android — KWGT (`widgets/android/kwgt-formulas.txt`)
1. Mở **KWGT**, tạo Global Variable tên `api` với giá trị `API_URL` của bạn.
2. Copy-paste các công thức `wg()` trong `widgets/android/kwgt-formulas.txt` cho % còn lại, thời gian reset, nhãn trạng thái và công thức màu (`#22C55E` / `#EAB308` / `#EF4444`).

### 4. Linux — GNOME Argos / Executor (`widgets/linux/argos-agy.5m.sh`)
1. Cài extension **Argos** (hoặc **Executor**) trên GNOME.
2. Sao chép script vào thư mục Argos:
   ```bash
   mkdir -p ~/.config/argos
   cp widgets/linux/argos-agy.5m.sh ~/.config/argos/agy.5m.sh
   chmod +x ~/.config/argos/agy.5m.sh
   ```
3. Thanh top bar sẽ hiện dạng `● AGY 99%/86%`, click vào để xem chi tiết từng nhóm, giờ reset, nút **Refresh Quota Now** và **Open Dashboard**.

### 5. Linux — Waybar (`widgets/linux/waybar-agy.sh` + `waybar-config.jsonc`)
1. Sao chép script:
   ```bash
   mkdir -p ~/.config/waybar/scripts
   cp widgets/linux/waybar-agy.sh ~/.config/waybar/scripts/
   chmod +x ~/.config/waybar/scripts/waybar-agy.sh
   ```
2. Dán khối `"custom/agy"` và CSS mẫu từ `widgets/linux/waybar-config.jsonc` vào cấu hình Waybar của bạn rồi reload (`pkill -SIGUSR2 waybar`).

## 🧪 Kiểm thử
```bash
# Chạy unit & API integration tests (backend + contextParser)
node --no-warnings=ExperimentalWarning --test backend/test/backend.test.js

# Build kiểm tra Frontend
cd frontend && npm run build

# Kiểm tra cú pháp các script widget
bash -n start.sh widgets/android/termux-widget.sh widgets/linux/argos-agy.5m.sh widgets/linux/waybar-agy.sh
node --check widgets/ios/antigravity-widget.js
```
