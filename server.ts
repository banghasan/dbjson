// server.ts - Deno + Hono CRUD service storing each item as <uuid>.json
import { Hono } from "https://esm.sh/hono@4.3.11";
import { parse as parseYaml } from "https://deno.land/std@0.201.0/yaml/mod.ts";

const decoder = new TextDecoder();
const encoder = new TextEncoder();

// Load config.yml from project root
const DEFAULTS = { port: 8000, data_dir: "data", auth_code: "raH4SiAbangHasan" };
let config = { ...DEFAULTS };
try {
  const raw = await Deno.readFile("./config.yml");
  const txt = decoder.decode(raw);
  const parsed = parseYaml(txt) as Record<string, unknown> | undefined;
  if (parsed) {
    if (typeof parsed.port === "number") config.port = parsed.port;
    if (typeof parsed.data_dir === "string" && parsed.data_dir) config.data_dir = parsed.data_dir;
    if (typeof parsed.auth_code === "string" && parsed.auth_code) config.auth_code = parsed.auth_code;
  }
} catch (err) {
  // if file not found or parse error, keep defaults but log
  console.log("config.yml not found or unreadable, using defaults.");
}

// Ensure data_dir exists
try {
  await Deno.mkdir(config.data_dir, { recursive: true });
} catch (err) {
  // ignore if exists
}

const app = new Hono();

// Basic logging middleware
app.use("/", async (c, next) => {
  const method = c.req.method;
  const path = new URL(c.req.url).pathname;
  try {
    const res = await next();
    console.log(`${method} ${path} -> ${res.status}`);
    return res;
  } catch (err) {
    console.error(`${method} ${path} -> 500`, err);
    return c.json({ error: "internal_server_error" }, 500);
  }
});

