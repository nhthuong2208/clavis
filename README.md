# CLAVIS

**C**ontextual **L**earning **A**nd **V**ocabulary **I**n **S**paced repetition — web app học từ vựng tiếng Trung (dùng cá nhân).
*Unlock your words in context.* Xem đặc tả và lộ trình trong [PLAN.md](PLAN.md).

## Chạy trên máy

```bash
pnpm install
cp .env.example .env.local   # rồi điền giá trị
pnpm dev                     # http://localhost:3000
```

Lệnh khác: `pnpm lint` · `pnpm typecheck` · `pnpm test` · `pnpm build`.

## Cài đặt Supabase (một lần)

1. Tạo project tại supabase.com. Vào **Project Settings → API**, chép `URL` và `anon`/publishable key vào
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Đặt `APP_OWNER_EMAIL` là email của bạn.
2. **Chạy migration**: mở **SQL Editor**, lần lượt dán và Run từng file trong `supabase/migrations/`
   theo thứ tự tên (`20261212000000_init.sql`, `20261213000000_review_logs_state.sql`, …). Khi có giai đoạn mới
   thêm file migration, chỉ cần chạy các file mới.
   (Hoặc dùng Supabase CLI: `supabase link --project-ref <ref>` rồi `supabase db push`.)
3. **Khai báo chủ sở hữu** cho RLS (cùng email với `APP_OWNER_EMAIL`), trong SQL Editor:
   ```sql
   insert into private.app_owner (email) values (lower('ban@example.com'));
   ```
4. **Authentication → URL Configuration**
   - *Site URL*: URL Vercel của bạn (ví dụ `https://clavis-xxx.vercel.app`).
   - *Redirect URLs*: thêm `http://localhost:3000/**` và `https://<url-vercel>/**`.
5. **Không cần sửa Email Templates / SMTP.** App gửi magic link theo *implicit flow*: link trong email mặc định
   của Supabase đưa về `/auth/callback#access_token=…`, trang này lưu phiên vào cookie. Nhờ vậy có thể yêu cầu
   link trên máy tính rồi mở email trên điện thoại (và ngược lại).
6. (Khuyến nghị) Sau lần đăng nhập đầu tiên, vào **Authentication → Sign In / Providers** tắt
   *Allow new users to sign up*. Tài khoản của bạn vẫn đăng nhập bình thường.

Gói miễn phí của Supabase giới hạn số email gửi mỗi giờ; nếu không nhận được email, đợi vài phút
hoặc cấu hình SMTP riêng.

## Deploy lên Vercel

1. Đẩy repo lên GitHub, rồi **Import Project** trên vercel.com (framework tự nhận Next.js, dùng pnpm).
2. Thêm biến môi trường: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `APP_OWNER_EMAIL`,
   và key AI của provider bạn dùng: `ANTHROPIC_API_KEY` (mặc định), `OPENAI_API_KEY`, `GEMINI_API_KEY`
   (không có tiền tố `NEXT_PUBLIC_`; provider thiếu key bị ẩn khỏi Cài đặt).
3. Deploy, rồi cập nhật *Site URL* / *Redirect URLs* ở bước 4 phía trên bằng URL thật.

## Giữ project Supabase không bị tạm dừng (PLAN §9.1)

Gói Free của Supabase tự tạm dừng project nếu một tuần không có hoạt động. Vercel Cron gọi
`/api/cron/keepalive` 3 ngày một lần (khai báo trong `vercel.json`) để chạy `select count(*) from words`.

1. Trên Vercel → *Settings → Environment Variables*, thêm (đều **không** có tiền tố `NEXT_PUBLIC_`):
   - `CRON_SECRET`: tạo bằng `openssl rand -hex 32`. Vercel tự gửi `Authorization: Bearer <CRON_SECRET>` khi gọi cron.
   - `SUPABASE_SERVICE_ROLE_KEY`: Supabase → *Project Settings → API* → `service_role` (hoặc secret key `sb_secret_...`).
     Bắt buộc, vì cron không có phiên đăng nhập và anon key không có quyền đọc bảng.
3. Deploy lại. Kiểm tra ở *Settings → Cron Jobs* (có nút *Run* để chạy thử), hoặc:
   `curl -H "Authorization: Bearer <CRON_SECRET>" https://<app>.vercel.app/api/cron/keepalive`

## Sao lưu tự động (PLAN §9.2)

