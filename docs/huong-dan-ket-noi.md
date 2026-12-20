# Hướng dẫn kết nối & lấy URL Server Vux

Tài liệu này giúp Học sinh và Giáo viên biết **khi nào cần nhập URL**, **lấy URL ở đâu**, và **xử lý nhanh các lỗi kết nối thường gặp** khi sử dụng Vux (`https://donutneverdie5-a11y.github.io/vux/`).

---

## Phần A — Hướng dẫn theo từng nhóm người dùng

### 1. Khi nào KHÔNG CẦN nhập URL?

Bạn **không cần** cài đặt hay nhập URL Server Vux trong các trường hợp sau:

- **Tự học / ôn tập cá nhân trên 1 máy:**
  - Chọn chế độ `⚡ Web Độc lập`.
  - Hoặc Học sinh bấm thẳng `🎓 Tôi là Học sinh` → nhập **Họ tên & Lớp** → **Vào làm bài ngay**.
- **Giáo viên giao bài không cần máy chủ (Cách B):**
  - Giáo viên bấm `🔗 Giao đề` để tạo link `#share=v1...` rồi gửi qua Zalo / Messenger cho học sinh.
  - Học sinh làm bài xong sẽ nhận được mã phiếu điểm `VUX-KQ1...`, gửi lại cho giáo viên dán vào mục `📥 Nhập phiếu điểm HS`.

---

### 2. Học sinh lấy `URL Server Vux` ở đâu?

Học sinh lấy URL trực tiếp từ **Giáo viên bộ môn** theo một trong hai cách:

1. **Cách nhanh nhất (Khuyên dùng):** Mở thẳng **Link Phòng học Online** do giáo viên gửi (dạng `https://donutneverdie5-a11y.github.io/vux/?server=https://...`). Trang web sẽ **tự động điền URL và kết nối** vào phòng học.
2. **Nhập thủ công:** Dán địa chỉ server giáo viên cung cấp vào ô kết nối:
   - Link Online tạm thời: `https://xxxx.lhr.life`
   - Link Cloud cố định: `https://ten-lop.onrender.com`
   - Link mạng LAN phòng máy: `http://192.168.1.x:3456` *(chỉ mở trực tiếp trên thanh địa chỉ trình duyệt khi dùng chung Wi-Fi/LAN)*.

---

### 3. Giáo viên lấy `URL Server Vux` ở đâu để cả lớp kết nối & tải đề?

Khi cần đồng bộ bài làm cả lớp theo thời gian thực hoặc dùng tính năng tải đề từ Web / PDF / Word, giáo viên chọn 1 trong 3 cách sau:

#### Cách 1: Chạy Online miễn phí nhanh trên máy tính / Termux
1. Mở terminal tại thư mục dự án, chạy:
   ```bash
   pnpm install
   pnpm run online-server
   ```
2. Chờ terminal in ra dòng:
   `DISCOVERY_UPDATED https://xxxx.lhr.life` *(địa chỉ này cũng được lưu trong `public/server-discovery.json`)*.
3. Dùng URL `https://xxxx.lhr.life` đó để kết nối, hoặc bấm `🔗 Giao đề` → `📋 Sao chép Link Server` để gửi cho học sinh.

#### Cách 2: Treo Cloud 24/7 cố định miễn phí trên Render.com
1. Repo đã có sẵn `Dockerfile` và `render.yaml`.
2. Đưa repo lên Render (chọn **Blueprint** hoặc **Web Service**) và bấm **Deploy**.
3. Sau khi deploy xong, nhận URL cố định dạng `https://ten-app.onrender.com` rồi dán vào nút `⚡ Web Độc lập / 🖥️ Server Vux`.

#### Cách 3: Dùng mạng Wi-Fi / LAN phòng máy nội bộ
1. Chạy server nội bộ trên máy giáo viên (cổng mặc định `3456`):
   ```bash
   node server.js
   ```
2. Xem địa chỉ IP LAN của máy giáo viên:
   - **Windows:** chạy `ipconfig`
   - **Linux / Mac / Termux:** chạy `ip a` hoặc `ifconfig`
   - Ví dụ kết quả: `http://192.168.1.10:3456`.
3. **Lưu ý cực quan trọng:** Các máy học sinh cùng mạng Wi-Fi cần **gõ trực tiếp** `http://192.168.1.10:3456` lên thanh địa chỉ trình duyệt (hoặc mở trong AntiGem Mini App). **KHÔNG** dán link `http://192.168...` vào trang `https://donutneverdie5-a11y.github.io/vux/` vì trình duyệt sẽ chặn lỗi **Mixed Content** (`https` gọi `http` LAN).

---

### 4. Giáo viên lấy URL ở mục AI & Tải đề đa nguồn ở đâu?

- **`Base URL` AI FreeLLMAPI:**
  - Mặc định là `http://localhost:3001/v1` khi chạy cổng FreeLLMAPI trên máy (model `auto`).
  - Hoặc chuyển sang **Google Gemini** bằng cách lấy API key tại `aistudio.google.com`.
