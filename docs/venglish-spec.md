# Khảo sát giao diện & cách làm đề Venglish.org — Đối chiếu với `vat-ly-exam-hub`

- **Ngày khảo sát:** 15/12/2026
- **Phạm vi kiểm tra trực tiếp:**
  - `https://venglish.org/` (HTTP 200)
  - `https://venglish.org/assets/style.css?v=d48d3979e7`, `https://venglish.org/assets/menu-ielts.css?v=94095bb80c`, `https://venglish.org/assets/khoi-mh.css?v=20261114`, `https://venglish.org/manifest.webmanifest`
  - `https://venglish.org/luyen-tap/` & `https://venglish.org/luyen-tap/?khoi=thptqg` (HTTP 200; dùng chung shell HTML + JS nội tuyến)
  - Đề công khai tiêu biểu: `thptqg-2026-dao-duy-tu-thanh-hoa` (*Đề thi thử THPT Quốc gia 2026 môn Tiếng Anh – Trường THPT Đào Duy Từ (Thanh Hóa)*, 40 câu, 5 đoạn đọc `p1..p5`, tải qua RPC công khai `lt_set` — HTTP 200 không cần đăng nhập)
  - `https://venglish.org/luyen-tap/ielts/thi-that/` + `thi4.js?v=20261114b` & `https://venglish.org/luyen-tap/ielts/` (HTTP 200 trang đích; phần bắt đầu thi thật yêu cầu đăng nhập Google)
- **Mã nguồn đối chiếu:** `/data/user/0/ai.antigem/files/home/projects/vat-ly-exam-hub/public/` (`index.html`, `style.css`, `app.js`, `exam-grader.js`)

---

## 1. Design tokens & UI Venglish.org

### 1.1. Bảng màu (CSS Variables & Tokens thực tế)

Venglish sử dụng **Light-first** (nền giấy xám xanh dịu `#f6f8fb`, thẻ trắng `#ffffff`, chữ & viền mực xanh navy đậm `#1e2d4c`), không có dark mode toggle.

| Nhóm | Token / Giá trị | Mã màu | Vai trò trong UI |
|---|---|---|---|
| **Thương hiệu & Mực** | `--navy` | `#2a3d63` | Primary CTA (`.btn-primary`), chip active, số câu đã làm, `theme_color` trong `manifest.webmanifest` (`#2A3D63`) |
| | `--navy-ink` | `#1e2d4c` | Tiêu đề, chữ nhấn, viền mực 1.5–2px (`.bc`, `.dh`, `.vg-mh`, `.pt-bar` nền sticky header phòng thi) |
| | `--blue` | `#6399bf` | Viền hover card/chip, `.chip-sub.is-active` |
| | `--blue-soft` | `#e9f1f8` | Nền badge trung tính, nền hover dropdown, ô chữ cái đáp án `.pt-opt .l`, chế độ active |
| | `--blue-line` | `#cfe0ee` | Viền nút ô câu hỏi `.pt-cell`, viền phân trang `.pt-trang` |
| **Nền & Bề mặt** | `--bg` | `#f6f8fb` | Nền toàn trang (`background_color` trong `manifest.webmanifest`) |
| | `--white` | `#ffffff` | Nền card, header, bảng câu hỏi, thanh đáy mobile |
| | `--line` | `#e3e8ef` | Viền mặc định card, divider |
| | `.vg-mh` / `.dh` pattern | `#eef3f9` + chấm `#d3dcea` / `#cfdcec` | Nền chấm bi (`radial-gradient 14–16px`) cho banner đầu khu và đầu bài tập |
| **Chữ** | `--text` | `#1f2a3d` | Văn bản chính |
| | `--muted` | `#5d6a7e` | Mô tả phụ, nhãn meta, breadcrumb |
| **Ngữ nghĩa** | `--green` / `--green-strong` / `--green-soft` | `#22894f` / `#1d7a46` / `#e5f4eb` | Đáp án đúng, nút "Câu tiếp / Nộp bài", badge miễn phí (`.badge-free`), thanh tiến độ tốt |
| | `--red` / `--red-soft` (trong `/luyen-tap/`) | `#b4323f` / `#fbe9eb` | Đáp án sai, câu bỏ trống sau khi nộp |
| | Alert / Sale | `#b42318` / `#c2410c` | Banner cảnh báo tự dịch trang, badge giảm giá, tag video (`#fdecec`) |
| | `--gold-soft` / `--gold-line` / `--gold-ink` | `#fff5d6` / `#f1dc9a` / `#7a5a00` | Nút & badge VIP (`.nav-vip`, `.badge-vip`), trạng thái đánh dấu xem lại (`.q-co.on`, `.pt-flag.on`) |
| | Highlight / Chú ý | `#f2c14e` / `#f1b400` / `#ffe9a8` | Nét bút dạ quang dưới tiêu đề `.vg-mh-to`, chấm tròn đánh dấu câu `.pt-cell.fl`, tô vàng chỗ trống hiện tại `.pt-gap.cur` |
| **Khu vực & Cấp học** | THCS / THPT / THPTQG | `#2f78b7` / `#2f6fae` / `#2f8a57` / `#d9822b` | Chấm màu nhận diện khối (`menu-ielts.css`, `khoi-mh.css`, `GRADES`) |
| | IELTS Accent | `#fdeee6` / `#fbdccb` / `#c2481c` / `#e0632e` | Nút dropdown `IELTS` trên thanh điều hướng & nhãn IELTS |

