# CLAVIS: quy ước dự án

@AGENTS.md

- Tên app: CLAVIS (Contextual Learning And Vocabulary In Spaced repetition). Repo/package: `clavis`.
- Đọc PLAN.md trước khi làm. Chỉ làm giai đoạn được yêu cầu. Đã xong: Giai đoạn 1 (khung, dữ liệu, đăng nhập), Giai đoạn 2 (kho từ, nhập tay/CSV, ôn FSRS), Giai đoạn 3 (AI Router, `enrich`, thẻ cloze/chunk), Giai đoạn 4 (nạp từ ảnh/PDF, `extract`), Giai đoạn 5 (trang Ngữ cảnh: `compare`, `drill`, `grade`, `dialog`), Giai đoạn 6 (thống kê, PWA offline, backup/xuất nhập, thẻ listen, tối ưu FSRS, LanguagePack), Giai đoạn 7
  (kho từ HSK 3.0 dựng sẵn, PLAN §10), Giai đoạn 8 (nạp file từ vựng Excel + Luyện chữ, PLAN §11).
- UI và nội dung hiển thị bằng tiếng Việt; code, tên biến, comment, commit bằng tiếng Anh.
- Package manager: **pnpm**. Trước khi báo xong chạy: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`.

## Stack
- Next.js 16 (App Router, Turbopack) — **khác Next.js cũ**: đọc docs trong `node_modules/next/dist/docs/` trước khi dùng API lạ.
  - `proxy.ts` thay cho `middleware.ts`.
  - **Cache Components bật** (`cacheComponents`, `partialPrefetching`): đọc `cookies()`/`headers()`/`searchParams`
    hoặc dữ liệu theo user phải nằm trong `<Suspense>`; layout giữ tĩnh. Xem
    `node_modules/next/dist/docs/app/guides/authentication-with-cache-components.md`.
  - `LayoutProps<"/">`, `PageProps<"/x">` là type sinh tự động (`next typegen`).
- Tailwind v4 (cấu hình trong `app/globals.css`, không có tailwind.config) + shadcn/ui style `base-nova`
  (dựa trên **Base UI**, không phải Radix). Thêm component: `pnpm dlx shadcn@latest add <name>`.
- Supabase: Postgres + Auth + Storage, qua `@supabase/ssr`. zod v4 để validate.
- Test: vitest (`*.test.ts` đặt cạnh file nguồn).
- `ts-fsrs` **v6** (API mới, mặc định FSRS-7, cần Node ≥ 24): chỉ dùng qua `lib/srs/scheduler.ts` (class `Scheduler`,
  tạo bất đồng bộ bằng `Scheduler.create(retention)`). `cards.fsrs` lưu card dạng JSON (ngày là chuỗi ISO).
- `pinyin-pro` (pinyin, `toneSandhi: false`), `opencc-js/t2cn` (phồn → giản) — chỉ dùng qua `lib/lang/zh.ts`.

## Cấu trúc
- `app/(app)/*` — 6 trang chính (Hôm nay `/`, `/review`, `/import`, `/library`, `/context`, `/settings`) dùng chung `app/(app)/layout.tsx`.
- `app/login`, `app/auth/callback` — đăng nhập (công khai).
- `components/layout/*` — điều hướng (`nav-items.ts` là nguồn duy nhất cho danh sách trang), theme, logo, page header.
- `components/ui/*` — shadcn (đã chỉnh: nút/ô nhập cao 44px trên mobile).
- `lib/supabase/{client,server,proxy}.ts` — tạo Supabase client cho browser / server / proxy.
- `lib/auth/*` — `isOwnerEmail`, `requireOwner()` (DAL), server actions đăng nhập/đăng xuất.
- `lib/db/*` — truy vấn Supabase (nhận `SupabaseClient` làm tham số). `lib/settings.ts` — cài đặt học (bảng `settings`, key `study`, zod).
- `lib/srs/*` — `scheduler.ts` (bọc ts-fsrs), `queue.ts` (xây hàng đợi, bury siblings, chèn từ mới, requeue), `status.ts`, `day.ts`.
- `lib/import/parse-text.ts` — tách dòng/CSV/TSV/Anki thành `{term, reading?, meaning?}`.
- `lib/import/image.ts` (nén ảnh client: cạnh dài ≤ 1600px, JPEG 0.8), `lib/import/pdf.ts` (pdf.js, chỉ chạy ở browser,
  import động), `lib/import/pdf-plan.ts` (chế độ Tự động/Text/Ảnh, gom text ~6000 ký tự), `lib/import/extracted.ts`.
- pdf.js: worker/CMap/font/wasm được `scripts/copy-pdfjs-assets.mjs` (postinstall) chép vào `public/pdfjs` (git-ignored,
  bỏ qua trong `proxy.ts` và ESLint). Không import worker qua bundler.
- `app/(app)/import/*` — Nạp từ: tab Văn bản / Ảnh / PDF → `useExtractJobs` (tối đa 2 request song song, tiến độ và
  thử lại từng ảnh/trang) → màn hình duyệt chung → `importWords` → `uploadSourceFiles` (`lib/db/sources.ts`).
- `app/api/cron/*` — Vercel Cron (`vercel.json`); xác thực bằng `isAuthorizedCron` (`lib/cron/auth.ts`,
  header `Authorization: Bearer ${CRON_SECRET}`), không qua session nên được miễn trong `proxy.ts`.
  Truy vấn dùng `createServiceClient()` (`lib/supabase/admin.ts`, server-only).
- `app/(app)/context/*` — trang Ngữ cảnh: `compare-tool` (bài phân biệt + 5 câu trắc nghiệm, "Gợi ý từ kho"),
  `drill-tool` (5 câu Việt → Trung, chấm từng câu), `dialog-tool` (hội thoại + cụm hay). Mỗi kết quả tự lưu vào `notes`
  (payload được validate lại bằng zod khi mở); `drill` cập nhật payload sau mỗi câu chấm. `AddToLibraryButton` thêm cụm
  vào kho qua `importWords` (nhãn "Ngữ cảnh", tự xếp hàng bổ sung AI nếu bật).
- `supabase/migrations/*.sql` — schema. Mọi thay đổi DB là một migration mới (không sửa migration đã chạy).

## Bảo mật & đăng nhập
- Chỉ một người dùng: `APP_OWNER_EMAIL`. Ba lớp: server action không gửi magic link cho email khác;
  `proxy.ts` chặn/sign-out session không phải owner; **RLS** trên mọi bảng dùng `private.is_owner()`
  (so email trong JWT với bảng `private.app_owner`).
- Bảng mới: luôn `enable row level security` + policy `owner_all` dùng `(select private.is_owner())`, và `revoke all ... from anon`.
- Trang tương tác (Kho từ, Nạp từ, Ôn tập, Cài đặt) là Client Component gọi Supabase trực tiếp từ trình duyệt
  qua `useSupabase()` + `lib/db/*`; RLS là lớp bảo vệ dữ liệu. Không cần Server Action cho CRUD thường.
- Mọi Server Action / Route Handler đụng dữ liệu (và mọi thứ dùng API key AI) phải gọi `requireOwner()` (đừng chỉ tin proxy).
- Magic link dùng **implicit flow** (không có SMTP riêng nên không sửa được email template; PKCE chỉ chạy trên
  đúng trình duyệt đã yêu cầu link): `sendMagicLink` dùng client `@supabase/supabase-js` với `flowType: "implicit"`,
  `app/auth/callback` đọc token trong `#hash` rồi `setSession()`. Đừng đổi sang `@supabase/ssr` client cho bước gửi link.
- Dùng `supabase.auth.getClaims()` (không dùng `getSession()` ở server).
- `SUPABASE_SERVICE_ROLE_KEY` và API key AI chỉ dùng ở server (`import "server-only"`); không bao giờ gửi xuống client.

## Giới hạn gói Free của Supabase (PLAN §9)
- §9.1 keepalive: **đã làm** (`/api/cron/keepalive`, 3 ngày một lần).
- §9.2 backup: **đã làm**. `/api/cron/backup` (Chủ nhật 02:00 giờ VN, `CRON_SECRET`) và "Backup ngay" (server action)
  đều gọi `runBackup` (`lib/backup/run.ts`, service role): `exportAll` → gzip → bucket `backups`
  (`clavis-<ISO>.json.gz`), giữ 8 bản. Định dạng file chung với "Xuất JSON" (`lib/backup/format.ts`, `version` 1);
  "Nhập JSON"/"Khôi phục" gộp dữ liệu bằng `planRestore` (`lib/backup/restore.ts`): từ trùng (language, term) và thẻ
  trùng (word, type) được ánh xạ sang id hiện có, lịch sử ôn không nhân đôi. Bảng mới cần sao lưu → thêm vào
  `BACKUP_TABLES` và `planRestore`.
- §9.3 tiết kiệm Storage: **đã làm** (Giai đoạn 4). Cài đặt `keepSourceFiles` (`compressed` mặc định / `none`);
  PDF gốc không bao giờ được tải lên, chỉ lưu ảnh nén của các trang đã đọc bằng vision; ảnh lưu ở bucket `sources`
  dạng `<sourceId>/001.jpg`, `sources.file_path` = `<sourceId>/`. Dung lượng đọc qua RPC `storage_usage()`
  (security definer, chỉ trả dữ liệu cho owner), cảnh báo khi > 80% của 500 MB / 1024 MB.
- Không cần sửa schema mục 3 cho các phần trên.

## AI (từ Giai đoạn 3)
- Mọi lời gọi AI đi qua `runAI(sb, { task, system, user, images?, schema, maxTokens? })` trong `lib/ai/router.ts`
  (server-only); không gọi SDK provider trực tiếp ở nơi khác. Router: đọc bảng định tuyến (`settings` key `ai_routing`,
  mặc định `lib/ai/defaults.ts`) → adapter provider → parse JSON + validate zod, sai thì retry 1 lần kèm lỗi
  (`lib/ai/structured.ts`) → ghi `ai_usage` cho **mỗi** lần gọi.
- Provider: `lib/ai/providers/anthropic.ts` (SDK `@anthropic-ai/sdk`, structured outputs qua `zodOutputFormat`),
  `openai.ts` / `gemini.ts` (fetch REST, JSON mode, schema mô tả trong prompt). Chung kiểu `ProviderAdapter`.
- Schema output dùng cho structured outputs: không đặt ràng buộc số/chuỗi (min/max/length) trong schema gửi đi;
  kiểm tra/làm sạch ở bước xử lý sau (ví dụ `lib/enrich/apply.ts`).
- Prompt + schema mỗi task ở `lib/ai/prompts/<task>.ts`, nhận `{level}` từ cài đặt học.
- API key chỉ đọc qua `lib/ai/keys.ts` (server-only); client chỉ nhận boolean "provider nào có key".
- Lỗi hiển thị cho người dùng: `AIError` (thông điệp tiếng Việt, có `code`).
- Mọi output AI phải validate bằng zod; không render HTML từ output AI.
- `extract`: `POST /api/ai/extract { mode: focus|all, text | image, label? }` (một ảnh hoặc một lô text mỗi request;
  body < 4 MB vì giới hạn Vercel) → trả `entries` đã chuẩn hoá. Lỗi `no_key`/`auth`/401 dừng cả lượt đọc.
- Route AI mới: dùng `aiPostHandler(bodySchema, handler, failure)` (`lib/ai/route.ts`: 401/400/AIError sẵn);
  phía client gọi bằng `callAI<T>(path, body)` (`lib/ai/client.ts`). `compare` nhận `{ words }` hoặc `{ suggest: true }`.
  Từ đã biết cho prompt: `loadKnownWords` (`lib/ai/known-words.ts`).
- `enrich`: `POST /api/ai/enrich { wordIds ≤ 8 }` → `lib/enrich/run.ts`. Hàng đợi chạy nền phía client
  (`components/enrich/enrich-queue.tsx`, `useEnrichQueue()`), từng lô một; dữ liệu reload khi `version` tăng.
  Quy tắc ghi: pinyin AI thắng nếu hợp lệ; nghĩa/Hán Việt/loại từ/cấp/lưu ý chỉ điền chỗ trống; contexts `source='ai'`
  cũ bị thay, contexts của người dùng giữ nguyên.

## Dữ liệu & ngôn ngữ
- Chuẩn hoá chữ Hán bằng `lib/lang/zh.ts` trước khi lưu hoặc so trùng (từ Giai đoạn 2).
- Trường riêng của tiếng Trung (Hán Việt, phồn thể, lượng từ…) nằm trong `words.extra` (JSONB); mọi bản ghi có `language`.
- Viết test cho `lib/srs` và `lib/import`.
- Supabase trả tối đa 1000 dòng/lần: lấy toàn bộ bằng `fetchAllRows`; danh sách `in (...)` chia lô 200.

## Giai đoạn 6
- Trang Hôm nay: `loadDashboard` (`lib/db/stats.ts`) + hàm thuần `lib/stats/today.ts` (ngày học 04:00, chuỗi ngày,
  14 ngày, dự báo 7 ngày, từ của ngày). Biểu đồ: `components/charts/bar-chart.tsx` (một dãy, một màu `bg-primary`,
  tooltip khi hover/focus, bảng ẩn cho trình đọc màn hình).
- PWA: `app/manifest.ts`, icon ở `public/icons` (vẽ từ `icon.svg`), `public/sw.js` (cache-first `/_next/static`,
  network-first trang; không cache API/RSC), đăng ký trong `components/pwa/offline-sync.tsx` (chỉ production).
  Offline: `lib/offline/review-store.ts` lưu snapshot phiên ôn + outbox lượt ôn trong IndexedDB; outbox được phát lại
  bằng `saveReview` khi online. `sw.js`, `icons/` được miễn trong `proxy.ts`. Đổi `VERSION` trong `sw.js` khi đổi chiến lược cache.
- FSRS: tham số tối ưu lưu ở `settings` key `fsrs` (không thuộc form Cài đặt: `saveFsrsParams`), `loadStudySettings`
  gộp vào `fsrsWeights`; **mọi** `Scheduler.create(retention, fsrsWeights)` phải truyền tham số này.
  Tối ưu: `POST /api/fsrs/optimize` dùng `@open-spaced-repetition/binding` (fsrs-rs, FSRS-7; `serverExternalPackages`),
  dữ liệu từ `buildTrainingItems` (`lib/srs/optimize.ts`), cần ≥ 400 lượt ôn lặp lại.
- Thẻ `listen` (tắt mặc định) mở cùng lúc với cloze/chunk; bật một loại thẻ trong Cài đặt sẽ `backfillContextCards`
  (rải 7 ngày). `autoSpeak` đọc từ khi hiện thẻ Nhận diện.
- Ngôn ngữ: interface `LanguagePack` (`lib/lang/types.ts`), `zhPack` trong `lib/lang/zh.ts`, registry
  `getLanguagePack` (`lib/lang/index.ts`). Code hiện tại vẫn gọi trực tiếp hàm của `zh.ts`; khi thêm ngôn ngữ thứ hai,
  chuyển các chỗ chuẩn hoá/pinyin/tìm kiếm sang `getLanguagePack(word.language)`.

## Giai đoạn 7: kho từ HSK 3.0 (PLAN §10)
- Dữ liệu: `data/hsk/hsk30-2025.csv` (ofou/hsk, MIT; `SOURCE.md`). `lib/hsk/parse.ts` đọc CSV (bỏ số đồng hình `本1`,
  cấp chính = cấp đầu trong `一级（四级）`), `groupHskRows` gộp theo term (10.896 dòng; cấp/số nhỏ nhất; cách đọc khác
  ở `extra.readings`, `a/b` ở `extra.variants`, mọi mục ở `extra.hsk_entries`). `pnpm seed:hsk` (`scripts/seed-hsk.ts`,
  tsx, service role từ `.env.local`) dùng `planSeed` (`lib/hsk/seed.ts`): idempotent, không đụng status/nghĩa/ghi chú.
- Cột mới của `words`: `status` (`catalog|learning|known|ignored`, mặc định `learning`), `hsk_level` (`'1'..'6'|'7-9'`,
  null = ngoài HSK), `hsk_order` (1..11000; tăng dần theo cấp nên lộ trình chỉ cần `hsk_order <= HSK_LAST_ORDER[cấp]`).
- **Mọi** truy vấn cho ôn tập/thống kê/AI theo kho phải lọc `status in ACTIVE_STATUSES` (learning, known)
  (`lib/srs/status-change.ts`); với cards dùng `words!inner(...)` + `.in("words.status", ACTIVE_STATUSES)`.
- Đổi trạng thái chỉ qua `changeWordStatus` / `undoStatusChange` (`lib/db/word-status.ts`, kế hoạch thuần
  `planStatusChange`): learning → tạo `recognize` mới; known → `recognize` + `recall` như đã ôn Easy, hạn 14–28 ngày
  (khác ngày nhau), cờ `fsrs.seeded` (ts-fsrs tự bỏ ở lượt ôn thật đầu tiên; `unlockContextCards` bỏ qua thẻ seeded,
  `saveReview` mở cloze/chunk ở lượt ôn thật đầu tiên); catalog/ignored → `suspended = true`. UI dùng
  `useStatusChange` (toast + Hoàn tác).
- Từ mới theo lộ trình: cài đặt `newWordSource`, `hskLevel`; `loadReviewSession(..., { promoteWith: scheduler })`
  (chỉ trang Ôn tập) chuyển từ `catalog → learning` khi thiếu từ tự nạp (`pickRoadmapWords`, ưu tiên từ "Không biết"
  ở settings key `hsk`: `{ triage, priority }`). Không truyền `promoteWith` thì chỉ đếm (`roadmapPending`).
- AI tiết kiệm: từ HSK chỉ `enrich` khi vào học (đổi trạng thái ≤ 40 từ một lần ở Kho từ/trang cấp, hoặc khi hiện trong phiên ôn; lướt nhanh không gọi AI); task `gloss`
  (`/api/ai/gloss`, lô 50, chỉ điền nghĩa + Hán Việt còn trống) cho thẻ Cài đặt "Dịch nghĩa cho toàn bộ danh sách HSK".
- Nạp từ: `findExistingWords` trả `status`; từ `catalog/ignored` → `importWords({ promote })` (không tạo dòng mới).
- Trang `/hsk` (tiến độ từng cấp), `/hsk/[level]` (danh sách, đánh dấu cả cấp), `/hsk/[level]/triage` (lướt nhanh).
  Test DB dùng `lib/test/fake-supabase.ts` (giả lập query builder trong bộ nhớ).

## Giai đoạn 8: file từ vựng Excel + Luyện chữ (PLAN §11)
- Dữ liệu cá nhân ở `data/private/` (git-ignored, **không commit**).
- Đọc file: `lib/import/xlsx-vocab.ts` (dùng chung script + UI): `readXlsxSheets` (exceljs, import động) / `csvToSheet`
  → `parseVocabSheets(sheets, { columns, levels, groups })` → dòng chuẩn hoá + báo cáo từng sheet (dòng tiêu đề tự tìm,
  cột đoán theo tên không dấu, cấp từ tên sheet hoặc cột "Cấp…", lọc theo cột "Phân loại", từ trùng giữ cấp thấp nhất và
  gộp nghĩa, xoá chữ ký từ điển dính trong ô).
- Gộp vào kho: `planVocabMerge` (`lib/import/vocab-merge.ts`, thuần) + `applyVocabMerge` (`lib/db/vocab-import.ts`, thử lại
  khi rớt mạng). Chỉ điền ô trống; `extra.gloss_en`, `extra.pinyin_alt`, `extra.file_level`, `extra.file_stt`,
  `extra.meaning_source = 'file'`; từ mới: `catalog`, nhãn `file-hsk` + `ngoài HSK 2025`. Luôn dry-run trước.
  Script `pnpm import:vocab`; UI tab "File từ" (`app/(app)/import/vocab-file-source.tsx`, nhớ cách ghép cột ở settings
  key `vocab_import`).
- `normalizeTerm` giữ 著 trong các từ đọc zhù (OpenCC đổi nhầm sang 着): danh sách `ZHU_WORDS` ở `lib/lang/zh.ts`.
- Thẻ `write` (Luyện chữ, trang `/write`): hàng đợi riêng `loadWriteSession` (`lib/db/write.ts`), giới hạn riêng
  (`writeNewPerDay`, `writeMaxReviews`), từ mới: từ learning/known chưa có thẻ write trước, rồi lộ trình (`writeSource`
  hsk|file, `writeStartLevel`; `lib/write/roadmap.ts`). Trang Ôn tập **không** lấy thẻ write (`ENABLED_CARD_TYPES`), không
  tính lượt write vào giới hạn ôn, nhưng một từ đã luyện chữ hôm nay bị bury ở trang Ôn tập và ngược lại.
  Thống kê/tiến độ (`stats.ts`, `wordStatus`, `planStatusChange`) bỏ qua thẻ write.
- Dạng bài theo S (`lib/write/exercise.ts`): mới/S<3 Chọn chữ · 3–10 Ghép chữ · 10–30 Gõ chữ · ≥30 Viết tay (thiếu dữ
  liệu nét → Gõ chữ). Tự chấm `autoGrade` (đúng ngay & < 8 s = Easy …), người học đổi được trước khi sang thẻ.
  Chữ chọn nhầm ghi vào `words.extra.confusions` (`recordConfusions`); phiên "Chữ hay nhầm" không đụng FSRS.
  Chạy nhanh 60 giây: chỉ Chọn chữ, lần trả lời đầu ghi FSRS (đúng = Good, sai = Again).
- Hanzi Writer chỉ import động phía client (`components/write/*`); dữ liệu nét ở `/hanzi-data/<chữ>.json`
  (`scripts/copy-hanzi-data.mjs` khi postinstall, miễn trong `proxy.ts`, SW cache-first cache `clavis-hanzi`).
  Màu truyền dạng hex (`writerColors`) vì thư viện không đọc được CSS variable.
- Đáp án nhiễu: `data/chars/similar.json` (3.088 chữ HSK → ~10 chữ giống mặt chữ), tạo bằng `pnpm build:similar`
  từ `dictionary.txt` của Make Me a Hanzi (LGPL; xem `data/chars/SOURCE.md`). Không dùng AI.

## Ôn tập (PLAN §4.2)
- Ngày học bắt đầu lúc 04:00 giờ máy (`lib/srs/day.ts`). Mỗi từ tối đa 1 thẻ/ngày (bury siblings).
- Thẻ `recognize` tạo khi nạp từ; `recall` được tạo (đến hạn ngày mai) sau lượt ôn `recognize` đầu tiên.
- `review_logs.state` = trạng thái FSRS *trước* khi ôn (0 = New) → dùng để đếm số từ mới đã học hôm nay.
- Loại thẻ có UI: `ENABLED_CARD_TYPES` (`lib/db/review.ts`); cài đặt bật/tắt cloze/chunk (`enabledCardTypes`).
- `cloze`/`chunk` mở (đến hạn ngày học kế tiếp) bằng `unlockContextCards` (`lib/db/cards.ts`) khi thẻ `recall` đã ôn ≥ 1
  lần **và** có context phù hợp (`lib/srs/context-cards.ts`: câu ví dụ chứa nguyên văn từ / cụm có nghĩa tiếng Việt).
  Gọi sau lượt ôn `recall` đầu tiên, sau `enrich`, và khi người dùng thêm context. Hoàn tác xoá các thẻ vừa mở.
- Thẻ cloze/chunk chọn context theo `reps % số context` (xoay vòng); thiếu context thì bị bỏ khỏi hàng đợi.

## UI
- Mobile-first. Mobile: thanh dưới 5 mục + Cài đặt ở góc trên phải. Desktop (`md+`): sidebar 6 mục.
- Chữ Hán: class `font-han` (Noto Serif SC) hoặc `lang="zh"`. UI: Be Vietnam Pro (mặc định).
- Dark mode qua `next-themes` (class `.dark`). Dùng token màu (`bg-background`, `text-primary`…), không hard-code màu.
- Ô bấm ≥ 44px, chữ trong ô nhập ≥ 16px trên mobile. Tôn trọng `env(safe-area-inset-*)`.