- **Ô dán URL tải đề (sau khi đã kết nối Server Vux):**
  - Dán link bài viết công khai từ các trang phổ biến như `thuvienvatly.com`, `vietjack.com`, `tailieuhoc.vn`, `loigiaihay.com`, `hoc247.net`, `thi.tuyensinh247.com`.
  - Hoặc dán link trực tiếp tới tệp `.pdf` / `.docx`.

---

### 5. Bảng xử lý nhanh 4 lỗi thường gặp

| Hiện tượng / Lỗi | Nguyên nhân | Cách khắc phục nhanh |
| :--- | :--- | :--- |
| **Không kết nối được IP LAN (`192.168...`) từ trang `github.io`** | Trình duyệt chặn **Mixed Content** (`https` gọi `http` nội bộ). | Mở trực tiếp `http://192.168.1.x:3456` trên thanh địa chỉ trình duyệt (hoặc dùng trong AntiGem Mini App), không dán vào trang `https://...github.io/vux/`. |
| **Link `.lhr.life` hôm trước dùng được, hôm nay báo lỗi** | Tunnel `.lhr.life` tự đổi địa chỉ mỗi lần tắt máy hoặc khởi động lại server. | Chạy lại `pnpm run online-server` để lấy link `https://xxxx.lhr.life` mới và gửi lại cho học sinh (hoặc dùng Render.com để có link cố định). |
| **Nhập IP LAN nhưng không vào được trang** | Quên cổng `:3456` phía sau địa chỉ IP. | Kiểm tra và thêm đúng `:3456` vào cuối địa chỉ (ví dụ: `http://192.168.1.10:3456`). |
| **Đã đổi chế độ / dán link mới nhưng web vẫn chạy kiểu cũ** | Trình duyệt bị kẹt cache hoặc lưu trạng thái kết nối cũ. | Tải lại trang (`F5` / `Ctrl+R`), bấm lại nút `⚡ Web Độc lập / 🖥️ Server Vux` để chọn đúng chế độ, hoặc mở bằng tab ẩn danh. |

---

## Phần B — Kịch bản Storyboard Video Hướng dẫn (`huong-dan-ket-noi.webm`)

- **Thời lượng dự kiến:** ~45–50 giây
- **Mục tiêu:** Giúp người xem phân biệt ngay khi nào dùng chế độ Độc lập và 3 cách lấy URL Server Vux.

| Cảnh | Mốc thời gian | Hình ảnh / Thao tác trên màn hình | Lời thoại / Phụ đề ngắn gọn |
| :--- | :--- | :--- | :--- |
| **Cảnh 1: Mở đầu & Không cần URL** | `00:00 – 00:09` | Mở trang Vux, trỏ chuột vào `⚡ Web Độc lập` và nút `🎓 Tôi là Học sinh` → nhập tên/lớp vào làm bài. | *"Tự học một mình hoặc giao bài qua link `#share=v1`? Bạn không cần nhập URL nào cả — chọn Web Độc lập và làm bài ngay!"* |
| **Cảnh 2: Học sinh lấy URL ở đâu?** | `00:09 – 00:18` | Hiển thị tin nhắn Zalo của giáo viên gửi link `?server=https://...`, bấm vào là web tự điền URL và kết nối. | *"Nếu học theo lớp, học sinh chỉ cần mở Link Phòng học Online từ giáo viên — Vux sẽ tự động kết nối!"* |
| **Cảnh 3: Giáo viên lấy URL Online & Cloud** | `00:18 – 00:30` | Chia 2 khung: bên trái chạy `pnpm run online-server` hiện `https://xxxx.lhr.life`; bên phải hiện Render.com deploy ra `https://ten-app.onrender.com`. | *"Giáo viên cần server cho cả lớp? Chạy `pnpm run online-server` để lấy link `.lhr.life` tức thì, hoặc deploy lên Render.com để có link cố định 24/7."* |
| **Cảnh 4: Dùng LAN phòng máy & Lưu ý Mixed Content** | `00:30 – 00:40` | Chạy `node server.js`, gõ `http://192.168.1.10:3456` thẳng lên thanh địa chỉ trình duyệt; hiện dấu X đỏ nếu dán vào `https://...github.io`. | *"Dùng Wi-Fi phòng máy? Chạy `node server.js` rồi gõ thẳng `http://IP:3456` lên trình duyệt — đừng dán vào trang HTTPS để tránh bị chặn!"* |
| **Cảnh 5: AI, Tải đề & Kết thúc** | `00:40 – 00:48` | Mở mục AI (`http://localhost:3001/v1` / Gemini API key) và dán link bài viết / `.pdf` / `.docx` để tải đề. | *"Kết nối xong, bạn có thể dùng AI và dán link PDF, Word hoặc trang đề thi để tải đề ngay. Chúc bạn dạy và học hiệu quả với Vux!"* |
