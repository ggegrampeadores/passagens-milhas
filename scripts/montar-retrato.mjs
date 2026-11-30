// Monta data/milhas.json (retrato diário do Seats.aero) a partir de data/bruto/*.jsonl.
// Cada arquivo bruto é de uma consulta (nome = id da consulta em data/consultas.json).
// Cada linha é uma oferta, com chaves curtas:
//   {"o":"GIG","d":"CDG","dt":"2026-12-01 23:40","at":"2026-12-02 14:45","dur":665,"st":0,"v":"AF409",
//    "p":"smiles","m":136000,"tx":"$0.00 USD","c":"economy","s":9,"age":393,"w":["unknown_taxes"],"sg":[["GIG","CDG"]]}
// ou uma linha de cabeçalho: {"cias":{"AF":"Air France"},"total":2733}
// Toda consulta precisa ter seu arquivo, mesmo sem ofertas (só a linha de cabeçalho).
// Uso: node scripts/montar-retrato.mjs        (grava data/milhas.json)
//      node scripts/montar-retrato.mjs --teste (só confere, não grava)
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const teste = process.argv.includes("--teste");
const PROGS = new Set(["aeromexico","aeroplan","alaska","american","asiamiles","azul","british","copa","delta","emirates","ethiopian","etihad","eurobonus","eva","finnair","flyingblue","frontier","iberia","jal","jetblue","latam","lifemiles","livelo","lufthansa","porter","qantas","qatar","saudia","singapore","smiles","spirit","turkish","united","velocity","virginatlantic"]);
const IATA = /^[A-Z]{3}$/, DT = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/, VOOS = /^[A-Z0-9]{2}\d{1,4}(,\s?[A-Z0-9]{2}\d{1,4})*$/;

const { consultas } = JSON.parse(readFileSync(join(raiz, "data/consultas.json"), "utf8"));
const ids = new Set(consultas.map(c => c.id));
const dirBruto = join(raiz, "data/bruto");
if (!existsSync(dirBruto)) { console.error("Falta a pasta data/bruto"); process.exit(1); }

const hoje = new Date().toISOString().slice(0, 10);
const limite = new Date(Date.now() + 60 * 864e5).toISOString().slice(0, 10);
const cias = {}, melhores = new Map(), problemas = [], feitas = new Set();
let lidas = 0;

for (const arq of readdirSync(dirBruto).filter(f => f.endsWith(".jsonl")).sort()) {
  const id = arq.replace(/\.jsonl$/, "");
  if (!ids.has(id)) { problemas.push(`${arq}: não é uma consulta de data/consultas.json`); continue; }
  const cons = consultas.find(c => c.id === id);
  feitas.add(id);
  readFileSync(join(dirBruto, arq), "utf8").split("\n").forEach((linha, i) => {
    linha = linha.trim();
    if (!linha) return;
    let o;
    try { o = JSON.parse(linha); } catch { problemas.push(`${arq}:${i + 1} JSON inválido`); return; }
    if (o.cias) { Object.entries(o.cias).forEach(([k, v]) => { if (/^[A-Z0-9]{2}$/.test(k) && typeof v === "string") cias[k] = v.slice(0, 60); }); return; }
    if (o.total !== undefined) return;
    lidas++;
    const erro =
      !IATA.test(o.o) || !IATA.test(o.d) ? "aeroporto" :
      !cons.origins.includes(o.o) || !cons.destinations.includes(o.d) ? "rota fora da consulta" :
      !DT.test(o.dt) ? "data de saída" :
      o.at && !DT.test(o.at) ? "data de chegada" :
      !PROGS.has(o.p) ? "programa" :
      cons.programs && !cons.programs.includes(o.p) ? "programa fora da consulta" :
      o.c !== cons.cabin ? "cabine" :
      !Number.isInteger(o.m) || o.m < 1000 || o.m > 2000000 ? "milhas" :
      typeof o.v !== "string" || !VOOS.test(o.v) ? "voos" : null;
    if (erro) { problemas.push(`${arq}:${i + 1} ${erro}`); return; }
    const dia = o.dt.slice(0, 10);
    if (dia < hoje || dia > limite) return; // termos grátis do Seats.aero: só próximos 60 dias
    const limpa = {
      o: o.o, d: o.d, dt: o.dt, at: o.at || "", dur: Number.isFinite(+o.dur) ? Math.round(+o.dur) : 0,
      st: Number.isInteger(o.st) ? o.st : Math.max(0, o.v.split(",").length - 1), v: o.v.replace(/\s/g, ""),
      p: o.p, m: o.m, tx: typeof o.tx === "string" ? o.tx.slice(0, 30) : "", c: o.c,
      s: Number.isInteger(o.s) ? o.s : null, age: Number.isFinite(+o.age) ? Math.round(+o.age) : 0,
      w: Array.isArray(o.w) ? o.w.filter(x => typeof x === "string").slice(0, 5) : [],
    };
    if (Array.isArray(o.sg) && o.sg.every(x => Array.isArray(x) && IATA.test(x[0]) && IATA.test(x[1]))) limpa.sg = o.sg.map(x => [x[0], x[1]]);
    const chave = [limpa.o, limpa.d, limpa.dt, limpa.v, limpa.p, limpa.c].join("|");
    const ja = melhores.get(chave);
    if (!ja || limpa.m < ja.m) melhores.set(chave, limpa);
  });
}

const ofertas = [...melhores.values()].sort((a, b) => a.dt.localeCompare(b.dt) || a.m - b.m);
const faltando = consultas.filter(c => !feitas.has(c.id)).map(c => c.id);
console.log(`Linhas de oferta lidas: ${lidas}. Ofertas válidas no retrato: ${ofertas.length}.`);
if (faltando.length) console.log(`Consultas sem arquivo: ${faltando.join(", ")}`);
if (problemas.length) console.log(`Linhas descartadas (${problemas.length}):\n  ` + problemas.slice(0, 30).join("\n  "));

// Não troca um retrato bom por um quebrado.
if (ofertas.length < 60 || feitas.size < consultas.length * 0.8 || problemas.length > lidas * 0.1) {
  console.error("Retrato recusado: faltam consultas, poucas ofertas válidas ou muitas linhas com problema. data/milhas.json não foi alterado.");
  process.exit(1);
}
const rotas = consultas.filter(c => feitas.has(c.id)).map(c => ({ de: c.origins, para: c.destinations, cabine: c.cabin }));
const retrato = {
  geradoEm: new Date().toISOString(),
  fonte: "seats.aero",
  aviso: "Dados de disponibilidade em milhas do Seats.aero (https://seats.aero), uso pessoal, próximos 60 dias.",
  rotas, cias, ofertas,
};
if (teste) { console.log("Teste ok (nada gravado)."); process.exit(0); }
writeFileSync(join(raiz, "data/milhas.json"), JSON.stringify(retrato));
console.log("Gravado data/milhas.json");