Chạy migration `20261215000000_backups_bucket.sql` (tạo bucket riêng tư `backups`). Vercel Cron gọi
`/api/cron/backup` mỗi Chủ nhật 02:00 (giờ Việt Nam), dùng chung `CRON_SECRET` và `SUPABASE_SERVICE_ROLE_KEY` ở trên;
app giữ 8 bản gần nhất. Trong **Cài đặt → Sao lưu & dữ liệu**: xem/tải/khôi phục bản backup, "Backup ngay",
"Xuất JSON", "Xuất CSV cho Anki", "Nhập JSON". Thỉnh thoảng tải một bản về máy hoặc Google Drive.

## Kho từ HSK 3.0 (PLAN §10)

Danh sách 11.000 từ HSK 3.0 (đề cương 2025) nằm sẵn trong repo: `data/hsk/hsk30-2025.csv` (nguồn, giấy phép: `data/hsk/SOURCE.md`).
App không tải dữ liệu lúc chạy. Nạp vào Supabase một lần:

1. Chạy migration `20261216000000_hsk_catalog.sql` trong SQL Editor.
2. Trên máy, điền `SUPABASE_SERVICE_ROLE_KEY` vào `.env.local` (chỉ dùng cho script, không đẩy lên git).
3. `pnpm seed:hsk --dry-run` để xem trước, rồi `pnpm seed:hsk`.

Script tạo 10.896 dòng `words` (từ đa âm gộp một dòng) với trạng thái `catalog` (chưa học, không có thẻ ôn);
từ đã có trong kho chỉ được điền thêm cấp/số thứ tự HSK. Chạy lại bao nhiêu lần cũng không tạo trùng và không đổi
trạng thái, nghĩa, ghi chú bạn đã sửa. Sau đó dùng trang **Lộ trình HSK** (sidebar trên máy tính; trên điện thoại
mở từ Kho từ hoặc dòng HSK ở trang Hôm nay).

## File từ vựng Excel + Luyện chữ (PLAN §11)

Chạy 2 migration mới: `20261217000000_fix_zhu_terms.sql` (sửa 显著/著称/专著 bị lưu thành 着) và
`20261218000000_write_cards.sql` (loại thẻ `write`).

**Nạp file từ vựng** (mỗi sheet một cấp; cột STT · Từ vựng · Pinyin · Nghĩa · Tiếng Anh, có thể thêm Hán Việt, Loại từ):

- Giao diện: **Nạp từ → File từ** → chọn file → kiểm tra sheet/cấp, ghép cột, xem trước → *Chạy thử & xem báo cáo* → *Nạp*.
  App nhớ cách ghép cột cho lần sau.
- Hoặc script (dùng `SUPABASE_SERVICE_ROLE_KEY` trong `.env.local`), luôn chạy thử trước:
  ```bash
  pnpm import:vocab data/private/hanzii/hsk.xlsx --dry-run \
    --group "Từ ngoài đề cương (docx)=Từ mới, web chưa có"
  ```
  `--level "<sheet>=4"` (hoặc `=skip`) chọn cấp cho sheet không đoán được; `--group "<sheet>=<giá trị>"` chỉ nạp các dòng
  có giá trị đó ở cột "Phân loại".
- Từ đã có chỉ được điền ô còn trống (nghĩa, tiếng Anh, Hán Việt, loại từ); pinyin đề cương được giữ, pinyin khác lưu ở
  `extra.pinyin_alt`. Từ ngoài HSK 2025 được thêm ở trạng thái Chưa học, nhãn `ngoài HSK 2025` (Kho từ → Cấp HSK →
  *Ngoài HSK 2025 (từ file)*). Chạy lại không tạo trùng.
- File cá nhân đặt trong `data/private/` (đã có trong `.gitignore`, không commit).

**Luyện chữ** (`/write`, sidebar trên máy tính; trên điện thoại mở từ trang Hôm nay): nhìn nghĩa → ra chữ, dạng bài khó dần
theo độ nhớ: Chọn chữ → Ghép chữ → Gõ chữ → Viết tay (Hanzi Writer). Cài đặt riêng trong **Cài đặt → Học tập → Luyện chữ**.
Dữ liệu nét chữ (`hanzi-writer-data`) được chép vào `public/hanzi-data` khi `pnpm install`; đáp án nhiễu giống mặt chữ lấy
từ `data/chars/similar.json` (tạo lại: `pnpm build:similar <dictionary.txt>`, xem `data/chars/SOURCE.md`).

## Cài lên điện thoại (PWA)

- iPhone (Safari): nút Chia sẻ → **Thêm vào MH chính**. Android (Chrome): menu ⋮ → **Cài đặt ứng dụng**.
- Mở app ít nhất một lần khi có mạng; sau đó trang Hôm nay và Ôn tập mở được khi offline. Lượt ôn làm offline được
  lưu trên máy và tự đồng bộ khi có mạng lại.
