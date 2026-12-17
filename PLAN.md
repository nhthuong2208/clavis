# CLAVIS: Web app học từ vựng tiếng Trung (dùng cá nhân)

> **CLAVIS** = **C**ontextual **L**earning **A**nd **V**ocabulary **I**n **S**paced repetition.
> *Clavis* trong tiếng Latin nghĩa là "chìa khoá": chìa khoá mở vốn từ khi nói.
> Repo: `clavis` · Khẩu hiệu: *"Unlock your words in context."*

> Tài liệu này dùng để giao việc cho Claude Code. Hãy đặt file ở thư mục gốc của repo và yêu cầu Claude Code làm **lần lượt từng giai đoạn**. Mỗi giai đoạn có prompt mẫu và tiêu chí hoàn thành ở cuối.

---

## 0. Bối cảnh & mục tiêu

**Người dùng:** một người Việt, đang học khoảng nửa đầu HSK4. Học trên cả máy tính lẫn điện thoại. Từ đã học hiện nằm rải rác trong vở viết tay, slide PDF của trung tâm và file bài tập PDF.

**Vấn đề cần giải quyết**
1. Không gom được lượng từ đã học về một chỗ.
2. Khi nói còn lúng túng: không biết dùng từ nào cho đúng, hay dịch từng chữ từ tiếng Việt sang.

**Ba tính năng cốt lõi (v1)**
1. **Nạp từ** vào một kho duy nhất, từ 3 nguồn: gõ tay/dán, ảnh (chụp vở, chụp slide), PDF. Tự lọc trùng.
2. **Ôn tập theo Spaced Repetition** (thuật toán FSRS).
3. **Học theo ngữ cảnh**: cụm từ hay dùng, câu ví dụ vừa trình độ, phân biệt từ dễ nhầm, luyện dịch Việt → Trung theo cụm, hội thoại theo tình huống.

**Nguyên tắc thiết kế**
- Kho từ là trung tâm: mọi nguồn đều đổ về một bảng `words` và được lọc trùng theo chữ Hán.
- Đơn vị học là **cụm từ + ngữ cảnh**, không phải từ đơn lẻ.
- Mở rộng được cho ngôn ngữ khác: mọi bản ghi có `language`. Trường riêng của tiếng Trung (pinyin, Hán Việt, HSK) nằm trong `extra` (JSONB).
- Lớp AI tách riêng, có cấu hình: API key nằm trong biến môi trường, còn **mỗi tác vụ chọn provider/model riêng** (task nhẹ dùng model rẻ, task khó dùng model mạnh) và đổi được ngay trong trang Cài đặt.
- Dùng một mình: một tài khoản, không cần tính năng chia sẻ hay nhiều người dùng.

---

## 1. Kiến trúc & công nghệ

| Phần | Lựa chọn | Lý do |
|---|---|---|
| Framework | **Next.js (App Router) + TypeScript** | Có cả UI lẫn API route (gọi AI ở server, giấu API key) |
| UI | Tailwind CSS + shadcn/ui | Nhanh, responsive, dễ làm giao diện mobile |
| Cơ sở dữ liệu + đăng nhập | **Supabase** (Postgres + Auth + Storage) | Gói miễn phí đủ dùng cá nhân; đồng bộ máy tính ↔ điện thoại |
| Triển khai | **Vercel** | Miễn phí, deploy từ GitHub, có URL để mở trên điện thoại |
| PWA | `next-pwa` hoặc manifest + service worker tự viết | "Cài" lên màn hình điện thoại như app |
| SRS | **`ts-fsrs`** | Bản FSRS chính thức cho TypeScript |
| Pinyin offline | **`pinyin-pro`** | Ra pinyin tức thì, không tốn AI |
| PDF | **`pdfjs-dist`** | Trích text; render trang thành ảnh cho PDF scan |
| Kiểm tra dữ liệu | **`zod`** | Kiểm tra JSON AI trả về |
| Phát âm | Web Speech API (`speechSynthesis`, `zh-CN`) | Miễn phí. Sau này có thể thay bằng TTS của provider |

**Sơ đồ luồng**

```
Trình duyệt (PC / điện thoại, PWA)
   │  UI: Hôm nay · Ôn tập · Nạp từ · Kho từ · Ngữ cảnh · Cài đặt
   ▼
Next.js API routes (server)
   ├─ /api/ai/*  ──► AI Router ──► Anthropic / OpenAI / Gemini (theo config từng task)
   └─ Supabase client (server)
   ▼
Supabase: Postgres (words, cards, review_logs, ...) + Storage (ảnh/PDF gốc)
```

**Cấu trúc thư mục đề xuất**

```
/app
  /(app)/page.tsx            # Hôm nay
  /(app)/review/page.tsx     # Ôn tập
  /(app)/import/page.tsx     # Nạp từ
  /(app)/library/page.tsx    # Kho từ
  /(app)/context/page.tsx    # Ngữ cảnh
  /(app)/settings/page.tsx   # Cài đặt
  /api/ai/extract/route.ts
  /api/ai/enrich/route.ts
  /api/ai/compare/route.ts
  /api/ai/drill/route.ts
  /api/ai/grade/route.ts
  /api/ai/dialog/route.ts
/lib
  /ai/router.ts              # chọn provider + model theo task
  /ai/providers/anthropic.ts
  /ai/providers/openai.ts
  /ai/providers/gemini.ts
  /ai/prompts/*.ts           # prompt + zod schema cho từng task
  /srs/scheduler.ts          # bọc ts-fsrs, xây hàng đợi ôn
  /import/pdf.ts             # pdfjs: trích text / render ảnh
  /import/image.ts           # nén ảnh phía client
  /import/parse-text.ts      # tách dòng, CSV/TSV, Anki export
  /lang/zh.ts                # pinyin-pro, chuẩn hoá chữ Hán, phồn → giản
  /db/*.ts                   # truy vấn Supabase
/supabase/migrations/*.sql
CLAUDE.md
PLAN.md
```

---

## 2. Cấu hình AI (API key + chọn model theo tác vụ)

### 2.1 Biến môi trường (`.env.local`, không commit)

```
ANTHROPIC_API_KEY=
OPENAI_API_KEY=
GEMINI_API_KEY=
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
APP_OWNER_EMAIL=          # chỉ email này được đăng nhập
```

Chỉ cần điền key của provider bạn dùng. Provider nào thiếu key sẽ bị ẩn khỏi danh sách chọn trong Cài đặt.

### 2.2 Bảng định tuyến task → model

