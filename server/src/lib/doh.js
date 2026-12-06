// DNS over HTTPS (Cloudflare JSON API).
export async function doh(name, type) {
  const url = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}&do=1`;
  const r = await fetch(url, { headers: { accept: "application/dns-json" } });
  if (!r.ok) throw new Error("DoH HTTP " + r.status);
  return r.json();
}
export const answers = (j, typeNum) => (j.Answer || []).filter((a) => a.type === typeNum).map((a) => a.data);
export const txtJoin = (d) => d.replace(/^"|"$/g, "").replace(/"\s+"/g, "");
