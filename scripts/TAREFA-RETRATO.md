# Tarefa diária: retrato de milhas do Seats.aero

Quem roda: uma tarefa agendada do Claude, uma vez por dia, com o conector Seats.Aero ligado.
O site só lê `data/milhas.json`; nunca chama o Seats.aero direto (no plano grátis o Seats.aero
não deixa sites chamarem, só apps de IA, e só mostra os próximos 60 dias).

## Regras dos termos grátis do Seats.aero

- Uso pessoal, sem fins comerciais. O site cita e linka o Seats.aero (já está na página).
- Só voos dos próximos 60 dias (o script descarta o resto).
- Uma rodada por dia, 16 consultas. Não aumentar sem motivo.

## Passo a passo

1. Datas: `start_date` = hoje (UTC, AAAA-MM-DD) e `end_date` = hoje + 59 dias.
2. Para cada consulta em `data/consultas.json`, chame `get_flights` do Seats.Aero com:
   `origins`, `destinations`, `cabin`, `max_results` da consulta; `programs` da consulta
   (omita o campo quando for `null`); `max_stops: 1`; sem `sort` (o padrão é por milhas).
   Uma chamada por consulta, sem paginar.
3. Grave a resposta de cada consulta em `data/bruto/<id>.jsonl` (crie a pasta se faltar).
   Primeira linha: `{"cias": <operating_carriers da resposta, ou {}>}`.
   Depois, uma linha por voo em `flights`, copiando os valores exatos da resposta:

   | chave | campo do Seats.aero | exemplo |
   |---|---|---|
   | o | origin | "GIG" |
   | d | destination | "CDG" |
   | dt | departs_at | "2026-12-01 23:40" |
   | at | arrives_at | "2026-12-02 14:45" |
   | dur | duration_minutes | 665 |
   | st | stops | 0 |
   | v | flights (sem espaços) | "AF409" ou "AF409,AF1440" |
   | p | mileage_program | "smiles" |
   | m | miles_price | 136000 |
   | tx | taxes | "$0.00 USD" |
   | c | cabin | "economy" |
   | s | remaining_seats (null se não vier) | 9 |
   | age | minutes_old | 396 |
   | w | warnings (lista, [] se não vier) | ["unknown_taxes"] |
   | sg | só com parada: [[origem,destino] de cada item de amenities] | [["GIG","CDG"],["CDG","AMS"]] |

   Mesmo se a consulta vier vazia, grave o arquivo só com a linha `cias`.
   Não invente nem arredonde nada: se um campo não veio, use o valor indicado acima.
4. Rode `node scripts/montar-retrato.mjs`. Ele confere tudo e grava `data/milhas.json`.
   Se ele recusar (saída diferente de 0), não faça commit: corrija o que ele apontar
   (linha e motivo) refazendo só aquela consulta, e rode de novo. Se não der, pare e
   deixe o retrato anterior no ar.
5. Commit só de `data/milhas.json` direto na `main` com a mensagem
   `Retrato de milhas do Seats.aero (AAAA-MM-DD)` e push. A Vercel publica sozinha.
   `data/bruto/` fica fora do git.