Lưu trong bảng `settings` (key `ai_routing`), sửa được ở trang Cài đặt. Giá trị mặc định nằm ở `lib/ai/defaults.ts`:

```ts
export const DEFAULT_AI_ROUTING = {
  extract: { provider: "anthropic", model: "claude-sonnet-5-5" }, // đọc ảnh/PDF: cần vision tốt
  enrich:  { provider: "anthropic", model: "claude-haiku-5-5" },  // pinyin, HV, cụm, ví dụ: chạy nhiều, cần rẻ
  compare: { provider: "anthropic", model: "claude-opus-5-5" },   // phân biệt từ dễ nhầm: cần hiểu sâu
  drill:   { provider: "anthropic", model: "claude-haiku-5-5" },  // tạo câu luyện dịch
  grade:   { provider: "anthropic", model: "claude-sonnet-5-5" }, // chấm câu dịch, chỉ lỗi "word by word"
  dialog:  { provider: "anthropic", model: "claude-sonnet-5-5" }, // viết hội thoại tình huống
} as const;
```

Tên model là ví dụ. Trong Cài đặt cho phép **gõ tên model tuỳ ý**, để khi provider ra model mới chỉ cần sửa chữ, không phải sửa code.

### 2.3 Giao diện chung của AI Router

```ts
type AITask = "extract" | "enrich" | "compare" | "drill" | "grade" | "dialog";

interface AIRequest {
  task: AITask;
  system: string;
  user: string;
  images?: { mediaType: "image/jpeg" | "image/png"; base64: string }[];
  schema: ZodSchema;            // ép output thành JSON hợp lệ
  maxTokens?: number;
}

// router.ts: đọc routing → gọi provider tương ứng → parse JSON → validate zod
// → nếu sai schema, retry 1 lần kèm thông báo lỗi → trả về object đã typed.
```

Yêu cầu thêm:
- Mỗi lần gọi ghi vào bảng `ai_usage` (task, model, token vào/ra, thời gian). Trang Cài đặt hiển thị chi phí ước tính theo tháng.
- Nút **"Kiểm tra kết nối"** cho từng provider trong Cài đặt.
- API key **không bao giờ** được gửi xuống trình duyệt.

---

## 3. Mô hình dữ liệu (Postgres / Supabase)

```sql
-- Từ vựng (kho trung tâm)
create table words (
  id uuid primary key default gen_random_uuid(),
  language text not null default 'zh',
  term text not null,                 -- chữ Hán giản thể, đã chuẩn hoá
  reading text,                       -- pinyin có dấu thanh
  meaning_vi text,                    -- nghĩa tiếng Việt ngắn gọn
  pos text,                           -- loại từ
  level text,                         -- 'HSK4' ...
  extra jsonb default '{}',           -- { han_viet, traditional, measure_word, ... }
  note text,                          -- lưu ý cách dùng / dễ nhầm với
  tags text[] default '{}',
  enriched boolean default false,     -- đã được AI bổ sung chưa
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  unique (language, term)
);

-- Cụm từ & câu ví dụ gắn với từ
create table contexts (
  id uuid primary key default gen_random_uuid(),
  word_id uuid references words(id) on delete cascade,
  kind text check (kind in ('chunk','example','dialog_line')),
  text text not null,                 -- 引起注意
  reading text,
  translation_vi text,
  source text default 'ai',           -- 'ai' | 'user' | 'import'
  created_at timestamptz default now()
);

-- Thẻ ôn (một từ có nhiều loại thẻ)
create table cards (
  id uuid primary key default gen_random_uuid(),
  word_id uuid references words(id) on delete cascade,
  card_type text check (card_type in ('recognize','recall','cloze','chunk','listen')),
  fsrs jsonb not null,                -- trạng thái ts-fsrs (due, stability, difficulty, reps, lapses, state, last_review)
  due timestamptz not null,           -- tách ra để query nhanh
  suspended boolean default false,
  unique (word_id, card_type)
);
create index on cards (due) where not suspended;

-- Lịch sử ôn (thống kê; sau này dùng để tối ưu tham số FSRS)
create table review_logs (
  id bigserial primary key,
  card_id uuid references cards(id) on delete cascade,
  rating smallint,                    -- 1 Again, 2 Hard, 3 Good, 4 Easy
  reviewed_at timestamptz default now(),
  elapsed_days real, scheduled_days real, duration_ms int
);

-- Nguồn nhập (ảnh/PDF gốc)
create table sources (
  id uuid primary key default gen_random_uuid(),
  kind text check (kind in ('manual','image','pdf','csv')),
  label text,                         -- "Bài 12 – HSK4", "Vở tuần 3"
  file_path text,                     -- đường dẫn trong Supabase Storage
  created_at timestamptz default now()
);
create table word_sources (word_id uuid references words(id) on delete cascade,
                           source_id uuid references sources(id) on delete cascade,
                           primary key (word_id, source_id));

-- Ghi chú ngữ cảnh đã lưu (bài phân biệt từ, hội thoại)
create table notes (
  id uuid primary key default gen_random_uuid(),
  kind text check (kind in ('compare','dialog','drill')),
  title text, payload jsonb, created_at timestamptz default now()
);

create table settings (key text primary key, value jsonb);
create table ai_usage (id bigserial primary key, task text, provider text, model text,
                       input_tokens int, output_tokens int, ms int, created_at timestamptz default now());
```

Bật Row Level Security cho mọi bảng. Chỉ user đăng nhập bằng `APP_OWNER_EMAIL` mới được đọc/ghi.

---

## 4. Đặc tả tính năng

### 4.1 Nạp từ: một quy trình chung cho mọi nguồn

```
Đầu vào → Trích xuất → Chuẩn hoá → Lọc trùng → [Màn hình duyệt] → Lưu → Bổ sung AI (chạy nền)
```

**Nguồn 1: Gõ tay / dán / file CSV-TXT**
- Hỗ trợ các dạng mỗi dòng: `注意`, `注意 chú ý`, `注意 - để ý`, `注意\tzhùyì\tchú ý` (Anki export), CSV.
- Một dòng chỉ có nhiều chữ Hán cách nhau bởi dấu cách hoặc `、` thì tách thành nhiều từ.
- Có nút **"Để AI lọc từ vựng"** khi dán cả một đoạn văn.

**Nguồn 2: Ảnh (vở viết tay, slide, ảnh chụp màn hình)**
- Chọn nhiều ảnh cùng lúc. Nén phía client (cạnh dài ≤ 1600px, JPEG 0.85). Chuyển HEIC nếu cần.
- Gửi tới task `extract` (vision). Mỗi ảnh một request, chạy song song tối đa 2 request.
- Lưu ảnh gốc vào Storage và liên kết với `sources`.

