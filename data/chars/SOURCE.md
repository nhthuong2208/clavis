# data/chars/similar.json (PLAN §11.6)

Mỗi chữ Hán trong danh sách HSK 3.0 (3.088 chữ) → tối đa 10 chữ **giống mặt chữ** nhất, cũng lấy trong các chữ HSK.
Dùng làm đáp án nhiễu cho chế độ Luyện chữ ("Chọn chữ", "Ghép chữ"). Không dùng AI.

- Tạo bằng: `pnpm build:similar <đường dẫn tới dictionary.txt>` (`scripts/build-similar.ts`,
  điểm giống: `lib/write/similar-score.ts`: cùng thành phần, cùng bộ thủ, cùng kiểu ghép, số nét gần nhau,
  cộng một số nhóm chữ dễ nhầm kinh điển như 已/己/巳, 未/末).
- Phân tách thành phần và bộ thủ: `dictionary.txt` của dự án Make Me a Hanzi
  (https://github.com/skishore/makemeahanzi, commit `bddc96d41bef78427ed0e034e9f7e31d71fd1b92`,
  SHA-256 `744bb05d5b0742e9ee35c37791f94d56a173349b3367569e7ca11e510364d203`), giấy phép **GNU LGPL v3 trở lên**
  (dữ liệu gốc từ Unihan và CJKlib). `similar.json` là dữ liệu dẫn xuất từ file này nên theo cùng giấy phép.
  File `dictionary.txt` không nằm trong repo; tải lại từ link trên khi cần tạo lại.
- Số nét: `hanzi-writer-data` 2.0.1 (dữ liệu nét của Make Me a Hanzi, Arphic Public License), cũng là dữ liệu
  Hanzi Writer dùng để vẽ/chấm viết tay. Được chép vào `public/hanzi-data` khi `pnpm install`
  (`scripts/copy-hanzi-data.mjs`, kèm file giấy phép), không commit.
