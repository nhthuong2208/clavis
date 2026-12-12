# CLAVIS: quy ước dự án

@AGENTS.md

- Tên app: CLAVIS (Contextual Learning And Vocabulary In Spaced repetition). Repo/package: `clavis`.
- Đọc PLAN.md trước khi làm. Chỉ làm giai đoạn được yêu cầu. Giai đoạn 1 (khung + dữ liệu + đăng nhập) đã xong.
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

## Cấu trúc
- `app/(app)/*` — 6 trang chính (Hôm nay `/`, `/review`, `/import`, `/library`, `/context`, `/settings`) dùng chung `app/(app)/layout.tsx`.
- `app/login`, `app/auth/callback` — đăng nhập (công khai).
- `components/layout/*` — điều hướng (`nav-items.ts` là nguồn duy nhất cho danh sách trang), theme, logo, page header.
- `components/ui/*` — shadcn (đã chỉnh: nút/ô nhập cao 44px trên mobile).
- `lib/supabase/{client,server,proxy}.ts` — tạo Supabase client cho browser / server / proxy.
- `lib/auth/*` — `isOwnerEmail`, `requireOwner()` (DAL), server actions đăng nhập/đăng xuất.
- `supabase/migrations/*.sql` — schema. Mọi thay đổi DB là một migration mới (không sửa migration đã chạy).

## Bảo mật & đăng nhập
- Chỉ một người dùng: `APP_OWNER_EMAIL`. Ba lớp: server action không gửi magic link cho email khác;
  `proxy.ts` chặn/sign-out session không phải owner; **RLS** trên mọi bảng dùng `private.is_owner()`
  (so email trong JWT với bảng `private.app_owner`).
- Bảng mới: luôn `enable row level security` + policy `owner_all` dùng `(select private.is_owner())`, và `revoke all ... from anon`.
- Mọi Server Action / Route Handler đụng dữ liệu phải gọi `requireOwner()` (đừng chỉ tin proxy).
- Magic link dùng **implicit flow** (không có SMTP riêng nên không sửa được email template; PKCE chỉ chạy trên
  đúng trình duyệt đã yêu cầu link): `sendMagicLink` dùng client `@supabase/supabase-js` với `flowType: "implicit"`,
  `app/auth/callback` đọc token trong `#hash` rồi `setSession()`. Đừng đổi sang `@supabase/ssr` client cho bước gửi link.
- Dùng `supabase.auth.getClaims()` (không dùng `getSession()` ở server).
- `SUPABASE_SERVICE_ROLE_KEY` và API key AI chỉ dùng ở server (`import "server-only"`); không bao giờ gửi xuống client.

## AI (từ Giai đoạn 3)
- Mọi lời gọi AI đi qua `lib/ai/router.ts`; không gọi SDK provider trực tiếp ở nơi khác.
- Mọi output AI phải validate bằng zod; không render HTML từ output AI.

## Dữ liệu & ngôn ngữ
- Chuẩn hoá chữ Hán bằng `lib/lang/zh.ts` trước khi lưu hoặc so trùng (từ Giai đoạn 2).
- Trường riêng của tiếng Trung (Hán Việt, phồn thể, lượng từ…) nằm trong `words.extra` (JSONB); mọi bản ghi có `language`.
- Viết test cho `lib/srs` và `lib/import`.

## UI
- Mobile-first. Mobile: thanh dưới 5 mục + Cài đặt ở góc trên phải. Desktop (`md+`): sidebar 6 mục.
- Chữ Hán: class `font-han` (Noto Serif SC) hoặc `lang="zh"`. UI: Be Vietnam Pro (mặc định).
- Dark mode qua `next-themes` (class `.dark`). Dùng token màu (`bg-background`, `text-primary`…), không hard-code màu.
- Ô bấm ≥ 44px, chữ trong ô nhập ≥ 16px trên mobile. Tôn trọng `env(safe-area-inset-*)`.