**Nguồn 3: PDF (slide trung tâm, bài tập)**
- Chọn khoảng trang. Chế độ: *Tự động* / *Chỉ text* / *Đọc như ảnh*.
- *Tự động*: trang có ≥ 8 chữ Hán trích được bằng pdfjs thì gửi text. Trang ít chữ (bản scan) thì render thành ảnh rồi gửi vision.
- Gom text theo lô khoảng 6000 ký tự mỗi request.

**Tuỳ chọn trích xuất:** "Chỉ từ trọng tâm (từ mới, từ được tô đậm/ghi nghĩa)" hoặc "Tất cả từ từ HSK3 trở lên".

**Chuẩn hoá:** cắt khoảng trắng, chuyển phồn thể → giản thể, bỏ ký tự không phải chữ Hán ở đầu/cuối.

**Màn hình duyệt (bắt buộc, để kho không bị rác)**
- Bảng gồm: ☑ · chữ Hán (sửa được) · pinyin · nghĩa (sửa được) · trạng thái **Mới / Đã có trong kho**.
- Từ đã có thì mặc định bỏ tick. Nếu tick, chỉ gắn thêm nhãn nguồn vào từ cũ.
- Ô **Nhãn nguồn** (ví dụ "Bài 12 – HSK4") được áp cho cả lô.
- Nút "Thêm N từ vào kho".

**Bổ sung AI (task `enrich`)**: chạy nền theo lô 8–10 từ, có thanh tiến độ. Mỗi từ được điền:
- pinyin (đối chiếu với `pinyin-pro`; lệch thì ưu tiên AI vì AI xử lý được đa âm theo ngữ cảnh)
- **âm Hán Việt**, nghĩa tiếng Việt, loại từ, cấp HSK
- 3–4 **cụm thường dùng** (搭配)
- 2 **câu ví dụ** với từ vựng ≤ trình độ người học, ưu tiên dùng từ đã có trong kho
- 1 dòng lưu ý cách dùng / dễ nhầm với từ nào

**Bonus:** sau khi nạp một văn bản, hiển thị "Bạn đã biết X% từ trong văn bản này".

### 4.2 Ôn tập theo Spaced Repetition

**Thuật toán:** `ts-fsrs`, desired retention mặc định 0.9 (đổi được: 0.85 / 0.9 / 0.95).

**Các loại thẻ của một từ, mở khoá dần:**

| Thứ tự | Loại thẻ | Mặt trước | Mặt sau | Điều kiện |
|---|---|---|---|---|
| 1 | `recognize`: Nhận diện | 注意 | pinyin, Hán Việt, nghĩa, cụm, ví dụ, 🔊 | luôn có |
| 2 | `recall`: Nhớ lại | "chú ý, để ý" (+ nút gợi ý Hán Việt) | 注意 | mở sau khi thẻ 1 đã ôn ≥ 1 lần |
| 3 | `cloze`: Điền vào câu | 过马路要____安全 + bản dịch | câu đầy đủ, từ được tô màu | có câu ví dụ chứa từ |
| 4 | `chunk`: Nói cụm | "thu hút sự chú ý" | 引起注意 | có cụm từ |
| 5 | `listen`: Nghe (tuỳ chọn) | 🔊 phát âm | chữ + nghĩa | bật trong Cài đặt |

- Thẻ `recall` và `chunk` có ô **gõ câu trả lời** (không bắt buộc). Nếu có gõ, so sánh và báo ✓/✗.
- **Không ôn 2 thẻ của cùng một từ trong cùng một ngày** (bury siblings).
- Giới hạn mỗi ngày: số **từ mới** (mặc định 15) và số **lượt ôn** tối đa (mặc định 200).
- Hàng đợi: thẻ đến hạn sắp theo `due`, chèn 1 từ mới sau mỗi 4 thẻ ôn.
- Bấm **Again** thì thẻ quay lại sau 3 thẻ khác trong cùng phiên.
- Nút chấm điểm hiện khoảng thời gian dự kiến (ví dụ "10 ph · 1 ngày · 3 ngày · 8 ngày").
- Phím tắt trên máy tính: `Space` lật thẻ, `1–4` chấm điểm, `Z` hoàn tác.
- Có nút **Hoàn tác** cho lượt chấm gần nhất.

**Trạng thái của một từ** (dùng để lọc và thống kê): Mới → Đang học (S < 7 ngày) → Đang nhớ (S < 21) → **Đã thuộc** (S ≥ 21 cho cả `recognize` và `recall`).

### 4.3 Học theo ngữ cảnh (trang "Ngữ cảnh")

**a) Phân biệt từ dễ nhầm (近义词辨析)**: task `compare`, nên dùng model mạnh
- Nhập 2–4 từ (ví dụ `知道 认识 了解`), hoặc bấm **"Gợi ý từ kho của tôi"** để AI quét kho và đề xuất 6–8 nhóm dễ nhầm.
- Kết quả gồm: tóm tắt điểm khác cốt lõi; với từng từ là nghĩa cốt lõi, khi nào dùng, cụm hay đi kèm, câu đúng, câu sai thường gặp kèm lý do; mẹo nhớ; **5 câu trắc nghiệm** chọn từ đúng, có giải thích.
- Lưu vào `notes` để xem lại.

**b) Luyện dịch Việt → Trung theo cụm**: task `drill` để tạo câu, task `grade` để chấm
- Chọn nguồn từ: *vừa ôn 3 ngày gần đây* / *sắp đến hạn* / *theo nhãn* / *ngẫu nhiên*.
- AI tạo 5 câu tiếng Việt tự nhiên, mỗi câu nhắm tới một cụm mục tiêu, có gợi ý ẩn.
- Người học gõ câu tiếng Trung (hoặc đọc bằng bàn phím giọng nói của điện thoại).
- Kết quả chấm gồm: điểm, câu đã sửa (giữ sát ý người học), 1–2 cách nói tự nhiên của người bản xứ, danh sách lỗi bằng tiếng Việt (**đặc biệt chỉ rõ chỗ "dịch từng chữ" từ tiếng Việt**), và một cụm nên học, có nút "Thêm vào kho".

**c) Hội thoại theo tình huống**: task `dialog`
- Chọn hoặc nhập chủ đề (đi khám bệnh, phỏng vấn xin việc, mua sắm online, phàn nàn với chủ nhà…).
- AI viết hội thoại 8–12 câu, chủ yếu dùng từ đã có trong kho, thêm vài từ mới (i+1).
- Bật/tắt pinyin và bản dịch. Bấm vào câu để nghe. Danh sách cụm hay có nút "Thêm vào kho".