### 1.2. Typography, Bo góc & Bóng đổ

- **Font chính:** `'Be Vietnam Pro', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif` (tải Google Fonts weights `400, 500, 600, 700, 800`).
- **Cỡ chữ:** `body` mặc định `16px`, `line-height: 1.6`; trong câu hỏi luyện tập `.q-text` `18–20px` (font-weight 600); trong Phòng thi `.pt-body` dùng CSS var `--fs` cho phép chỉnh `14px`–`21px` bằng nút `A−` / `A+` (mặc định `16px`, lưu `localStorage`).
- **Bo góc:** `--radius: 14px` (card, `.pt-cd`), `--radius-sm: 10px` (nút nhỏ, input); khối nổi bật dùng `16–18px` (`.bc`, `.dh`, `.vg-mh`, `.khu-o`); pill/badge dùng `999px`.
- **Đổ bóng:**
  - Card thường: `0 1px 2px rgba(30, 45, 76, .06), 0 4px 14px rgba(30, 45, 76, .06)` (mỏng, sạch).
  - Banner đầu trang (`.vg-mh`) & tile hover (`.khu-o:hover`) & dropdown (`.nav-drop-box`): kiểu **ink-card cứng** (`border: 2px solid #1e2d4c; box-shadow: 4px 4px 0 #1e2d4c` hoặc `5px 6px 0 rgba(30, 45, 76, .12)`).

### 1.3. Header, Navigation, Cards, Nút bấm & Trang chọn đề

1. **Header & Nav (`.site-header`, `.site-nav` / `.topnav`, `menu-ielts.css`):**
   - Sticky topbar nền trắng, viền đáy `1px solid #e3e8ef`, `max-width: 1240px`.
   - Menu phẳng ngang trên desktop (`Tài liệu`, `Từ vựng`, `Dictation`, dropdown `Luyện tập` chia 3 nhóm THCS / THPT / Mọi lớp, dropdown `IELTS` nổi bật màu cam san hô `#fdeee6` kèm 5 lối tắt có icon + số lượng đề, `Khóa học`, `VIP` nền vàng nhạt).
   - Trên màn hẹp (`<= 860px` / mobile): gom thành nút `☰`, trong drawer dùng `<details class="nav-sub">` để bung danh sách lớp và IELTS.
2. **Trang chủ (`https://venglish.org/`):**
   - Hero `.hero.hero-home` + thanh tìm kiếm trực tiếp (`role="search"`).
   - Lưới 8 ô khu học miễn phí `.khu-free` (`grid-template-columns: repeat(8, 1fr)` trên desktop) dùng `.khu-o` pastel theo từng khu, có minh họa + nhãn chân đế trắng; bên dưới là 2 ô ngang (`Khóa học & Tài liệu`, `Giao bài online`), khối số liệu (`#home-so-lieu`), và banner `.home-course` (CTA `Test đầu vào miễn phí` + `Xem khóa học`).
3. **Nút bấm & Chips (`.btn`, `.chip`, `.badge`):**
   - `.btn`: `min-height: 48px` (thân thiện ngón tay mobile), `padding: 10px 20px`, `border-radius: 12px`, `font-weight: 700`, `font-size: 16px`, `border: 2px solid transparent`. Biến thể: `.btn-primary` (`#2a3d63`), `.btn-green` (`#22894f`), `.btn-outline`, `.btn-soft`, `.btn-gold`, `.btn-ghost`, `.btn-sm` (`min-height: 40px`).
   - `.chip`: pill `999px`, `min-height: 44px`, viền `2px`.
