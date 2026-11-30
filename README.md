# Rota das Milhas

Site que compara passagens em dinheiro e em milhas saindo do Rio e de São Paulo.

- `index.html`: o site inteiro (uma página).
- `api/voos.js`: função serverless do Vercel que busca os voos. Conversa com os servidores públicos e grátis da Kiwi.com e do Skiplagged (sem chave de API). O navegador nunca fala direto com eles.
- `lib/mcp.js`: cliente mínimo do protocolo MCP usado por esses servidores.

Fontes: dinheiro da Kiwi.com e do Skiplagged; milhas de programas estrangeiros do Skiplagged (próximos ~60 dias). Smiles, LATAM Pass e Azul não oferecem busca aberta: o site mostra links para buscar direto neles.

Os saldos de milhas ficam salvos no navegador de cada pessoa (localStorage).

O site não vende passagem.
