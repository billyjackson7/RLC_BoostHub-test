/**
 * What handler.mjs needs, from a Supabase project: its database functions and its storage, over plain HTTP.
 * @param {{ url: string, key: string, get?: typeof fetch }} o key: the project's secret key; it never leaves the server
 */
export function supabaseStore({ url, key, get = fetch }) {
  // the old kind of key is a token and also goes in the second header; the new kind must not
  const headers = { apikey: key, "content-type": "application/json", ...(key.startsWith("ey") ? { authorization: `Bearer ${key}` } : {}) };
  async function ask(path, body, more) {
    const r = await get(url + path, { method: "POST", headers: { ...headers, ...more }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error(`${path.split("/").slice(1, 5).join("/")}: HTTP ${r.status}`);
    return r.json();
  }
  return {
    rpc: (name, args) => ask(`/rest/v1/rpc/${name}`, args),
    link: async (file) => `${url}/storage/v1${(await ask(`/storage/v1/object/sign/gifts/${file}`, { expiresIn: 600 })).signedURL}`,
    upload: async (file) => `${url}/storage/v1${(await ask(`/storage/v1/object/upload/sign/gifts/${file}`, {}, { "x-upsert": "true" })).url}`,
  };
}