4. **Cấu trúc trang chọn đề `/luyen-tap/` & `/luyen-tap/?khoi=thptqg`:**
   - **Banner đầu khu (`.vg-mh`):** Badge phân loại có chấm màu (`Ôn thi THPT Quốc gia`), `<h1>` có từ khóa gạch dạ quang vàng (`.vg-mh-to`), mô tả ngắn, 2–3 chip thống kê (số đề, số câu).
   - **Bộ lọc gọn ngay trên danh sách:** Thanh tìm kiếm không dấu (`timO`, hỗ trợ tìm theo tên trường/tỉnh), dropdown chọn tỉnh (`select[data-pt-tinh]`), hàng chip lọc nguồn/trạng thái (`Tất cả`, `Đề Sở`, `Trường chuyên`, `Liên trường, cụm`, `Chưa làm`).
   - **Danh sách đề (`.pt-ds`) & Phân trang (`.pt-trang`):** Hiển thị **10 đề/trang** (tránh cuộn quá dài). Mỗi dòng `.pt-de` gồm tên đơn vị/tỉnh/lần thi rút gọn, badge phân loại (`Đề Sở`, `Trường chuyên`), meta (`40 câu · 50 phút`), tag kết quả đã làm (`Đã làm · X điểm` hoặc `đúng X/Y`), và nút `Làm bài` / `Làm lại`.

---

## 2. Cách làm đề chi tiết trên Venglish.org

Khảo sát mã nguồn `/luyen-tap/` và đề công khai `thptqg-2026-dao-duy-tu-thanh-hoa` cho thấy Venglish có **3 engine làm bài** trong `/luyen-tap/` và **1 engine thi 4 kỹ năng** ở `/luyen-tap/ielts/thi-that/`.

### 2.1. Luồng tổng quan & Phân quyền truy cập

- **`/luyen-tap/?khoi=thptqg` & các đề bài tập công khai (`?bai=<slug>`):**
  - **Không cần đăng nhập** để xem danh sách, mở đề (RPC `lt_set`), làm bài và chấm điểm (RPC `lt_check`, `lt_submit`).
  - Khách vãng lai được lưu bài làm dở ở `localStorage` trên máy; nếu đăng nhập Google thì đồng bộ lịch sử/điểm lên tài khoản (hệ thống chỉ hiện nhắc nhẹ không chặn bài).
- **`/luyen-tap/ielts/thi-that/` (`thi4.js`):**
  - **Xem trang đầu, thể lệ và danh sách đề (`Đề 01..`):** Công khai, **không cần đăng nhập**.
  - **Bốc đề / Bắt đầu thi (`batDau` -> RPC `thi4_bat_dau`):** **Bắt buộc đăng nhập Google** (`Đăng nhập Google để thi` — *"Cần đăng nhập để lưu bài và đồng hồ"*).
  - *Ghi nhận thêm về hạn mức trong `thi4.js`:* Listening và Reading luôn chấm và trả band ngay; phần Writing + Speaking có hạn mức chấm (học viên lớp Venglish được chấm mỗi lần thi; tài khoản thường có 1 lượt/30 ngày).

### 2.2. Hai chế độ chính & Ba giao diện làm đề trong `/luyen-tap/`

#### A. Phòng thi THPT Quốc gia (`phongThi` / `pt*`) — Áp dụng cho đề thi thử `tl-thpt` (`>= 20` câu MCQ)
1. **Modal chọn chế độ trước khi vào phòng thi (`ptChon`):**
   - **Chế độ 1 — `⏱ Thi như thật`:** Đồng hồ đếm ngược **50 phút** (`PT_PHUT = 50`), nộp bài mới chấm, xem lời giải sau khi nộp, ẩn widget chat hỗ trợ khi đang thi.
   - **Chế độ 2 — `📖 Luyện từng câu`:** Không giới hạn giờ (đồng hồ đếm xuôi `đã làm`), chọn đáp án xong bấm nút `Kiểm tra` từng câu để chấm ngay (RPC `lt_check`) và xem lời giải ngay tại chỗ.
   - Nếu `localStorage` (`lt:pt:<slug>`) có bài làm dở: hiện cảnh báo số câu đã làm + thời gian còn lại (hoặc báo đã hết giờ), cho chọn **Làm tiếp** hoặc **Làm lại từ đầu**.