// CORS
// Simple CORS middleware (allows required methods & headers)
app.use("/", async (c, next) => {
  // If preflight
  if (c.req.method === "OPTIONS") {
    const headers = new Headers();
    headers.set("Access-Control-Allow-Origin", c.req.header("Origin") || "*");
    headers.set("Access-Control-Allow-Methods", "GET,POST,PATCH,PUT,DELETE,OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
    return new Response(null, { status: 204, headers });
  }
  const res = await next();
  try {
    // Prefer to mutate headers if available
    if (res && res.headers && typeof res.headers.set === "function") {
      res.headers.set("Access-Control-Allow-Origin", c.req.header("Origin") || "*");
      res.headers.set("Access-Control-Allow-Methods", "GET,POST,PATCH,PUT,DELETE,OPTIONS");
      res.headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
      return res;
    }
  } catch (e) {
    // fallthrough to rebuild response
  }
  // Fallback: build a new Response copying status and body
  try {
    let body = null;
    try {
      body = await (res && typeof res.text === "function" ? res.text() : Promise.resolve(null));
    } catch (_e) {
      // can't read body; leave as null
      body = null;
    }
    const headersOut = new Headers((res && res.headers) || undefined);
    headersOut.set("Access-Control-Allow-Origin", c.req.header("Origin") || "*");
    headersOut.set("Access-Control-Allow-Methods", "GET,POST,PATCH,PUT,DELETE,OPTIONS");
    headersOut.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
    const statusOut = (res && typeof res.status === "number") ? res.status : 200;
    return new Response(body, { status: statusOut, headers: headersOut });
  } catch (err) {
    // if even fallback fails, return generic 500
    console.error("CORS middleware failed to attach headers:", err);
    return new Response(JSON.stringify({ error: "internal_server_error" }), { status: 500, headers: { "Content-Type": "application/json" } });
  }
});

function jsonResponse(c: any, body: unknown, status = 200) {
  return c.text(JSON.stringify(body),  status, { "Content-Type": "application/json" });
}

function prettyOrStringify(url: string) {
  const u = new URL(url);
  const p = u.searchParams;
  const check = (k: string) => {
    if (!p.has(k)) return false;
    const v = p.get(k);
    return v === "1" || v === "true" || v === "True";
  };
  return check("pretty") || check("stringify");
}

async function readJsonFile(path: string) {
  try {
    const raw = await Deno.readFile(path);
    return JSON.parse(decoder.decode(raw));
  } catch (err) {
    throw err;
  }
}

async function writeJsonAtomic(path: string, data: unknown) {
  const tmp = path + ".tmp." + crypto.randomUUID();
  const content = encoder.encode(JSON.stringify(data));
  await Deno.writeFile(tmp, content);
  await Deno.rename(tmp, path);
}

function checkAuth(c: any) {
  const header = c.req.header("Authorization") || "";
  if (header !== config.auth_code) {
    return false;
  }
  return true;
}

// Routes

// Root greeting
app.get("/", (c) => {
  return c.text("Hallo World", 200, { "Content-Type": "text/plain; charset=utf-8" });
});

// List items
app.get("/items", async (c) => {
  try {
    const dir = config.data_dir;
    const items: Array<Record<string, unknown>> = [];
    for await (const entry of Deno.readDir(dir)) {
      if (entry.isFile && entry.name.endsWith(".json")) {
        const id = entry.name.replace(/\.json$/, "");
        try {
          const obj = await readJsonFile(`${dir}/${entry.name}`);
          items.push({ id, data: obj });
        } catch (err) {
          console.error("Failed reading file", entry.name, err);
        }
      }
    }
    const body = { items };
    if (prettyOrStringify(c.req.url)) {
      return c.text(JSON.stringify(body, null, 2), 200, { "Content-Type": "application/json" });
    }
    return c.json(body);
  } catch (err) {
    console.error(err);
    return c.json({ error: "internal_io_error" }, 500);
  }
});

// Create
app.post("/items", async (c) => {
  if (!checkAuth(c)) return c.json({ error: "unauthorized" }, 401);
  let payload: unknown;
  try {
    payload = await c.req.json();
    if (payload === null || typeof payload !== "object") throw new Error("invalid_json_payload");
  } catch (err) {
    return c.json({ error: "invalid_json" }, 400);
  }
  const id = crypto.randomUUID();
  const dir = config.data_dir;
  const path = `${dir}/${id}.json`;
  try {
    await writeJsonAtomic(path, payload);
    const proto = c.req.header("X-Forwarded-Proto") || new URL(c.req.url).protocol.replace(":", "");
    const host = c.req.header("Host") || "localhost";
    const scheme = proto || "http";
    const url = `${scheme}://${host}/items/${id}`;
    const body = { id, url, data: payload };
    return c.json(body, 201);
  } catch (err) {
    console.error(err);
    return c.json({ error: "io_error" }, 500);
  }
});

// Read item
app.get("/items/:id", async (c) => {
  const id = c.req.param("id");
  const path = `${config.data_dir}/${id}.json`;
  try {
    const raw = await Deno.readFile(path);
    const txt = decoder.decode(raw);
    const parsed = JSON.parse(txt);
    if (prettyOrStringify(c.req.url)) {
      return c.text(JSON.stringify(parsed, null, 2), 200, { "Content-Type": "application/json" });
    }
    return c.json(parsed);
  } catch (err) {
    if (err instanceof Deno.errors.NotFound) return c.json({ error: "not_found" }, 404);
    console.error(err);
    return c.json({ error: "io_error" }, 500);
  }
});

// PATCH - partial update
app.patch("/items/:id", async (c) => {
  if (!checkAuth(c)) return c.json({ error: "unauthorized" }, 401);
  const id = c.req.param("id");
  const path = `${config.data_dir}/${id}.json`;
  try {
    const existing = await readJsonFile(path);
    const patch = await c.req.json();
    if (patch === null || typeof patch !== "object") return c.json({ error: "invalid_json" }, 400);
    const merged = { ...existing, ...patch };
    await writeJsonAtomic(path, merged);
    return c.json({ id, data: merged });
  } catch (err) {
    if (err instanceof Deno.errors.NotFound) return c.json({ error: "not_found" }, 404);
    console.error(err);
    return c.json({ error: "io_error" }, 500);
  }
});

// PUT - replace
app.put("/items/:id", async (c) => {
  if (!checkAuth(c)) return c.json({ error: "unauthorized" }, 401);
  const id = c.req.param("id");
  const path = `${config.data_dir}/${id}.json`;
  try {
    const payload = await c.req.json();
    if (payload === null || typeof payload !== "object") return c.json({ error: "invalid_json" }, 400);
    // ensure exists? spec allows replace; if not found, still write new file
    await writeJsonAtomic(path, payload);
    return c.json({ id, data: payload });
  } catch (err) {
    console.error(err);
    return c.json({ error: "io_error" }, 500);
  }
});

// DELETE
app.delete("/items/:id", async (c) => {
  if (!checkAuth(c)) return c.json({ error: "unauthorized" }, 401);
  const id = c.req.param("id");
  const path = `${config.data_dir}/${id}.json`;
  try {
    await Deno.remove(path);
    return c.json({ deleted: id });
  } catch (err) {
    if (err instanceof Deno.errors.NotFound) return c.json({ error: "not_found" }, 404);
    console.error(err);
    return c.json({ error: "io_error" }, 500);
  }
});

// Method not allowed catch-all for /items and /items/:id
app.on("error", (err, c) => {
  console.error("Unhandled error", err);
});

// Fallback for other methods
app.all("/items", (c) => c.json({ error: "method_not_allowed" }, 405));
app.all("/items/:id", (c) => c.json({ error: "method_not_allowed" }, 405));

console.log(`Server running on http://localhost:${config.port}`);

// Start server using Deno.serve
Deno.serve({ port: config.port }, (req) => app.fetch(req));
