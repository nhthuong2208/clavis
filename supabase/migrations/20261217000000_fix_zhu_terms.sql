-- Terms saved with 着 where the word is written 著 (zhù): an OpenCC quirk fixed in lib/lang/zh.ts.
-- Renames only when the correct spelling isn't already in the library. Safe to run again.
update public.words w
set term = v.fixed
from (values
  ('显着', '显著'), ('着称', '著称'), ('专着', '专著'), ('土着', '土著'), ('编着', '编著'),
  ('原着', '原著'), ('论着', '论著'), ('卓着', '卓著'), ('巨着', '巨著'), ('遗着', '遗著'),
  ('译着', '译著'), ('拙着', '拙著'), ('昭着', '昭著'), ('着述', '著述'), ('着书', '著书'),
  ('着者', '著者'), ('着录', '著录'), ('撰着', '撰著'), ('杰着', '杰著'), ('着名', '著名'),
  ('着作', '著作'), ('名着', '名著')
) as v(wrong, fixed)
where w.language = 'zh'
  and w.term = v.wrong
  and not exists (select 1 from public.words x where x.language = 'zh' and x.term = v.fixed);