### 4.4 Các trang khác

- **Hôm nay:** số thẻ cần ôn, số từ mới, nút "Bắt đầu ôn"; thẻ "Từ của ngày" (một từ đã học ngẫu nhiên); 4 chỉ số (tổng từ, đã thuộc, đang học, chuỗi ngày); biểu đồ 14 ngày qua; dự báo lượng ôn 7 ngày tới; các từ mới nạp gần đây.
- **Kho từ:** tìm kiếm (theo chữ Hán, pinyin không dấu, nghĩa, Hán Việt); lọc theo trạng thái / nhãn / HSK / "chưa bổ sung AI"; xem và sửa chi tiết; sửa cụm và ví dụ; "Bổ sung AI cho các từ còn thiếu"; xoá; "Học lại từ đầu".
- **Cài đặt:** trình độ (`HSK4 – nửa đầu`, dùng trong mọi prompt); số từ mới/ngày; số lượt ôn tối đa/ngày; retention; bật/tắt từng loại thẻ; tự phát âm; tự bổ sung AI khi nạp; **bảng định tuyến AI** (task → provider + model); thống kê chi phí AI; **Xuất / Nhập JSON** (sao lưu) và **xuất CSV** (dùng được cho Anki).

### 4.5 Giao diện

- Mobile-first. Trên điện thoại dùng thanh điều hướng dưới (Hôm nay · Ôn tập · Nạp từ · Kho từ · Ngữ cảnh), Cài đặt đặt ở góc trên.
- Chữ Hán hiển thị bằng font serif (Noto Serif SC), UI dùng Be Vietnam Pro.
- Hỗ trợ dark mode.
- Ô bấm ≥ 44px, ô nhập ≥ 16px (tránh iOS tự zoom).

---

## 5. Prompt & JSON schema cho các task AI

Mọi prompt đều nhận biến `{level}` (từ Cài đặt) và yêu cầu **chỉ trả JSON**. Output luôn được validate bằng zod.

**extract**
```
System: Bạn trích xuất từ vựng tiếng Trung cho người Việt trình độ {level}.
Tài liệu có thể là slide bài học, bài tập, hoặc vở ghi viết tay.
Liệt kê các TỪ/CỤM TỪ người học đang học (từ mới, từ tô đậm, từ có ghi nghĩa).
Bỏ qua số trang, tiêu đề, hướng dẫn làm bài. Dùng giản thể.
Nếu tài liệu có ghi nghĩa/pinyin thì giữ nguyên; nếu không thì tự điền chính xác.
Chế độ: {mode: "focus" | "all"}.
Output: { "words": [ { "term": "", "reading": "", "meaning_vi": "" } ] }
```

**enrich** (theo lô)
```
Input: [{ term, meaning_hint? }], danh sách tối đa 150 từ người học đã biết.
Output: { "items": [ {
  "term": "", "reading": "", "han_viet": "", "meaning_vi": "", "pos": "", "hsk": 4,
  "chunks":   [ { "zh": "", "py": "", "vi": "" } ],   // 3–4 cụm tự nhiên nhất
  "examples": [ { "zh": "", "py": "", "vi": "" } ],   // 2 câu, từ vựng ≤ {level}, ưu tiên từ đã biết
  "note": ""                                          // lưu ý / dễ nhầm với
} ] }
```

**compare**
```
Output: { "title": "", "summary": "",
  "items": [ { "word": "", "py": "", "core": "", "usage": "", "collocations": [""],
               "example": { "zh": "", "py": "", "vi": "" },
               "common_mistake": { "zh": "", "why": "" } } ],
  "tips": [""],
  "quiz": [ { "sentence": "…___…", "vi": "", "options": [""], "answer": "", "explain": "" } ] }
```

**drill**
```
Input: các từ mục tiêu kèm cụm.
Output: { "items": [ { "vi": "", "target": "", "hint": "" } ] }   // 5 câu, tình huống đời thường
```

**grade**
```
Input: { vi, target, answer }
Output: { "score": 0-100, "verdict": "natural" | "understandable" | "wrong",
  "corrected": "", "natural": [""], "natural_py": "",
  "issues": [""],            // tiếng Việt; chỉ rõ chỗ dịch word-by-word
  "chunk_to_learn": { "zh": "", "py": "", "vi": "" } }
```

**dialog**
```
Input: chủ đề + danh sách từ đã biết.
Output: { "title": "", "lines": [ { "who": "A", "zh": "", "py": "", "vi": "" } ],
  "chunks": [ { "zh": "", "py": "", "vi": "", "is_new": true } ] }
```

---

## 6. Lộ trình: từng giai đoạn để giao cho Claude Code

> Mỗi giai đoạn: dán prompt mẫu cho Claude Code, chạy thử, kiểm tra theo tiêu chí, commit, rồi mới sang giai đoạn sau.

### Giai đoạn 1: Khung dự án & dữ liệu
**Prompt mẫu:**
> Đọc PLAN.md. Thực hiện Giai đoạn 1: khởi tạo project `clavis` bằng Next.js + TypeScript + Tailwind + shadcn/ui; kết nối Supabase; viết migration theo mục 3 kèm RLS; đăng nhập bằng magic link, chỉ cho phép `APP_OWNER_EMAIL`; layout responsive với 6 trang rỗng và thanh điều hướng như mục 4.5; tạo CLAUDE.md tóm tắt quy ước của dự án. Chưa làm AI.

**Xong khi:** đăng nhập được trên cả máy tính và điện thoại; migration chạy được; deploy lên Vercel thành công.

### Giai đoạn 2: Kho từ + nhập tay + ôn FSRS (MVP)
**Prompt mẫu:**
> Thực hiện Giai đoạn 2 trong PLAN.md: trang Kho từ (mục 4.4), nhập tay/dán/CSV (mục 4.1, nguồn 1, chưa dùng AI; pinyin lấy từ pinyin-pro), màn hình duyệt và lọc trùng, ôn tập với ts-fsrs gồm thẻ `recognize` và `recall` theo đúng quy tắc ở mục 4.2 (bury siblings, giới hạn mỗi ngày, hoàn tác, phím tắt). Viết unit test cho scheduler và parser.

**Xong khi:** dán được 50 từ, ôn được hằng ngày; dữ liệu đồng bộ giữa điện thoại và máy tính. *Từ đây bắt đầu dùng thật được.*