2. **Bố cục màn hình làm bài (`ptVeHet`, `body.pt-on` — chế độ tập trung toàn màn hình):**
   - **Thanh trên cố định (`.pt-bar`, nền `#1e2d4c`):** Nút `✕` thoát (giữ bài làm dở), tên đề rút gọn + tên chế độ, trạng thái `Đã lưu`, bộ đếm `Đã làm X/40`, nút `A−` / `A+` chỉnh cỡ chữ (`14–21px`), đồng hồ `.pt-clock` (đổi sang cảnh báo `.gan` khi còn `<= 5 phút`, tự động nộp khi hết giờ `ptNop(true)`), nút `Nộp bài`.
   - **Thanh tab Phần cố định (`.pt-parts`):** Tự gom câu theo từng phần (`Phần 1 · Tờ rơi`, `Phần 2 · ...` qua `ptPhan`), mỗi tab hiện tiến độ riêng (`x/y`), bấm để chuyển nhanh từng phần (không phải cuộn dài cả 40 câu cùng lúc).
   - **Khung nội dung (`.pt-body`):**
     - Khi phần hiện tại có bài đọc (`passage`): **Chia đôi màn hình** (`grid-template-columns: 1.05fr 1fr` trên desktop). Cột trái `.pt-doc` cuộn độc lập (`max-height: calc(100vh - 180px)`), đặc biệt **tự động điền trực tiếp text đáp án đang chọn vào chỗ trống `.pt-gap` trong đoạn văn**, tô vàng `.pt-gap.cur` theo câu đang chọn và cuộn đoạn văn tới đúng chỗ trống (`ptDong`). Cột phải `.pt-qs` là danh sách câu hỏi thuộc phần đó.
     - Khi phần không có bài đọc (`.pt-body.full`): 1 cột căn giữa `max-width: 780px`.
   - **Thẻ câu hỏi (`.pt-q`):** Header có pill `Câu N`, nút `⚑ Xem lại sau` / `⚑ Đã đánh dấu` (`.pt-flag.on` nền vàng nhạt). Phương án `A/B/C/D` (`.pt-opt`) bấm toàn hàng `min-height: 48px`, trạng thái đang chọn `.sel` (viền navy, nền xanh nhạt `#e9f1f8`), dưới cùng có link nhỏ `⚑ Báo lỗi câu này` và nút chuyển phần `‹ Phần trước` / `Phần sau ›`.
   - **Bảng câu hỏi cố định dưới đáy (`.pt-grid`):**
     - Desktop: thanh cố định ở đáy màn hình, gom ô `30×30px` theo nhóm `P1`, `P2`...; chú thích màu (`Đã làm` = navy, `Chưa làm` = trắng viền xanh, `Xem lại sau` = chấm tròn vàng góc trên phải `.fl::after`, `Đang chọn` = viền vàng `.cur`, sau khi nộp: `Đúng` = xanh lá, `Sai` = đỏ, `Bỏ trống` = viền đỏ).
     - Phím tắt trên desktop: `A / B / C / D` (hoặc `1–4`) chọn đáp án cho câu hiện tại (`S.cur`); `←` / `→` chuyển câu trước/sau.
   - **Nộp bài & Xác nhận (`ptHoiNop` -> `ptNop`):**
     - Modal nhắc cụ thể số câu đã làm, liệt kê **các số câu chưa làm** (bấm vào nhảy tới đúng câu đó) và **các câu đã đánh dấu xem lại (`⚑`)** trước khi bấm `Nộp bài`.
   - **Màn hình kết quả (`ptKetQua`) & Xem lại:**
     - Thẻ điểm lớn thang **10** (VD: `8,5 /10`), số câu đúng, số câu bỏ trống, thời gian làm bài.
     - Thanh tiến độ từng phần (`.pt-bars`: xanh lá `>=75%`, vàng `50–74%`, đỏ `<50%`).
     - Khối **"Em nên ôn gì trước" (`.pt-box.on-tap`):** Tự nhóm câu sai theo chuyên đề/lỗi (`nhom`), hiện số câu sai + mẹo ôn + link tài liệu lý thuyết/bài luyện thêm.
     - Các nút hành động cuối bài: `Xem lời giải cả đề` (mở lại phòng thi ở chế độ xem lại `S.res`, chỗ trống trong bài đọc tô xanh/đỏ), `Luyện lại N câu sai` (chuyển sang chế độ luyện từng câu chỉ gồm các câu sai), `Làm lại đề`, `Chọn đề khác`.

