import { z } from "zod";

/** For providers without schema-constrained output: describe the schema in the prompt. */
export function withSchemaHint(system: string, schema: z.ZodType) {
  const json = JSON.stringify(z.toJSONSchema(schema, { unrepresentable: "any" }));
  return `${system}\n\nTrả lời bằng MỘT đối tượng JSON hợp lệ theo JSON Schema sau, không kèm văn bản nào khác:\n${json}`;
}

export async function readError(res: Response) {
  const body = await res.text().catch(() => "");
  try {
    const parsed = JSON.parse(body);
    return String(parsed?.error?.message ?? parsed?.message ?? body).slice(0, 300);
  } catch {
    return body.slice(0, 300) || res.statusText;
  }
}
