# Rota das Milhas

Site que compara passagens em dinheiro e em milhas saindo do Rio e de São Paulo.

- `index.html`: o site inteiro (uma página).
- `api/voos.js`: função serverless do Vercel que busca os voos. Conversa com os servidores públicos e grátis da Kiwi.com e do Skiplagged (sem chave de API). O navegador nunca fala direto com eles.
- `lib/mcp.js`: cliente mínimo do protocolo MCP usado por esses servidores.
- `data/milhas.json`: retrato diário de milhas do [Seats.aero](https://seats.aero) (Smiles, LATAM Pass, Azul e outros, próximos 60 dias). Feito uma vez por dia por uma tarefa agendada do Claude, seguindo `scripts/TAREFA-RETRATO.md`; `data/consultas.json` diz quais rotas entram e `scripts/montar-retrato.mjs` confere e monta o arquivo.

Fontes: dinheiro da Kiwi.com e do Skiplagged; milhas do retrato diário do Seats.aero e, ao vivo, de programas estrangeiros pelo Skiplagged (próximos ~60 dias). Para conferir Smiles, LATAM Pass e Azul o site mostra links para buscar direto neles.

Os saldos de milhas ficam salvos no navegador de cada pessoa (localStorage).

O site não vende passagem.