#### B. Hai chế độ cho bài tập/đề thông thường (`/luyen-tap/?bai=<slug>` & `?kt=1`)
- **Chuyển chế độ ngay trên header bài (`.dh-che`):** Pill 2 trạng thái `Luyện tập` ↔ `Kiểm tra`.
- **Chế độ Luyện tập (`startPractice` / `renderPractice`):**
  - Hiển thị **1 câu/lần**, thanh tiến độ `Câu X/N` + `✓ số câu đúng lần đầu`.
  - Bố cục `lam-luoi` (`1fr 280px` trên `>=1180px`): bên trái là câu hỏi (nếu có bài đọc dùng `.pg-grid` chia đôi `1.1fr 1fr` kèm thanh kéo `.pg-keo` chỉnh độ rộng!), bên phải là bảng câu hỏi sticky `.bang-cau` (hiển thị ô Đúng/Sai/Chưa làm/Đánh dấu, nút `Xem kết quả`).
  - Nhập liệu hỗ trợ trắc nghiệm, gạch chân tìm lỗi (`error`), điền khuyết (`gap` + cảnh báo nếu đang bật gõ dấu tiếng Việt `vnWarn` + gợi ý chữ cái ở lần thử 2 `goiYHtml`), sắp xếp từ (`order`), viết lại câu (`rewrite`).
  - Nút `Kiểm tra` (`Enter`), `Bỏ qua, làm câu sau →`, `Làm lại câu này`. Giải thích chi tiết `.ex2` tách cấu trúc `Giải thích` / `Thông tin` / `Tạm dịch` (có thể thụt dòng `.ex-v`).
- **Chế độ Kiểm tra (`startTest` / `renderTest`):**
  - Hiển thị **cả bài trên 1 trang**, hỗ trợ điền/chọn trực tiếp trong đoạn văn (`inlineOk`).
  - Thanh bảng câu hỏi `.bc` bên phải có đồng hồ (`⏱` đếm xuôi hoặc đếm ngược nếu bài giao), `IntersectionObserver` tự động đánh dấu câu đang nằm giữa màn hình (`ktTheoDoi`), cho phép gắn cờ `ktDanhDau`, và nút `Nộp bài`.
  - Sau khi nộp: hiện điểm thang 10, tổng kết Đúng/Sai/Bỏ trống, **bộ lọc câu ngay trên bảng câu hỏi (`Tất cả` / `Câu sai` / `Bỏ trống` — `ktLoc`)**, và nút `Luyện lại N câu sai`.

#### C. Responsive Mobile (`<= 1179px` & `<= 760px`)
- **Phòng thi (`<= 760px`):**
  - Thanh `.pt-bar` ẩn phụ đề, số lượng chữ `A−/A+` để ưu tiên đồng hồ lớn (`19px`) + nút `Nộp bài`.
  - Thanh tab `.pt-parts` ẩn tên mô tả phụ (`.ten-p`), chỉ giữ `Phần 1 x/y`, vuốt ngang mượt.
  - Bài đọc `.pt-doc` ghim sticky ở trên cùng (`max-height: 38vh`), có nút pill `⤢ Xem cả bài đọc` / `⤡ Thu nhỏ bài đọc` để mở rộng đọc khi cần; câu hỏi cuộn phía dưới với `scroll-margin-top` bù đúng chiều cao bài đọc.
  - Bảng 40 ô `.pt-grid` thu gọn thành thanh đáy 3 nút `.pt-mob` (`‹ Câu trước` | `▦ X/40` | `Câu sau ›`); bấm `▦` trượt bảng số `.pt-grid.mo` lên dưới dạng drawer (`max-height: 55vh`).
- **Luyện tập / Kiểm tra (`<= 1179px`):**
  - Sidebar `.bang-cau` ẩn đi, thay bằng **thanh đáy cố định `.lam-day`** (`safe-area-inset-bottom`, nút Trước/Sau hoặc `Nộp bài`, nút giữa `.ld-giua` có icon lưới 2×2 `Đã làm X/Y · ⏱`) mở **bottom sheet `.lam-tam`** (`max-height: 78vh`, bo tròn đỉnh `18px`).

#### D. Luồng Thi thật 4 kỹ năng IELTS (`/luyen-tap/ielts/thi-that/` — đọc từ `thi4.js`)
- Yêu cầu đăng nhập Google để tạo phiên (`thi4_bat_dau`), đồng ý 7 thể lệ, qua bước **Thử âm thanh** (`thuAmThanh` dùng `speechSynthesis` chưa tính giờ).
- Làm tuần tự 4 phần không quay lại được: `Listening` (30') -> `Reading` (60') via iframe `/luyen-tap/ielts/?thi4=...` -> màn chuyển 10s (`manChuyen`) -> `Writing` (60', chia đôi `.w-body` đề bên trái / khung gõ bên phải có 2 tab Task 1 & Task 2 + đếm từ `words()`, không cho dán từ nơi khác) -> `Speaking` (11–14' ghi âm). Phiên tự đóng sau 24 giờ (`gioDong`); đồng hồ đồng bộ giờ máy chủ (`lech = bay_gio - Date.now()`).

---

## 3. Bảng đối chiếu & danh sách chỉnh sửa đề xuất cho `vat-ly-exam-hub`