### Giai đoạn 3: Lớp AI + cấu hình model
**Prompt mẫu:**
> Thực hiện Giai đoạn 3: AI Router theo mục 2 (Anthropic trước, OpenAI/Gemini sau, chung một interface), bảng định tuyến task → model sửa được trong Cài đặt, ghi `ai_usage`, nút kiểm tra kết nối. Làm task `enrich` (mục 5) với hàng đợi chạy nền theo lô; nút "Bổ sung AI" trong Kho từ. Mở thêm thẻ `cloze` và `chunk`.

**Xong khi:** đổi model trong Cài đặt thì request sau dùng model mới; từ được điền đủ Hán Việt, cụm và ví dụ.

### Giai đoạn 4: Nạp từ từ ảnh & PDF
**Prompt mẫu:**
> Thực hiện Giai đoạn 4: nạp từ ảnh (nén client, vision) và PDF (pdfjs-dist, chế độ Tự động/Text/Ảnh, chọn khoảng trang) theo mục 4.1, dùng task `extract`; lưu file gốc vào Supabase Storage; dùng chung màn hình duyệt; hiển thị tiến độ từng trang/ảnh.

**Xong khi:** chụp 1 trang vở và tải 1 file slide PDF thì ra danh sách từ đúng, được đánh dấu trùng chính xác.

### Giai đoạn 5: Học theo ngữ cảnh
**Prompt mẫu:**
> Thực hiện Giai đoạn 5: trang Ngữ cảnh gồm Phân biệt từ dễ nhầm, Luyện dịch Việt → Trung và Hội thoại tình huống theo mục 4.3, dùng các task `compare`, `drill`, `grade`, `dialog` ở mục 5; lưu vào `notes`; nút "Thêm vào kho" cho cụm mới.

**Xong khi:** làm trọn một bài phân biệt 知道/认识/了解 và 5 câu dịch có chấm điểm.

### Giai đoạn 6: Hoàn thiện
- Trang Hôm nay đầy đủ thống kê; PWA (cài lên điện thoại, mở offline để ôn, đồng bộ lại khi có mạng).
- Xuất/nhập JSON, xuất CSV cho Anki.
- Thẻ `listen`; tối ưu tham số FSRS từ `review_logs` (bộ tối ưu của `ts-fsrs` / `fsrs-rs`).
- Chuẩn bị mở rộng ngôn ngữ thứ hai: tách `lib/lang/zh.ts` thành interface `LanguagePack`.

---

## 7. Gợi ý nội dung CLAUDE.md (để Claude Code nhớ quy ước)

```md
# CLAVIS: quy ước dự án
- Tên app: CLAVIS (Contextual Learning And Vocabulary In Spaced repetition). Repo/package: `clavis`.
- Đọc PLAN.md trước khi làm. Chỉ làm giai đoạn được yêu cầu.
- UI và nội dung hiển thị bằng tiếng Việt; code, tên biến, commit bằng tiếng Anh.
- Mọi lời gọi AI đi qua lib/ai/router.ts; không gọi SDK provider trực tiếp ở nơi khác.
- Mọi output AI phải validate bằng zod; không render HTML từ output AI.
- API key chỉ dùng ở server; không bao giờ gửi xuống client.
- Chuẩn hoá chữ Hán bằng lib/lang/zh.ts trước khi lưu hoặc so trùng.
- Viết test cho lib/srs và lib/import. Chạy `pnpm test` và `pnpm lint` trước khi báo xong.
```

---

## 8. Việc bạn cần chuẩn bị trước khi bắt đầu

1. Tài khoản **GitHub**, **Supabase**, **Vercel** (đều có gói miễn phí).
2. API key của **ít nhất một provider AI** (ví dụ Anthropic), có nạp sẵn một ít credit.
3. Vài mẫu dữ liệu thật để test: 2–3 ảnh chụp vở, 1 file slide PDF, 1 file bài tập PDF.
4. (Tuỳ chọn) Nếu đang có từ trong Anki/Excel: xuất ra CSV/TXT để nạp ở giai đoạn 2.

---

## 9. Bổ sung (cập nhật 13/12/2026): giới hạn gói Free của Supabase

> Các mục dưới đây **chỉ thêm mới**, không thay đổi những gì đã làm ở các giai đoạn trước. Không cần sửa schema ở mục 3.

**Bối cảnh:** gói Free của Supabase có 500 MB database (đủ cho khoảng 25.000–50.000 từ), 1 GB lưu file, **tự tạm dừng project nếu một tuần không có hoạt động**, và **không có backup tự động**.

### 9.1 Giữ project không bị tạm dừng (làm ở bất kỳ giai đoạn nào sau Giai đoạn 1)
- Tạo route `/api/cron/keepalive`: chạy một truy vấn nhẹ (ví dụ `select count(*) from words`).
- Bảo vệ route bằng header `Authorization: Bearer ${CRON_SECRET}` (thêm `CRON_SECRET` vào `.env.local` và vào biến môi trường trên Vercel).
- Khai báo Vercel Cron trong `vercel.json`, chạy 3 ngày một lần.

### 9.2 Backup tự động hằng tuần (Giai đoạn 6, hoặc sớm hơn nếu muốn)
- Route `/api/cron/backup`, chạy hằng tuần bằng Vercel Cron và dùng chung `CRON_SECRET`.
- Xuất toàn bộ `words`, `contexts`, `cards`, `review_logs`, `notes`, `settings` ra một file JSON nén (`.json.gz`), lưu vào bucket Storage `backups/`.
- Chỉ giữ 8 bản gần nhất; bản cũ hơn tự xoá để không tốn dung lượng.
- Trang Cài đặt có thêm: danh sách các bản backup, nút tải về, nút "Backup ngay".
- Gợi ý: định kỳ tải một bản về máy hoặc Google Drive, phòng khi mất cả project.

### 9.3 Tiết kiệm dung lượng lưu file (Giai đoạn 4)
- Thêm cài đặt `keep_source_files`: *Lưu ảnh đã nén* (mặc định) / *Không lưu file gốc sau khi nạp*.
- PDF: **không lưu file PDF gốc**, chỉ lưu ảnh nén của những trang đã xử lý (nếu bật lưu).
- Ảnh luôn được nén trước khi upload (cạnh dài ≤ 1600px, JPEG 0.8).
- Trang Cài đặt hiển thị dung lượng đã dùng: database (MB / 500) và Storage (MB / 1024), kèm cảnh báo khi vượt 80%.

