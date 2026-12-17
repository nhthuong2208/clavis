/** PLAN §11.6: how alike two characters look (used to build data/chars/similar.json). */
export type CharInfo = {
  char: string;
  /** Direct components from the decomposition (待 → 彳 寺). */
  parts: Set<string>;
  /** Every component, recursively (待 → 彳 寺 土 寸). */
  deep: Set<string>;
  radical: string | null;
  strokes: number | null;
  /** First IDS operator: ⿰ left-right, ⿱ top-bottom… */
  layout: string | null;
};

/**
 * > 0 when the characters share a component or a radical; higher = more alike.
 * A shared direct component weighs most (待/持/特 share 寺); same radical and layout help;
 * every stroke of difference costs a little.
 */
/** Classic look-alike groups that decompositions alone rank too low (已/己/巳, 未/末…). */
export const CONFUSABLE_GROUPS = [
  "已己巳", "未末", "土士", "日曰", "人入八", "千干于", "天夫", "大太犬", "王玉主", "鸟乌", "刀力",
  "贝见", "午牛", "由甲申田", "免兔", "戊戌戍", "侯候", "拔拨", "辨辩辫", "析折", "洒酒", "要耍",
  "历厉", "壁璧", "幕墓暮慕", "延廷", "密蜜", "徒徙", "崇祟", "今令", "问间", "白自百", "儿几",
  "办为", "做作", "坐座", "那哪", "他她", "买卖", "找我", "休体", "苦若", "怎作", "住往",
].map((g) => [...g]);

function inSameGroup(a: string, b: string) {
  return CONFUSABLE_GROUPS.some((g) => g.includes(a) && g.includes(b));
}

export function similarityScore(a: CharInfo, b: CharInfo) {
  if (inSameGroup(a.char, b.char)) return 50;
  let shared = 0;
  for (const p of a.parts) if (b.parts.has(p)) shared++;
  let sharedDeep = 0;
  for (const p of a.deep) if (b.deep.has(p)) sharedDeep++;
  // One character is a component of the other (寸 in 寺, 木 in 林).
  const contains = a.deep.has(b.char) || b.deep.has(a.char) ? 1 : 0;
  const sameRadical = a.radical && a.radical === b.radical ? 1 : 0;
  if (!shared && !sharedDeep && !sameRadical && !contains) return 0;
  const strokeGap = a.strokes !== null && b.strokes !== null ? Math.abs(a.strokes - b.strokes) : 4;
  const sameLayout = a.layout && a.layout === b.layout ? 1 : 0;
  return 4 * shared + 1.5 * sharedDeep + 2 * sameRadical + 2 * contains + 1 * sameLayout - 0.4 * strokeGap + 1;
}
