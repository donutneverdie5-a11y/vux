# Vux

🌐 **Web trực tuyến (GitHub Pages)**: <https://donutneverdie5-a11y.github.io/vux/>

Ứng dụng web & AntiGem Mini App học, tạo đề, giao bài kiểm tra và quản lý học sinh môn Vật lý chuẩn **Bộ Giáo dục & Đào tạo (GDPT 2018 — Kỳ thi Tốt nghiệp THPT 28 câu / 50 phút / 3 Phần)**, hỗ trợ **Cấp 2 (THCS)**, **Cấp 3 (THPT)** đến **Đại học**:

## Tính năng chính & Nâng cấp UI/UX

- **Giao diện hiện đại & tối ưu đa thiết bị**:
  - Topbar kính mờ (`sticky glass`), chế độ Sáng/Tối, nút chuyển chế độ **Web Độc lập / Server Vux**, avatar tên viết tắt, phím tắt (`A–D` / `1–4` chọn đáp án, `← / →` chuyển câu, `F` đánh dấu, `Esc` đóng hộp thoại).
  - Thanh điều hướng dưới cố định trên mobile, banner **Làm tiếp bài đang làm dở** 1 chạm, lọc theo cấp/chuyên đề/nguồn + sắp xếp nhanh, thanh tiến độ bài thi trực tiếp & **Chế độ tập trung (`⛶ Tập trung`)**.
  - Vòng tròn điểm số SVG sau khi nộp bài, biểu đồ xu hướng điểm gần đây ở tab **Thống kê**, và phổ điểm trực quan cho giáo viên.
- **Đăng nhập & Phân quyền 2 role**:
  - **Cổng đôi Học sinh / Giáo viên ngay màn hình đầu**: chọn **🎓 Học sinh → Vào làm bài ngay** (chỉ cần Họ tên & Lớp, không cần chờ tạo tài khoản Giáo viên trước) hoặc đăng ký/đăng nhập riêng; nút **`🔄 Đổi vai trò`** trên thanh tiêu đề.
  - **Học sinh**: Đăng ký/đăng nhập có định danh (**Họ tên, Lớp, Mã HS**); chỉ làm bài kiểm tra được giao, ôn tập kho đề và xem thống kê cá nhân. Đáp án/lời giải bài kiểm tra được ẩn khỏi API phía học sinh cho đến khi nộp bài (hoặc ẩn sau nộp nếu giáo viên cấu hình).
  - **Giáo viên**:
    - **Tạo đề**: Tự tạo đề thủ công 4 dạng câu hỏi (Trắc nghiệm, Đúng/Sai 4 ý, Trả lời ngắn, Tự luận có rubric) kèm **thanh chèn nhanh công thức LaTeX & xem trước trực tiếp**, tự sinh đề nhanh & lập lịch định kỳ; tuỳ chọn biên soạn đề bằng AI hỗ trợ cả **FreeLLMAPI / OpenAI-compatible (`/v1`, model `auto`)** lẫn **Google Gemini** ở cả Web và Mini App.
    - **Lấy đề từ mọi nguồn Web / PDF / Word (.docx)**:
      - **Dán link hoặc Tìm theo từ khóa** trực tiếp trên `thuvienvatly.com`, `tailieuhoc.vn`, `vietjack.com`, `loigiaihay.com`, `hoc247.net`, `thi.tuyensinh247.com` (và mọi URL mở khác). Lưu ý: `moon.vn` chạy ứng dụng SPA nên không hỗ trợ tìm/tải HTML trực tiếp (giáo viên có thể tải file PDF/Word của đề lên Vux).
      - **Đọc HTML, PDF có chữ (`unpdf`) và Word `.docx` (`mammoth`)**: tự động ghép bảng đáp án tách rời & công thức MathML, ưu tiên bộ tách chuẩn Vux và tuỳ chọn nhờ AI (FreeLLMAPI / Gemini) sắp xếp lại nếu văn bản không theo mẫu `Câu 1:`; tự động phát hiện PDF scan/ảnh chụp (không OCR) và từ chối các trang có Cloudflare/CAPTCHA. Tính năng tải web ngoài & đọc PDF/DOCX yêu cầu kết nối **Server Vux** (bản tĩnh GitHub Pages không tải chéo tên miền do CORS).
    - **Gửi đề lên Vux**: Kéo thả hoặc chọn file `.pdf`, `.docx`, `.txt`, `.md`, `.json` hay dán văn bản để phân tích xem trước và đăng thành đề Ôn tập hoặc Bài kiểm tra.
    - **Kiểm tra & Quản lý học sinh**: Mở/Đóng bài kiểm tra, đặt thời lượng, số lượt tối đa, khung giờ mở/đóng, lớp áp dụng, mã truy cập bài; xem bảng điểm định danh, phổ điểm, chi tiết bài làm, học sinh chưa nộp, xuất CSV và tạo/sửa/đặt lại mật khẩu/khoá tài khoản học sinh.
