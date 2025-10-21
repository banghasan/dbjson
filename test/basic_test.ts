import { assertEquals } from "https://deno.land/std@0.201.0/testing/asserts.ts";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

async function writeJsonAtomic(path: string, data: unknown) {
  const tmp = path + ".tmp." + crypto.randomUUID();
  const content = encoder.encode(JSON.stringify(data));
  await Deno.writeFile(tmp, content);
  await Deno.rename(tmp, path);
}

async function readJsonFile(path: string) {
  const raw = await Deno.readFile(path);
  return JSON.parse(decoder.decode(raw));
}

Deno.test("write and read JSON atomically", async () => {
  const dir = "test_data";
  await Deno.mkdir(dir, { recursive: true });
  const id = crypto.randomUUID();
  const path = `${dir}/${id}.json`;
  const payload = { hello: "world", n: 1 };
  await writeJsonAtomic(path, payload);
  const got = await readJsonFile(path);
  assertEquals(got, payload);
  // cleanup
  await Deno.remove(path);
  // remove dir (recursive) if exists
  try { await Deno.remove(dir, { recursive: true }); } catch (_e) {}
});