### 3.1. Bảng đối chiếu chi tiết

| Khía cạnh | Venglish.org (`/luyen-tap/` & Phòng thi) | `vat-ly-exam-hub` hiện tại (`public/`) | Đánh giá & Khoảng trống |
|---|---|---|---|
| **Bảng màu & Theme** | Light-first (`#f6f8fb`, `#fff`, `#2a3d63`, `#1e2d4c`, `#22894f`, `#b4323f`), font `Be Vietnam Pro` | Dark-first (`#0b1019`, `#131a27`, `#5ea8ff`) + nút chuyển Light (`#f5f7fb`, `#2563eb`), `system-ui` (`style.css` L1–46) | `vat-ly-exam-hub` sạch & hỗ trợ Dark/Light tốt; nếu muốn đồng bộ Venglish cần chỉnh biến `:root` / Light palette & font `Be Vietnam Pro` |
| **Chọn chế độ làm đề** | Phòng thi có modal `ptChon` chọn rõ **Thi như thật (có đồng hồ, nộp mới chấm)** vs **Luyện từng câu (không giờ, chấm ngay)**. Luyện tập/Kiểm tra có toggle pill rõ | Trang Kho đề có 2 nút `Làm đề` / `Luyện tập` (`app.js` L551–552), nhưng mở cùng 1 màn hình `#view-exam`; checkbox `Xem gợi ý từng câu` (`#chkPracticeMode`, `index.html` L391) chỉ hiện nút `💡 Xem gợi ý & Lời giải` | Chế độ `Luyện tập` của app Vật lý chưa thực sự chấm từng câu (phải tự bấm Xem gợi ý chứ không có nút `Kiểm tra` khóa đáp án, báo đúng/sai từng câu) |
| **Đồng hồ (Timer)** | Có 2 kiểu: đếm ngược có cảnh báo 5 phút cuối + tự nộp (`.pt-clock.gan`) ở chế độ Thi thật; đếm xuôi ở Kiểm tra/Luyện tập | Ghi chú `CLEAN, TIMER-FREE` (`index.html` L381); `submitActiveExam` gửi cứng `timeSpentSeconds: 0` (`app.js` L1172) | Thiếu đồng hồ và ghi nhận thời gian làm bài thật dù schema API `attempts` có `timeSpentSeconds` và `exam.durationMinutes` (`app.js` L1218) |
| **Bố cục câu hỏi & Điều hướng phần** | Phòng thi chia tab theo **Phần** (`.pt-parts`), Luyện tập hiện **1 câu/lần**, Kiểm tra hiện cả bài có `IntersectionObserver` tự highlight câu đang xem | Luôn render tất cả câu (VD: 28 câu THPT QG) theo 1 luồng dọc có `.exam-section-header` (`app.js` L916–926); không có lọc/chuyển tab Phần I–II–III | Đề 28 câu (đặc biệt Phần II Đúng/Sai dài) cuộn khá dài trên mobile nếu không có tab Phần I / II / III hoặc chế độ từng câu |
| **Bảng câu hỏi (Palette)** | Desktop: sticky bên phải (`.bang-cau`, 280px) hoặc thanh cố định dưới đáy (`.pt-grid`). Có chỉ báo **câu đang xem** (`.cur`/`.on`) | Desktop: sticky bên phải `.exam-palette` (256px), chia nhóm Phần I/II/III (`app.js` L830–853), có trạng thái `is-done` và `is-flagged` | Thiếu chỉ báo câu đang xem (`is-current`) và chưa đổi màu Đúng/Sai/Bỏ trống trên palette sau khi nộp bài |
| **Responsive Mobile (Bảng câu hỏi)** | `<=1179px` / `<=760px`: Thanh đáy cố định (`.lam-day` / `.pt-mob`) + Bottom Sheet/Drawer kéo lên (`.lam-tam` / `.pt-grid.mo`) | `@media (max-width: 860px)` chuyển `.exam-layout` thành 1 cột (`style.css` L742–746), đẩy `#examPalette` xuống tận cuối trang | **Điểm UX yếu lớn nhất trên mobile:** phải cuộn qua hết 28 câu mới thấy bảng câu hỏi & nút xem tiến độ |
| **Đánh dấu câu (`Flag`)** | Nút `⚑ Xem lại sau` trên từng câu + chấm vàng góc ô palette + liệt kê rõ trong modal xác nhận nộp bài | Nút `🏳️ Đánh dấu` / `🚩 Đã đánh dấu` (`app.js` L1023), viền vàng `.is-flagged` trên palette | Modal xác nhận nộp (`app.js` L1158) chỉ báo số câu chưa làm, chưa nhắc danh sách câu đã đánh dấu xem lại hoặc link nhảy nhanh |
| **Lưu nháp (Autosave)** | Tự lưu từng thao tác vào `localStorage` (`saveRun`, `ptLuu`), hiện chữ `Đã lưu` và prompt `Làm tiếp` nếu F5/thoát ra | Không lưu nháp `state.responses` / `state.flagged` vào `localStorage` | F5 hoặc lỡ nhấn `← Kho đề` (`exitExamView`) sẽ mất toàn bộ bài đang làm |
| **Kết quả & Ôn lại sau nộp** | Hiện điểm `/10`, thanh theo phần, nhóm lỗi cần ôn trước, lọc câu **Tất cả / Câu sai / Bỏ trống** (`ktLoc`), nút **Luyện lại N câu sai** | `#examResultBanner` hiện `score10 / 10`, pills theo Phần & Mức độ (`app.js` L1178–1204), hiện lời giải mọi câu | Thiếu nút lọc **Chỉ xem câu sai / bỏ trống** sau nộp bài và nút **Làm lại các câu sai** trên cùng bộ đề (mới chỉ có `Tạo đề mới tương tự`) |
| **Chế độ chữ & Phím tắt** | Có `A−` / `A+` (14–21px), phím tắt `A/B/C/D`, `←/→`, `Enter` | Chưa có chỉnh cỡ chữ bài thi hoặc phím tắt làm đề | Đáng bổ sung cho người dùng đọc công thức Vật lý dài trên điện thoại/máy tính |
| **Chấm điểm đặc thù GDPT 2018** | Chỉ có MCQ (Phòng thi) hoặc điền/viết tiếng Anh | `exam-grader.js` xử lý chuẩn 4 dạng Vật lý: MCQ (`0.25đ`), Đúng/Sai 4 ý (`0.1–0.25–0.5–1.0đ`), Trả lời ngắn 4 ô mô phỏng phiếu Bộ GD&ĐT (`renderShortPreviewHtml`), Tự luận | **Lợi thế riêng của `vat-ly-exam-hub`:** Bắt buộc giữ nguyên engine chấm 3 Phần & ô phiếu 4 ký tự |