**Prompt mẫu cho Claude Code:**
> PLAN.md vừa được bổ sung mục 9. Hãy làm mục 9.1 ngay. Ghi nhớ 9.2 cho Giai đoạn 6 và 9.3 cho Giai đoạn 4. Không thay đổi phần đã làm.

---

## 10. Giai đoạn 7: Kho từ HSK 3.0 dựng sẵn (cập nhật 13/12/2026)

> Thực hiện sau khi Giai đoạn 1–6 đã xong. Mọi thay đổi đều **thêm vào**: hệ thống ôn tập, nạp từ và AI giữ nguyên cách hoạt động.

### 10.1 Mục tiêu
- Có sẵn **toàn bộ từ vựng HSK 3.0 theo đề cương thi 2025** (《HSK考试大纲》, 中外语言交流合作中心, ban hành 11/2025, hiệu lực từ 7/2026), chia theo cấp: HSK1 300 · HSK2 200 · HSK3 500 · HSK4 1.000 · HSK5 1.600 · HSK6 1.800 · HSK7–9 5.600 = **11.000 từ**.
- Người dùng đánh dấu từ đã học (nhanh, theo lô) thay vì phải đi tìm tài liệu để nạp.
- Từ mới mỗi ngày tự lấy theo lộ trình HSK khi không còn từ tự nạp.
- Xem được tiến độ theo từng cấp (% đã biết / đang học / chưa học).

### 10.2 Nguồn dữ liệu
- Dùng bản CSV/TSV đã trích từ đề cương 2025, ví dụ:
  - `github.com/ofou/hsk` → `词汇.csv` (bản sao hệ thống tra cứu chính thức, số thứ tự 1–11000, ranh giới cấp ở 300/500/1000/2000/3600/5400)
  - hoặc `github.com/harukicoder/hsk30` → `corpus/syllabus2025/syllabus2025_entries.tsv`
- Claude Code: tải **một** nguồn, kiểm tra cột (chữ Hán, pinyin, loại từ, cấp, số thứ tự), đối chiếu tổng số 11.000 và số từ từng cấp như trên, rồi lưu vào repo tại `data/hsk/hsk30-2025.csv` kèm `data/hsk/SOURCE.md` (ghi nguồn, ngày tải, giấy phép). App **không tải dữ liệu lúc chạy**, chỉ đọc file trong repo khi seed.
- Ghi chú: giáo trình Hán ngữ (Hanyu Jiaocheng) và HSK 2.0 cũ chia cấp khác. App chỉ dùng chuẩn 2025; từ ngoài danh sách gắn nhãn `ngoài HSK`.

### 10.3 Thay đổi dữ liệu (migration thêm cột, không xoá gì)
```sql
alter table words add column status text not null default 'learning'
  check (status in ('catalog','learning','known','ignored'));
alter table words add column hsk_level text;        -- '1'..'6' | '7-9' | null (ngoài HSK)
alter table words add column hsk_order int;         -- số thứ tự chính thức 1..11000
create index on words (status);
create index on words (hsk_level, hsk_order);
```
- Từ **đã có** trong kho giữ `status = 'learning'`; nếu khớp danh sách HSK thì điền thêm `hsk_level`, `hsk_order`.
- Từ **mới seed** vào có `status = 'catalog'` và **không tạo thẻ ôn**.
- **Đa âm / biến thể:** đề cương có thể có cùng chữ với nhiều cách đọc (ví dụ 得, 长, 行) hoặc dạng `A｜B`. Giữ nguyên ràng buộc `unique (language, term)`: mỗi chữ một dòng; các cách đọc khác lưu ở `extra.readings`, biến thể ở `extra.variants`; `hsk_level` lấy cấp thấp nhất.

### 10.4 Trạng thái từ & quy tắc tạo thẻ
| Trạng thái | Ý nghĩa | Thẻ ôn |
|---|---|---|
| `catalog` | Có trong HSK, chưa học | Không có |
| `learning` | Đang học | Tạo thẻ như hiện tại (mở khoá dần theo mục 4.2) |
| `known` | Đã biết từ trước | Tạo thẻ `recognize` + `recall` với trạng thái FSRS ban đầu như đã ôn **Easy**, hạn ôn đầu tiên rải ngẫu nhiên trong **14–28 ngày** (tránh dồn một ngày) |
| `ignored` | Không học (tên riêng, quá chuyên ngành…) | Không có; ẩn khỏi lộ trình |

- Chuyển `catalog → learning/known`: tạo thẻ. Chuyển về `catalog/ignored`: **tạm ngưng** thẻ (`suspended = true`), không xoá lịch sử.
- Hàng đợi ôn, thống kê "Hôm nay" và số từ trong kho **bỏ qua** `catalog` và `ignored`.

### 10.5 Cách đánh dấu từ đã học
1. **Đánh dấu cả cấp:** trang "Lộ trình HSK" có nút "Đánh dấu HSK1 đã biết", v.v., có hộp xác nhận và nút hoàn tác.
2. **Chế độ lướt nhanh (triage):** chọn cấp → hiện từng từ (chữ Hán to; chạm để xem pinyin và nghĩa) → 3 nút *Biết* (`known`) / *Chưa chắc* (`learning`) / *Không biết* (giữ `catalog`, đưa lên đầu lộ trình). Phím tắt `1/2/3`, vuốt trên điện thoại. Có hoàn tác. Lưu vị trí để lần sau lướt tiếp.
3. **Trong Kho từ:** lọc theo cấp HSK và trạng thái; chọn nhiều từ để đổi trạng thái hàng loạt; mỗi từ có menu đổi trạng thái.
4. **Nạp từ tài liệu (mục 4.1):** màn hình duyệt thêm trạng thái **"Có trong HSK – chưa học"** (tick sẵn). Khi lưu, chuyển từ đó `catalog → learning` và gắn nhãn nguồn, không tạo bản ghi mới. Từ đã `learning/known` vẫn là "Đã có trong kho".

### 10.6 Từ mới mỗi ngày theo lộ trình
- Cài đặt **"Nguồn từ mới"**: (a) chỉ từ tự nạp · (b) **từ tự nạp trước, hết thì lấy theo lộ trình HSK** (mặc định) · (c) chỉ theo lộ trình HSK.
- Cài đặt **"Cấp đang học"** (mặc định: HSK4). Lộ trình lấy `catalog` theo `hsk_order` tăng dần, bắt đầu từ các cấp thấp hơn còn sót, rồi tới cấp đang học.
- Khi một từ được lấy vào học: `catalog → learning`, rồi chạy bổ sung AI (task `enrich`) nếu chưa có.

