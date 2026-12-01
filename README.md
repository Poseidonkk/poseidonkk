# Poseidonkk — Game Library

Catálogo pessoal de jogos. Site público no **GitHub Pages**, API e painel administrativo no **Cloudflare Workers + D1** (planos grátis). No painel você digita o nome do jogo, a Steam preenche os dados e você adiciona nota, comentário, status e destaque.

- `frontend/` — site (Vite, JavaScript puro). Temas escuro, claro e AMOLED.
- `worker/` — API, banco D1, login GitHub, integração Steam e painel em `worker/static/admin/`.
- `.github/workflows/` — publicação automática do site e backup semanal.

**Para publicar, siga o [TUTORIAL.md](TUTORIAL.md).**

## Comandos rápidos

```bash
cd frontend && npm install && npm run dev     # site local (modo demo se apiUrl vazio)
cd worker && npm install && npm test          # testes da API
cd worker && npx wrangler deploy              # publica API + painel
```