### 3.2. Danh sách chỉnh sửa ưu tiên cho `vat-ly-exam-hub`

#### Nhóm A — Nên làm ngay (Cải thiện UX rõ rệt, ít xung đột kiến trúc)
1. **Mobile Bottom Bar + Palette Drawer (`index.html`, `style.css`, `app.js`):**
   - Ở `@media (max-width: 860px)`, ẩn/chuyển `#examPalette` từ cuối trang thành thanh cố định đáy màn hình gồm: nút `▦ Tiến độ (X/28)` (bấm mở bottom-sheet/drawer bảng câu hỏi có nút nhảy tới từng câu) + nút `Nộp bài`.
2. **Lưu nháp tự động `localStorage` (`app.js`):**
   - Lưu `vatly_draft_<examId>` (`responses`, `flagged`, `startedAt`, `mode`) sau mỗi click/input và xóa khi nộp hoặc chọn "Làm lại từ đầu"; khi mở lại đề đang dở hiện hộp chọn `Làm tiếp` / `Làm lại`.
3. **Nâng cấp Palette & Bộ lọc sau nộp bài (`app.js`, `style.css`):**
   - Gọi `renderPalette()` sau khi nộp bài để tô màu ô palette theo `detail.status`: `is-correct` (xanh lá), `is-partial` (vàng cam cho Phần II Đúng/Sai), `is-wrong` (đỏ), `is-unanswered` (viền đỏ/xám).
   - Thêm thanh lọc nhanh dưới `#examResultBanner`: `Tất cả` | `Câu sai / Chưa trọn điểm` | `Bỏ trống` + nút **`Làm lại N câu chưa đúng`** (tạo phiên luyện nhanh chỉ gồm các câu sai/chưa làm hết điểm).
4. **Nâng cấp Modal xác nhận nộp bài (`submitActiveExam`, `app.js`):**
   - Liệt kê cụ thể số hiệu các câu **chưa làm** và các câu **đang gắn cờ (`🚩`)** dưới dạng chip/link bấm vào cuộn thẳng tới câu đó trước khi xác nhận nộp.