- **Khởi tạo tài khoản Giáo viên an toàn**: Khi chưa có tài khoản giáo viên nào, truy cập web để thiết lập qua màn hình khởi tạo lần đầu (`/api/auth/setup-teacher`), hoặc đặt biến môi trường `VUX_TEACHER_USERNAME`, `VUX_TEACHER_PASSWORD`, `VUX_TEACHER_NAME` trước khi chạy server.
- **Định dạng chuẩn Bộ GD&ĐT (`thpt2025`)**: 28 câu hỏi (40 lệnh hỏi) · 50 phút · Thang 10,0 điểm:
  - **Phần I (18 câu × 0,25đ = 4,5đ)**: Trắc nghiệm nhiều lựa chọn.
  - **Phần II (4 câu · 16 ý × tối đa 1,0đ = 4,0đ)**: Trắc nghiệm Đúng/Sai theo thang điểm bậc thang `0 / 0,1 / 0,25 / 0,5 / 1,0`.
  - **Phần III (6 câu × 0,25đ = 1,5đ)**: Trắc nghiệm trả lời ngắn (hỗ trợ số thập phân dấu `,`, mô phỏng phiếu tô trực quan).

## Cách chạy & Triển khai Web

### 1. Dùng ngay trên Web (Không cần cài đặt)
Mở <https://donutneverdie5-a11y.github.io/vux/> trên trình duyệt:
- Mặc định chạy ở chế độ **Web Độc lập (lưu cục bộ trên trình duyệt)** với đầy đủ chức năng học, làm bài, tạo đề & chấm điểm.
- Nếu lớp học có **Server Vux**, bấm nút **⚡ Web Độc lập** trên thanh tiêu đề để nhập URL máy chủ Vux (server đã bật CORS sẵn).
- **Cách A — Server chung Online tự kết nối**: `pnpm run online-server` chạy `server.js` nền + mở HTTPS tunnel và ghi `public/server-discovery.json`; trang web tự dò file này (hoặc mở link `?server=https://...&exam=<id>`) để mọi máy dùng chung kho đề & bảng điểm. Treo cloud 24/7 bằng `Dockerfile` / `render.yaml`.
- **Cách B — Link giao đề `#share=` & Phiếu điểm `VUX-KQ1` (không cần server)**: Giáo viên bấm **`🔗 Giao đề`** để tạo link nén `#share=v1....` (mã bài kiểm tra được băm SHA-256); Học sinh làm xong bấm **`📤 Sao chép Phiếu điểm nộp GV`** gửi mã `VUX-KQ1....`, Giáo viên dán hàng loạt vào **`📥 Nhập phiếu điểm HS`**.

### 2. Chạy Web Server Node.js độc lập (Nhiều máy học sinh kết nối chung)
Cài đặt phụ thuộc (`mammoth`, `unpdf`) bằng `pnpm` và khởi động server:

```bash
cd ~/projects/vat-ly-exam-hub
pnpm install
node server.js
```

Sau đó mở trình duyệt trên máy giáo viên hoặc các máy học sinh cùng mạng tới `http://localhost:3456` (hoặc `http://<IP-máy-chủ>:3456`). Để triển khai server Node lên Render / Docker, repo có sẵn [`Dockerfile`](./Dockerfile) và [`render.yaml`](./render.yaml).

Cập nhật bản tĩnh lên GitHub Pages (`gh-pages`):
```bash
pnpm run deploy-web
```

Kiểm thử tự động:
```bash
pnpm test
```

### 3. Chạy dưới dạng AntiGem Mini App
Ứng dụng đã được đồng bộ sẵn sang `~/mini-apps/vat-ly-exam-hub/`:
- Mở mục **Mini Apps** trong ứng dụng AntiGem và chọn **Vux** (`vn.antigem.vatlyexamhub`).
- Hỗ trợ 2 chế độ: **Offline (1 máy)** chạy độc lập cục bộ (`background.js` tạo đề định kỳ) và **Server Vux (nhiều máy)** kết nối tới URL server Node.js để kiểm soát học sinh tập trung.

Nếu chỉnh sửa mã nguồn trong `public/`, đồng bộ lại sang Mini App bằng lệnh:
```bash
pnpm run sync-miniapp
```
