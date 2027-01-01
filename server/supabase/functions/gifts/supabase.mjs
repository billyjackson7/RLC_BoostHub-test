/**
 * What handler.mjs needs, from a Supabase project: its database functions and its storage, over plain HTTP.
 * @param {{ url: string, key: string, get?: typeof fetch, files?: string }} o key: the project's secret key; it never leaves the server;
 * files: an address with https where the sealed packages lie as well (docs/DECAL-CODES.md, "The packages somewhere else")
 */
export function supabaseStore({ url, key, get = fetch, files = "" }) {
  // the old kind of key is a token and also goes in the second header; the new kind must not
  const headers = { apikey: key, "content-type": "application/json", ...(key.startsWith("ey") ? { authorization: `Bearer ${key}` } : {}) };
  async function ask(path, body, more) {
    const r = await get(url + path, { method: "POST", headers: { ...headers, ...more }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error(`${path.split("/").slice(1, 5).join("/")}: HTTP ${r.status}`);
    return r.json();
  }
  const there = new Set();
  /** is the package at the other address? Asked once for each; when it is not, it comes from here as always */
  async function other(file) {
    if (!files || !file.endsWith(".bhg")) return null;
    const at = `${files.replace(/\/+$/, "")}/${file}`;
    if (!there.has(file)) {
      const r = await get(at, { method: "HEAD", redirect: "error", signal: AbortSignal.timeout(3000) }).catch(() => null);
      if (!r || !r.ok) return null;
      there.add(file);
    }
    return at;
  }
  return {
    elsewhere: !!files,
    rpc: (name, args) => ask(`/rest/v1/rpc/${name}`, args),
    link: async (file) => (await other(file)) || `${url}/storage/v1${(await ask(`/storage/v1/object/sign/gifts/${file}`, { expiresIn: 600 })).signedURL}`,
    upload: async (file) => `${url}/storage/v1${(await ask(`/storage/v1/object/upload/sign/gifts/${file}`, {}, { "x-upsert": "true" })).url}`,
  };
}