### 10.7 Dùng AI tiết kiệm
- **Không** chạy `enrich` đầy đủ cho cả 11.000 từ. Chỉ chạy khi từ chuyển sang `learning`/`known`, hoặc khi người dùng bấm.
- Tuỳ chọn (Cài đặt → "Dịch nghĩa cho toàn bộ danh sách HSK"): chạy một lần với model rẻ, theo lô 50 từ, chỉ điền `meaning_vi` + `extra.han_viet`, để tìm kiếm trong kho bằng tiếng Việt. Có thanh tiến độ, tạm dừng/tiếp tục được, và báo trước số lượt gọi.

### 10.8 Trang "Lộ trình HSK" (mới)
- Mỗi cấp hiện một thanh tiến độ xếp chồng: đã thuộc / đang học / đã biết / chưa học, kèm số từ và %.
- Bấm vào một cấp: danh sách từ của cấp đó (lọc theo trạng thái) + nút "Lướt nhanh cấp này" + "Đánh dấu cả cấp…".
- Trang Hôm nay có thêm một dòng: "HSK4: 312/1.000 từ (31%)".

### 10.9 Seed & kiểm thử
- Script `pnpm seed:hsk`: đọc CSV, upsert theo `term`; **chạy lại nhiều lần không tạo trùng**; không ghi đè `status`, nghĩa hay ghi chú người dùng đã sửa.
- Test: đếm đủ 11.000 dòng và đúng số từ mỗi cấp; xử lý đa âm/biến thể; chuyển trạng thái tạo/tạm ngưng thẻ đúng; hàng đợi ôn không chứa từ `catalog`; seed lần 2 không đổi dữ liệu.
- Dung lượng: từ `catalog` chỉ có một dòng `words` (không thẻ, không lịch sử), 11.000 dòng khoảng vài chục MB, vẫn trong giới hạn 500 MB.

**Prompt mẫu cho Claude Code:**
> Đọc mục 10 trong PLAN.md và thực hiện Giai đoạn 7 theo thứ tự: 10.2 (tải và kiểm tra dữ liệu HSK 2025, lưu vào repo) → 10.3 (migration) → 10.9 (script seed + test) → 10.4 → 10.5 → 10.6 → 10.8 → 10.7. Trước khi bắt đầu, cho mình xem cột dữ liệu và số từ từng cấp của nguồn bạn chọn để mình xác nhận. Không thay đổi logic FSRS và các luồng nạp từ hiện có, ngoài những gì mục 10 yêu cầu.

---

## 11. Giai đoạn 8: Nạp file từ vựng HSK (Excel) + Luyện chữ Hán (cập nhật 17/12/2026)

> Thực hiện sau Giai đoạn 7. Mọi thay đổi đều **thêm vào**; ôn tập FSRS hiện có giữ nguyên.

### 11.1 Dữ liệu đầu vào
- Người dùng có **một file Excel (.xlsx)**, **mỗi sheet là một cấp** (HSK1 → HSK9, hoặc HSK7–9 gộp). Cột giống mẫu:

| STT | Từ vựng | Pinyin | Nghĩa | Tiếng Anh |
|---|---|---|---|---|
| 390 | 那时候 | nà shí hou | lúc đó, khi đó | at that time |
| 391 | 那样 | nà yàng | như vậy | that kind; like that; such |
| 392 | 南方 | nán fāng | miền Nam, phương Nam | south |
| 393 | 难过 | nánguò | buồn bã | sorry, sad |

- Đặc điểm cần xử lý:
  - **Cấp HSK lấy từ tên sheet** (`HSK1`, `HSK 4`, `Cấp 7-9`…); không đoán được thì hỏi người dùng ghép tay.
  - Dòng tiêu đề có thể không nằm ở dòng 1 (có thể có dòng tiêu đề lớn hoặc dòng trống phía trên): tự tìm dòng chứa "Từ vựng"/"Pinyin".
  - Tên cột có thể khác nhau giữa các sheet: nhận diện không phân biệt hoa thường, bỏ dấu; cột **Hán Việt** và **Loại từ** nếu có thì đọc, không có thì để trống.
  - Pinyin **không đồng nhất** về dấu cách ("nà shí hou" / "nánguò").
  - "Nghĩa" có nhiều nghĩa cách nhau bằng dấu phẩy; "Tiếng Anh" dùng `,` hoặc `;`.
  - Bỏ qua dòng trống, dòng không có chữ Hán, ô gộp (merged cell) dùng làm tiêu đề nhóm.

### 11.2 Đọc file Excel
- Đặt file tại `data/private/hanzii/hsk.xlsx`. **Bảo vệ dữ liệu:** thêm `data/private/` vào `.gitignore`; đây là dữ liệu chỉ dùng cá nhân, **không commit lên repo**.
- Module `lib/import/xlsx-vocab.ts` (dùng `exceljs` hoặc `xlsx`/SheetJS), dùng chung cho script và UI: đọc mọi sheet → danh sách dòng chuẩn hoá `{ stt, term, pinyin, meaning_vi, gloss_en, han_viet, pos, level, sheet }` + **báo cáo** từng sheet: số dòng đọc được, STT bị thiếu/nhảy, dòng bị bỏ qua (kèm lý do), từ trùng giữa các sheet.
- Hai cách chạy:
  1. **Script:** `pnpm import:vocab data/private/hanzii/hsk.xlsx [--dry-run]`.
  2. **Giao diện:** màn hình Nạp từ có thêm nguồn **"File từ vựng (Excel/CSV)"**: chọn file → xem danh sách sheet và cấp nhận diện được → bước **ghép cột** (đã đoán sẵn, sửa được) → xem trước 20 dòng mỗi sheet → báo cáo dry-run → bấm "Nạp". App nhớ cách ghép cột cho lần sau.
- Từ trùng giữa các sheet: giữ cấp thấp nhất, gộp nghĩa không trùng.

### 11.3 Gộp vào kho (theo chữ Hán đã chuẩn hoá)
Qua script hoặc UI ở 11.2, **luôn chạy thử (dry-run) trước**, in báo cáo, rồi mới ghi:

