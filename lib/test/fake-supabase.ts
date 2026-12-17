/**
 * Minimal in-memory stand-in for the Supabase query builder, for tests of lib/db code.
 * Supports the filters this app uses: eq / neq / in / lte / gte / not(col, "is", null) / or("a.op.v,…"),
 * order, limit, range, insert / upsert / update / delete. Embedded rows (`words` on a card) are joined
 * on select from `embeds` (e.g. { cards: { words: "word_id" } }); filters like `words.status` read them.
 * `col->>key` reads a JSON field as text, `col->key` as JSON; `alias:col->>key` in select() adds the field.
 */
type Row = Record<string, unknown>;
type Filter = (row: Row) => boolean;
type Embeds = Record<string, Record<string, string>>;

function read(row: Row, path: string): unknown {
  if (!path.includes("->>") && path.includes("->")) {
    const [col, key] = path.split("->");
    const v = (read(row, col) as Row | null)?.[key];
    return v === undefined ? null : v;
  }
  const [col, jsonKey] = path.split("->>");
  let value: unknown = row;
  for (const part of col.split(".")) value = (value as Row | null)?.[part];
  if (jsonKey !== undefined) {
    const v = (value as Row | null)?.[jsonKey];
    return v === undefined || v === null ? null : String(v);
  }
  return value;
}

const eq = (a: unknown, b: unknown) => (a === null || a === undefined ? b === null : String(a) === String(b));

let nextId = 1;

type Result = { data: unknown; error: null; count: number | null };

class Query {
  private filters: Filter[] = [];
  private sorts: { col: string; asc: boolean }[] = [];
  private lim: number | null = null;
  private from = 0;
  private op: "select" | "insert" | "upsert" | "update" | "delete" = "select";
  private payload: Row[] = [];
  private patch: Row = {};
  private upsertOpts: { onConflict?: string; ignoreDuplicates?: boolean } = {};
  private singleRow = false;
  private head = false;
  private aliases: [string, string][] = [];

  constructor(
    private db: Record<string, Row[]>,
    private table: string,
    private embeds: Embeds,
  ) {
    db[table] ??= [];
  }

  select(cols?: string, opts?: { head?: boolean }) {
    if (opts?.head) this.head = true;
    for (const part of (cols ?? "").split(",")) {
      const m = /^\s*(\w+):(\S+)\s*$/.exec(part);
      if (m) this.aliases.push([m[1], m[2]]);
    }
    return this;
  }
  eq(col: string, v: unknown) { this.filters.push((r) => eq(read(r, col), v)); return this; }
  neq(col: string, v: unknown) { this.filters.push((r) => !eq(read(r, col), v)); return this; }
  in(col: string, vs: unknown[]) { this.filters.push((r) => vs.some((v) => eq(read(r, col), v))); return this; }
  lte(col: string, v: unknown) { this.filters.push((r) => (read(r, col) as never) <= (v as never)); return this; }
  gt(col: string, v: unknown) { this.filters.push((r) => (read(r, col) as never) > (v as never)); return this; }
  gte(col: string, v: unknown) { this.filters.push((r) => (read(r, col) as never) >= (v as never)); return this; }
  not(col: string, op: string, v: unknown) {
    if (op !== "is" || v !== null) throw new Error(`fake: not(${op}) unsupported`);
    this.filters.push((r) => read(r, col) !== null && read(r, col) !== undefined);
    return this;
  }
  or(expr: string) {
    const parts = expr.split(",").map((p) => {
      const m = /^(.+)\.(eq|neq)\.(.*)$/.exec(p);
      if (!m) throw new Error(`fake: or(${p}) unsupported`);
      return (r: Row) => (m[2] === "eq" ? eq(read(r, m[1]), m[3]) : !eq(read(r, m[1]), m[3]));
    });
    this.filters.push((r) => parts.some((f) => f(r)));
    return this;
  }
  contains(col: string, vs: unknown[]) {
    this.filters.push((r) => vs.every((v) => ((read(r, col) as unknown[]) ?? []).includes(v)));
    return this;
  }
  order(col: string, opts?: { ascending?: boolean }) { this.sorts.push({ col, asc: opts?.ascending !== false }); return this; }
  limit(n: number) { this.lim = n; return this; }
  range(from: number, to: number) { this.from = from; this.lim = to - from + 1; return this; }
  maybeSingle() { this.singleRow = true; return this; }
  single() { this.singleRow = true; return this; }
  insert(rows: Row | Row[]) { this.op = "insert"; this.payload = [rows].flat(); return this; }
  upsert(rows: Row | Row[], opts: { onConflict?: string; ignoreDuplicates?: boolean } = {}) {
    this.op = "upsert"; this.payload = [rows].flat(); this.upsertOpts = opts; return this;
  }
  update(patch: Row) { this.op = "update"; this.patch = patch; return this; }
  delete() { this.op = "delete"; return this; }

  private run() {
    const rows = this.db[this.table];
    const match = (r: Row) => this.filters.every((f) => f(r));
    if (this.op === "insert" || this.op === "upsert") {
      const keys = (this.upsertOpts.onConflict ?? "id").split(",");
      const out: Row[] = [];
      for (const p of this.payload) {
        const existing = rows.find((r) => keys.every((k) => p[k] !== undefined && eq(r[k], p[k])));
        if (existing && this.op === "upsert") {
          if (!this.upsertOpts.ignoreDuplicates) {
            Object.assign(existing, p);
            out.push(existing);
          }
          continue;
        }
        const row = { id: `id${nextId++}`, ...p };
        rows.push(row);
        out.push(row);
      }
      return out;
    }
    if (this.op === "update") {
      const hit = rows.filter(match);
      for (const r of hit) Object.assign(r, this.patch);
      return hit;
    }
    if (this.op === "delete") {
      const keep = rows.filter((r) => !match(r));
      const gone = rows.filter(match);
      this.db[this.table] = keep;
      return gone;
    }
    const joins = Object.entries(this.embeds[this.table] ?? {});
    const joined = joins.length
      ? rows.map((r) => {
          const extra: Row = {};
          for (const [name, fk] of joins) extra[name] = this.db[name]?.find((x) => x.id === r[fk]) ?? null;
          return { ...r, ...extra };
        })
      : rows;
    let out = joined.filter(match);
    for (const s of [...this.sorts].reverse()) {
      out = [...out].sort((a, b) => {
        const x = read(a, s.col) as never;
        const y = read(b, s.col) as never;
        return (x < y ? -1 : x > y ? 1 : 0) * (s.asc ? 1 : -1);
      });
    }
    out = out.slice(this.from, this.lim === null ? undefined : this.from + this.lim);
    if (this.aliases.length)
      out = out.map((r) => ({ ...r, ...Object.fromEntries(this.aliases.map(([a, path]) => [a, read(r, path)])) }));
    return out;
  }

  then<A = Result, B = never>(
    ok?: ((v: Result) => A | PromiseLike<A>) | null,
    bad?: ((e: unknown) => B | PromiseLike<B>) | null,
  ): Promise<A | B> {
    try {
      const data = this.run();
      const value: Result = { data: this.head ? null : this.singleRow ? (data[0] ?? null) : data, error: null, count: data.length };
      return Promise.resolve(value).then(ok, bad);
    } catch (e) {
      return Promise.reject(e).then(ok, bad);
    }
  }
}

export function fakeSupabase(db: Record<string, Row[]>, embeds: Embeds = {}) {
  return { from: (table: string) => new Query(db, table, embeds) } as unknown as import("@supabase/supabase-js").SupabaseClient;
}
