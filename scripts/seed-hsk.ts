/**
 * PLAN §10.9 — `pnpm seed:hsk [--dry-run]`
 * Seeds the HSK 3.0 (2025) list from data/hsk/hsk30-2025.csv with the service-role key from .env.local.
 * Safe to run again: see planSeed (never overwrites status, meanings, notes or edited fields).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { HSK_LEVEL_SIZE, HSK_LEVELS, HSK_TOTAL } from "../lib/hsk/levels";
import { groupHskRows, parseHskCsv } from "../lib/hsk/parse";
import { planSeed, type SeedExistingWord } from "../lib/hsk/seed";
import { normalizeSupabaseUrl } from "../lib/supabase/env";

const dryRun = process.argv.includes("--dry-run");

function fail(message: string): never {
  console.error(`✗ ${message}`);
  process.exit(1);
}

function env() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceKey)
    fail(
      "Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local.",
    );
  return { url, serviceKey };
}

async function main() {
  const { url, serviceKey } = env();
  const rows = parseHskCsv(
    readFileSync(join(process.cwd(), "data/hsk/hsk30-2025.csv"), "utf8"),
  );
  if (rows.length !== HSK_TOTAL)
    fail(`Expected ${HSK_TOTAL} rows, found ${rows.length}.`);
  for (const level of HSK_LEVELS) {
    const n = rows.filter((r) => r.level === level).length;
    if (n !== HSK_LEVEL_SIZE[level])
      fail(`HSK${level}: expected ${HSK_LEVEL_SIZE[level]} rows, found ${n}.`);
  }
  const entries = groupHskRows(rows);
  console.log(`CSV OK: ${rows.length} rows → ${entries.length} words.`);

  const sb = createClient(normalizeSupabaseUrl(url), serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const existing: SeedExistingWord[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb
      .from("words")
      .select("id, term, reading, pos, level, extra, hsk_level, hsk_order")
      .eq("language", "zh")
      .order("id")
      .range(from, from + 999);
    if (error)
      fail(
        `Reading words failed: ${error.message} (did you run the 20261216000000_hsk_catalog migration?)`,
      );
    existing.push(...(data as SeedExistingWord[]));
    if (data.length < 1000) break;
  }

  const plan = planSeed(entries, existing);
  console.log(
    `Library: ${existing.length} words. Plan: insert ${plan.inserts.length}, update ${plan.updates.length}.`,
  );
  for (const u of plan.updates.slice(0, 10))
    console.log(`  update ${u.term}: ${Object.keys(u.patch).join(", ")}`);
  if (plan.updates.length > 10)
    console.log(`  … and ${plan.updates.length - 10} more`);
  if (dryRun) {
    console.log("Dry run: nothing written.");
    process.exit(0);
  }

  let inserted = 0;
  for (let i = 0; i < plan.inserts.length; i += 500) {
    const part = plan.inserts.slice(i, i + 500);
    const { error, count } = await sb
      .from("words")
      .upsert(part, {
        onConflict: "language,term",
        ignoreDuplicates: true,
        count: "exact",
      });
    if (error) fail(`Insert failed after ${inserted} words: ${error.message}`);
    inserted += count ?? part.length;
    process.stdout.write(`\rInserted ${inserted}/${plan.inserts.length}`);
  }
  if (plan.inserts.length) process.stdout.write("\n");

  let updated = 0;
  for (let i = 0; i < plan.updates.length; i += 10) {
    const results = await Promise.all(
      plan.updates
        .slice(i, i + 10)
        .map((u) => sb.from("words").update(u.patch).eq("id", u.id)),
    );
    const failed = results.find((r) => r.error);
    if (failed?.error) fail(`Update failed: ${failed.error.message}`);
    updated += results.length;
  }
  console.log(`✓ Done: inserted ${inserted}, updated ${updated}.`);
}

main().catch((e) => fail(e instanceof Error ? e.message : String(e)));