| Trường hợp | Xử lý |
|---|---|
| Từ **đã có** trong 11.000 từ HSK 2025 | **Chỉ điền ô còn trống**: `meaning_vi`, `extra.gloss_en`, `extra.han_viet`, `pos`. Không ghi đè dữ liệu người dùng đã sửa tay. Giữ `reading` (pinyin) của đề cương; nếu pinyin trong file khác (so sau khi bỏ dấu cách và viết thường) thì lưu vào `extra.pinyin_alt` |
| Từ **chưa có** (ngoài 11.000 từ) | **Thêm mới**: `status = 'catalog'`, `hsk_level = null`, nhãn `file-hsk` + `ngoài HSK 2025` |
| Mọi từ | Lưu `extra.file_level` (cấp theo sheet) và `extra.file_stt`; `extra.meaning_source = 'file'` |

- Chuẩn hoá pinyin khi lưu: bỏ khoảng trắng thừa, viết thường, giữ dấu thanh.
- Từ đã có nghĩa tiếng Việt thì **không cần AI để dịch nghĩa**; AI chỉ còn dùng cho cụm từ và câu ví dụ (theo mục 10.7).
- Báo cáo cuối: số từ khớp, số từ mới, số từ có pinyin khác, số dòng lỗi. Danh sách từ mới hiển thị trong Kho từ qua bộ lọc "ngoài HSK 2025".
- Chạy lại nhiều lần không tạo trùng, không thay đổi dữ liệu đã có.

### 11.4 Chế độ "Luyện chữ Hán" (nhìn nghĩa → ra chữ)
**Loại thẻ mới `write`** (thêm vào ràng buộc `cards.card_type`), lịch ôn FSRS riêng. **Dạng bài tự khó dần theo stability (S) của thẻ:**

| Mức nhớ | Dạng bài | Mô tả |
|---|---|---|
| Thẻ mới / S < 3 ngày | **Chọn chữ** | Cho nghĩa tiếng Việt (+ pinyin tuỳ chọn) → chọn 1 trong 4 đáp án. Đáp án nhiễu **giống mặt chữ**: cùng thành phần/bộ thủ (待/持/特, 已/己); với từ nhiều chữ thì chỉ đổi 1 chữ |
| S 3–10 ngày | **Ghép chữ** | Chọn đúng **từng chữ theo thứ tự** từ lưới 8–12 chữ xáo trộn (có chữ nhiễu giống mặt) |
| S 10–30 ngày | **Gõ chữ** | Gõ bằng bộ gõ pinyin của máy; so sánh chữ Hán sau khi chuẩn hoá |
| S ≥ 30 ngày | **Viết tay** | Viết từng nét bằng **Hanzi Writer** (chế độ quiz): sai một nét 3 lần thì hiện gợi ý nét đó |

- **Tự chấm điểm FSRS:** đúng ngay và nhanh (< 8 giây) = Easy · đúng ngay = Good · sai 1–2 lần hoặc dùng gợi ý = Hard · sai hẳn hoặc bấm "Chịu" = Again. Người dùng có thể đổi điểm trước khi sang thẻ tiếp theo.
- **Sau mỗi thẻ:** hiện chữ đúng, **Hán Việt**, pinyin, phát âm, hoạt ảnh thứ tự nét (Hanzi Writer).
- **Chữ không có dữ liệu nét** thì chuyển sang dạng "Gõ chữ".
- **Theo dõi chữ hay nhầm:** ghi lại cặp (chữ đúng, chữ đã chọn nhầm) vào `extra.confusions`; định kỳ tạo phiên "Chữ hay nhầm" luyện riêng.
- **Chạy nhanh 60 giây (tuỳ chọn):** chỉ dạng Chọn chữ, kết quả vẫn ghi vào FSRS (lần trả lời đầu tiên của mỗi thẻ). Hiện chuỗi đúng và điểm của ngày.

### 11.5 Lộ trình & cài đặt cho Luyện chữ
- Cài đặt riêng: **từ mới/ngày** (mặc định 10), **lượt ôn tối đa/ngày**, **cấp bắt đầu** (mặc định HSK1), **nguồn**: theo thứ tự HSK 2025 / theo STT trong file Excel.
- Từ được đưa vào Luyện chữ: theo lộ trình đã chọn, cộng thêm từ `known` và `learning` **chưa có thẻ `write`** (biết nghĩa chưa chắc đã viết được chữ).
- Thẻ `write` đi **hàng đợi riêng** (trang "Luyện chữ"), không trộn với hàng đợi ôn hiện tại. Trang Hôm nay hiện thêm số thẻ Luyện chữ cần ôn.
- Không ôn thẻ `write` và thẻ `recall` của cùng một từ trong cùng ngày (bury siblings như mục 4.2).

### 11.6 Kỹ thuật
- **Hanzi Writer** (`hanzi-writer`, MIT) + dữ liệu nét `hanzi-writer-data` (từ dự án Make Me a Hanzi, khoảng 9.000 chữ, giấy phép Arphic Public License): tải theo từng chữ khi cần, cache trên trình duyệt (dùng được offline khi đã cài PWA).
- **Đáp án nhiễu giống mặt chữ:** dùng dữ liệu phân tách thành phần chữ (`dictionary.txt` của Make Me a Hanzi). Tạo sẵn `data/chars/similar.json` (mỗi chữ có khoảng 10 chữ giống nhất: cùng thành phần, cùng bộ thủ, số nét gần nhau). **Không dùng AI.**
- Trên điện thoại: vùng viết tay tối thiểu 280×280, chặn cuộn trang khi đang viết, có nút "Viết lại".

### 11.7 Kiểm thử
- Đọc Excel: test với file mẫu nhỏ có nhiều sheet, tiêu đề không ở dòng 1, tên cột khác nhau, ô trống, ô gộp; số dòng khớp STT; nhận diện cấp từ tên sheet.
- Import: dry-run không ghi gì; chạy 2 lần không tạo trùng; không ghi đè trường đã sửa tay; từ ngoài danh sách được thêm với đúng nhãn.
- Luyện chữ: chuyển dạng bài đúng theo S; quy tắc tự chấm điểm; đáp án nhiễu không bao giờ trùng đáp án đúng; chữ thiếu dữ liệu nét chuyển sang dạng Gõ chữ.

**Prompt mẫu cho Claude Code:**
> Đọc mục 11 trong PLAN.md và thực hiện Giai đoạn 8 theo thứ tự: 11.2 (module đọc Excel + script, `data/private` trong `.gitignore`) → chạy dry-run trên `data/private/hanzii/hsk.xlsx` và cho mình xem báo cáo từng sheet → 11.3 (gộp vào kho; cho mình xem báo cáo trước khi ghi thật) → UI nạp Excel ở 11.2 → 11.4 → 11.5 → 11.6 → 11.7. Không thay đổi hàng đợi ôn và logic FSRS hiện có, ngoài những gì mục 11 yêu cầu.