#### Nhóm B — Tính năng chế độ làm đề (Cần chốt phạm vi với người dùng ở Mục 4)
5. **Chế độ Thi thử vs Luyện tập thực thụ (`app.js`, `index.html`):**
   - **Thi thử (Timed Exam):** Modal đầu bài cho chọn/bật đồng hồ đếm ngược (VD: 50 phút cho chuẩn THPT QG 28 câu, cảnh báo khi còn `<= 5 phút`), ghi đúng `timeSpentSeconds` thật khi gọi `POST /api/attempts`, khóa gợi ý tới khi nộp.
   - **Luyện tập (`practiceMode`):** Thêm nút `Kiểm tra câu này` trên từng thẻ câu hỏi (hoặc chế độ 1 câu/màn hình) để chấm ngay 1 câu bằng `gradeQuestion` từ `exam-grader.js`, tô đúng/sai và mở `.solution-box` ngay thay vì chỉ có nút "Xem gợi ý".
6. **Điều hướng theo Phần (Phần I / Phần II / Phần III) & Phím tắt + Cỡ chữ (`index.html`, `style.css`, `app.js`):**
   - Thêm thanh pill dính dưới `.exam-toolbar` để lọc/chuyển nhanh giữa `Tất cả`, `Phần I (18)`, `Phần II (4)`, `Phần III (6)`.
   - Thêm nút `A−` / `A+` chỉnh `--exam-font-size` và phím tắt `1–4` / `A–D` (cho câu MCQ đang focus).

#### Nhóm C — Đồng bộ thẩm mỹ (Tuỳ chọn theo quyết định giao diện)
7. **Áp dụng Light-theme & Typography kiểu Venglish (`style.css`, `index.html`):**
   - Nếu chọn giao diện sáng học thuật kiểu Venglish: dùng font `Be Vietnam Pro`, cập nhật palette `html[data-theme="light"]` gần với `#f6f8fb` / `#ffffff` / `#2a3d63` / `#1e2d4c` / `#22894f`, tăng `min-height` nút lựa chọn và button chính lên `44–48px`.

---

## 4. Các điểm cần chốt với người dùng trước khi triển khai

Do Venglish.org có nhiều chế độ và phong cách riêng, cần xác nhận **5 điểm** sau với người dùng trước khi code:

1. **Chế độ đồng hồ & "Thi như thật":**
   - `vat-ly-exam-hub` hiện được thiết kế có chủ đích là `TIMER-FREE` (*"Làm bài thoải mái"*). Bạn muốn:
     - **(a)** Giữ mặc định không tính giờ, nhưng có nút/modal chọn thêm chế độ **"⏱ Thi như thật (50 phút đếm ngược)"** và vẫn đo `timeSpentSeconds` ngầm?
     - **(b)** Chỉ đo thời gian đếm xuôi (`⏱ MM:SS`) để thống kê, không ép nộp khi hết giờ?
     - **(c)** Giữ nguyên timer-free hoàn toàn?
2. **Cách hiển thị màn hình làm bài:**
   - Khi làm đề chuẩn THPT QG (28 câu gồm 3 phần): bạn muốn **(a)** giữ cả đề 1 trang nhưng thêm thanh tab chuyển nhanh `Phần I / Phần II / Phần III`, **(b)** tách chế độ `Luyện tập` thành **1 câu mỗi màn hình** kèm nút `Kiểm tra` chấm ngay (giống `startPractice` của Venglish), hay **(c)** giữ nguyên danh sách 28 câu cuộn dọc và chỉ thêm nút `Kiểm tra câu này` ở chế độ Luyện tập?
3. **Bảng màu & Giao diện Sáng/Tối:**
   - Bạn muốn **(a)** giữ nguyên theme Dark-first + nút đổi Sáng/Tối hiện tại của `vat-ly-exam-hub` và chỉ mượn **UX làm đề** (palette mobile bottom-sheet, modal nộp bài, lọc câu sai, autosave) từ Venglish, hay **(b)** đổi sang phong cách Light-first nền `#f6f8fb` + navy `#2a3d63` + viền mực `#1e2d4c` + font `Be Vietnam Pro` giống Venglish?
4. **Cơ chế tự động nộp & Lưu nháp:**
   - Khi chọn chế độ đếm ngược (nếu bật): hết giờ có **tự động nộp bài** giống Venglish không, hay chỉ hiện cảnh báo hết giờ để người dùng tự bấm nộp?
   - Có đồng ý tự động lưu bài làm dở vào `localStorage` để giữ tiến độ khi tải lại trang không?
5. **Phạm vi dữ liệu `vat-ly-exam-hub` (hiện có sẵn In PDF / Xuất `.MD` / Phiếu 4 ô Phần III):**
   - Các nút `🖨️ In` và `⬇️ .MD` đặt trên `.exam-toolbar` có giữ nguyên vị trí hay gom vào menu phụ `⋯` để thanh công cụ làm đề gọn như `.pt-bar` của Venglish trên mobile?
