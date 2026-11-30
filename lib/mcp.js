// Cliente mínimo de MCP (Streamable HTTP) para os servidores públicos e grátis da Kiwi e do Skiplagged.
// Nada de chave: os dois servidores não pedem conta nem API key.
const UA = "passagens-milhas/1.0 (site pessoal, sem fins comerciais)";

function lerResposta(texto, tipo) {
  // A resposta pode vir como JSON puro ou como SSE (linhas "data: {...}").
  if (tipo && tipo.includes("text/event-stream")) {
    const msgs = [];
    for (const linha of texto.split(/\r?\n/)) {
      if (linha.startsWith("data:")) {
        const d = linha.slice(5).trim();
        if (d) { try { msgs.push(JSON.parse(d)); } catch (e) {} }
      }
    }
    return msgs.find(m => m && (m.result || m.error)) || msgs[msgs.length - 1] || null;
  }
  try { return JSON.parse(texto); } catch (e) { return null; }
}

async function post(url, corpo, sessao, timeoutMs) {
  const h = { "Content-Type": "application/json", "Accept": "application/json, text/event-stream", "User-Agent": UA };
  if (sessao) h["Mcp-Session-Id"] = sessao;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { method: "POST", headers: h, body: JSON.stringify(corpo), signal: ctl.signal });
    const texto = await r.text();
    return { status: r.status, sessao: r.headers.get("mcp-session-id"), msg: lerResposta(texto, r.headers.get("content-type") || ""), texto };
  } finally { clearTimeout(t); }
}

export class ErroFonte extends Error {
  constructor(code, message, retryable) { super(message); this.code = code; this.retryable = !!retryable; }
}

export async function chamarFerramenta(url, ferramenta, args, timeoutMs = 45000) {
  const inicio = Date.now();
  const resta = () => Math.max(3000, timeoutMs - (Date.now() - inicio));
  let ini;
  try {
    ini = await post(url, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "passagens-milhas", version: "1.0" } } }, null, resta());
  } catch (e) {
    throw new ErroFonte("server_unavailable", "não respondeu", true);
  }
  if (ini.status === 429) throw new ErroFonte("rate_limited", "muitas buscas agora", true);
  if (ini.status >= 500) throw new ErroFonte("server_unavailable", `HTTP ${ini.status}`, true);
  if (ini.status !== 200 || !ini.msg || ini.msg.error) throw new ErroFonte("upstream_error", `início falhou (HTTP ${ini.status})`, false);
  const sessao = ini.sessao;
  // Avisa que inicializou (resposta 202, sem corpo)
  try { await post(url, { jsonrpc: "2.0", method: "notifications/initialized" }, sessao, 8000); } catch (e) {}
  let r;
  try {
    r = await post(url, { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: ferramenta, arguments: args } }, sessao, resta());
  } catch (e) {
    throw new ErroFonte("server_unavailable", "demorou demais para responder", true);
  }
  if (r.status === 429) throw new ErroFonte("rate_limited", "muitas buscas agora", true);
  if (r.status >= 500) throw new ErroFonte("server_unavailable", `HTTP ${r.status}`, true);
  if (!r.msg) throw new ErroFonte("upstream_error", `resposta vazia (HTTP ${r.status})`, true);
  if (r.msg.error) throw new ErroFonte("tool_error", String(r.msg.error.message || "erro"), false);
  const res = r.msg.result || {};
  let payload = res.structuredContent;
  const texto = Array.isArray(res.content) ? res.content.filter(c => c && c.type === "text").map(c => c.text).join("\n") : "";
  if (payload === undefined || payload === null) {
    try { payload = JSON.parse(texto); } catch (e) { payload = texto; }
  }
  if (res.isError) throw new ErroFonte("tool_error", typeof payload === "string" ? payload.slice(0, 300) : (payload && payload.error) || "a busca foi recusada", false);
  return payload;
}
