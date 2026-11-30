// Busca de voos do site: um único endpoint que conversa com os servidores públicos e grátis
// da Kiwi (dinheiro) e do Skiplagged (dinheiro e milhas de programas estrangeiros).
// O navegador nunca fala direto com eles, e nenhuma chave existe ou fica exposta.
import { chamarFerramenta, ErroFonte } from "../lib/mcp.js";

const KIWI = process.env.MCP_KIWI_URL ? [process.env.MCP_KIWI_URL] : ["https://mcp.kiwi.com", "https://mcp.kiwi.com/mcp"];
const SKIP = process.env.MCP_SKIP_URL ? [process.env.MCP_SKIP_URL] : ["https://mcp.skiplagged.com/mcp"];

const IATA = /^[A-Z]{3}$/;
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const lista = (v, max) => {
  const xs = String(v || "").toUpperCase().split(",").map(s => s.trim()).filter(Boolean);
  if (!xs.length || xs.length > max || !xs.every(x => IATA.test(x))) return null;
  return [...new Set(xs)];
};

// limite simples por IP, por instância (protege as fontes grátis de abuso)
const janela = new Map();
function limitado(ip) {
  const agora = Date.now(), k = ip || "?";
  const v = (janela.get(k) || []).filter(t => agora - t < 60000);
  v.push(agora); janela.set(k, v);
  if (janela.size > 5000) janela.clear();
  return v.length > 40;
}

// cache em memória da instância, além do cache da CDN do Vercel
const memo = new Map();
const VALIDADE = 20 * 60000;

async function tentar(urls, ferramenta, args) {
  let ultimo;
  for (const u of urls) {
    try { return await chamarFerramenta(u, ferramenta, args); }
    catch (e) { ultimo = e; if (!(e instanceof ErroFonte) || e.code === "tool_error") throw e; }
  }
  throw ultimo;
}

function montar(q) {
  const f = String(q.f || "");
  const data = String(q.data || "");
  if (!DATA.test(data)) return { erro: "data inválida" };
  const hoje = new Date().toISOString().slice(0, 10);
  if (data < hoje) return { erro: "data no passado" };
  const exec = q.classe === "exec";
  if (f === "kiwi") {
    const de = lista(q.de, 10), para = lista(q.para, 10);
    if (!de || !para) return { erro: "origem ou destino inválido" };
    return { urls: KIWI, ferramenta: "search-flight", args: {
      flyFrom: de.join(","), flyTo: para.join(","), departureDate: data.split("-").reverse().join("/"),
      currency: "BRL", locale: "pt", cabinClass: exec ? "C" : "M", adults: 1
    } };
  }
  if (f === "sk") {
    const de = lista(q.de, 3), para = lista(q.para, 3);
    if (!de || !para) return { erro: "origem ou destino inválido" };
    return { urls: SKIP, ferramenta: "sk_flights_search", args: {
      origin: de[0], additionalOrigins: de.slice(1), destination: para[0], additionalDestinations: para.slice(1),
      departureDate: data, currency: "BRL", fareClass: exec ? "business" : "economy",
      includeHiddenCity: false, limit: 25, sort: "price"
    } };
  }
  if (f === "award") {
    const de = lista(q.de, 10), para = lista(q.para, 10);
    if (!de || !para) return { erro: "origem ou destino inválido" };
    return { urls: SKIP, ferramenta: "sk_award_search", args: {
      origins: de, destinations: para, departureDate: data, cabins: [exec ? "business" : "economy"],
      currency: "BRL", seats: 1, limit: 50, sort: "miles"
    } };
  }
  return { erro: "fonte desconhecida" };
}

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (req.method !== "GET") { res.status(405).end(JSON.stringify({ error: { code: "method", message: "use GET" } })); return; }
  const m = montar(req.query || {});
  if (m.erro) { res.setHeader("Cache-Control", "no-store"); res.status(400).end(JSON.stringify({ error: { code: "bad_request", message: m.erro } })); return; }
  const chave = m.ferramenta + JSON.stringify(m.args);
  const c = memo.get(chave);
  if (c && Date.now() - c.em < VALIDADE) {
    res.setHeader("Cache-Control", "public, s-maxage=1200, stale-while-revalidate=3600");
    res.status(200).end(JSON.stringify({ payload: c.payload, cache: { storedAt: c.em } }));
    return;
  }
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  if (limitado(ip)) {
    res.setHeader("Cache-Control", "no-store");
    res.status(429).end(JSON.stringify({ error: { code: "rate_limited", message: "Muitas buscas seguidas. Espere um minuto.", retryable: true, retryAfterMs: 20000 } }));
    return;
  }
  try {
    const payload = await tentar(m.urls, m.ferramenta, m.args);
    const em = Date.now();
    memo.set(chave, { payload, em });
    if (memo.size > 300) memo.delete(memo.keys().next().value);
    res.setHeader("Cache-Control", "public, s-maxage=1200, stale-while-revalidate=3600");
    res.status(200).end(JSON.stringify({ payload, cache: { storedAt: em } }));
  } catch (e) {
    const code = (e && e.code) || "upstream_error";
    res.setHeader("Cache-Control", code === "tool_error" ? "public, s-maxage=120" : "no-store");
    res.status(code === "tool_error" ? 422 : 502).end(JSON.stringify({ error: { code, message: String((e && e.message) || "falhou").slice(0, 300), retryable: !!(e && e.retryable) } }));
  }
}
