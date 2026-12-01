# Poseidonkk — Tutorial completo de publicação e uso

Este guia leva você do zero até o site no ar. Não precisa saber programar: é só seguir os passos na ordem e copiar/colar os comandos.

**Como o projeto funciona (em 30 segundos)**

| Peça | Onde fica | Para quê |
|---|---|---|
| Site público (`frontend/`) | GitHub Pages (grátis) | O catálogo que todo mundo vê |
| API + painel admin (`worker/`) | Cloudflare Workers + D1 (grátis) | Guarda os jogos, busca na Steam, tem a página de administração |

Você entra no painel em `https://poseidonkk-api.SEU-USUARIO.workers.dev/admin/`, digita o nome de um jogo, a Steam preenche tudo, você coloca nota/comentário e salva. O site público lê esses dados.

> Tempo estimado: 40 a 60 minutos na primeira vez.

---

## Parte 0 — O que você precisa ter

1. Conta no **GitHub** — <https://github.com/signup>
2. Conta na **Cloudflare** (plano grátis) — <https://dash.cloudflare.com/sign-up>
3. **Node.js 20 ou mais novo** — baixe a versão "LTS" em <https://nodejs.org>
4. **Git** — <https://git-scm.com/downloads>
5. (Opcional) Conta **Steam** com o perfil público, para trazer as horas jogadas automaticamente.

Abra o **Terminal** (Windows: "PowerShell"; Mac: "Terminal") e confira:

```bash
node -v
git --version
```

Os dois devem mostrar um número de versão.

---

## Parte 1 — Colocar o projeto no GitHub

1. No GitHub, clique em **New repository**. Nome: `poseidonkk` (pode ser outro). Deixe **Public**. **Não** marque "Add a README". Clique em **Create repository**.
2. Descompacte o zip do projeto, abra o Terminal dentro da pasta `poseidonkk` e rode (troque `SEU-USUARIO`):

```bash
git init -b main
git add .
git commit -m "Primeira versão do Poseidonkk"
git remote add origin https://github.com/SEU-USUARIO/poseidonkk.git
git push -u origin main
```

O GitHub pode pedir login pelo navegador; autorize.

---

## Parte 2 — Criar o backend na Cloudflare

Todos os comandos abaixo são rodados dentro da pasta `worker`:

```bash
cd worker
npm install
```

### 2.1 Entrar na Cloudflare

```bash
npx wrangler login
```

Abre o navegador; clique em **Allow**.

### 2.2 Criar o banco de dados

```bash
npx wrangler d1 create poseidonkk
```

O comando imprime um bloco com `database_id = "xxxxxxxx-xxxx-..."`. **Copie esse código** e cole em `worker/wrangler.toml`, no lugar de `COLE-AQUI-O-ID-DO-BANCO`.

Depois crie as tabelas:

```bash
npm run db:init
```

### 2.3 Primeira publicação (para descobrir o endereço)

```bash
npx wrangler deploy
```

No final aparece o endereço do seu Worker, parecido com:

```
https://poseidonkk-api.SEU-USUARIO.workers.dev
```

**Anote esse endereço.** Vamos chamá-lo de `URL-DO-WORKER`.

> Se o comando pedir para registrar um subdomínio `workers.dev`, escolha um nome e confirme.

### 2.4 Criar o login com GitHub (só você entra no painel)

1. No GitHub: **Settings → Developer settings → OAuth Apps → New OAuth App**.
2. Preencha:
   - **Application name:** Poseidonkk Admin
   - **Homepage URL:** `URL-DO-WORKER`
   - **Authorization callback URL:** `URL-DO-WORKER/api/auth/callback` (exemplo: `https://poseidonkk-api.fulano.workers.dev/api/auth/callback`)
3. Clique em **Register application**.
4. Copie o **Client ID**.
5. Clique em **Generate a new client secret** e copie o segredo (ele só aparece uma vez).

### 2.5 Preencher as configurações

Abra `worker/wrangler.toml` e edite a seção `[vars]`:

```toml
ADMIN_GITHUB_LOGIN = "seu-usuario-github"            # seu usuário, exatamente como no GitHub
ALLOWED_ORIGINS = "https://seu-usuario.github.io"    # endereço do site público (sem barra no final)
GITHUB_CLIENT_ID = "cole-o-client-id"
```

> Se o repositório se chama `poseidonkk`, o site fica em `https://seu-usuario.github.io/poseidonkk/`. Mesmo assim, em `ALLOWED_ORIGINS` coloque **só** `https://seu-usuario.github.io` (sem `/poseidonkk`).

Agora os **segredos** (não ficam em arquivo nenhum):

```bash
npx wrangler secret put GITHUB_CLIENT_SECRET
```
Cole o segredo do passo 2.4 e dê Enter.

```bash
npx wrangler secret put SESSION_SECRET
```
Cole uma sequência aleatória longa. Para gerar uma:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### 2.6 Publicar de novo

```bash
npx wrangler deploy
```

### 2.7 Testar o painel

Abra `URL-DO-WORKER/admin/`, clique em **Entrar com GitHub**, autorize. Você deve ver o painel com o seu usuário no topo. Se outra conta tentar entrar, é bloqueada.

---

## Parte 3 — Publicar o site no GitHub Pages

### 3.1 Apontar o site para o seu Worker

Edite `frontend/public/config.js`:

```js
window.POSEIDONKK_CONFIG = {
  apiUrl: "https://poseidonkk-api.SEU-USUARIO.workers.dev",
};
```

(sem barra no final). Salve e envie:

```bash
cd ..
git add .
git commit -m "Configura endereço da API"
git push
```

### 3.2 Ativar o GitHub Pages

1. No repositório: **Settings → Pages**.
2. Em **Build and deployment → Source**, escolha **GitHub Actions**.
3. Vá na aba **Actions**. O fluxo **"Publicar site (GitHub Pages)"** roda sozinho a cada `git push` que mexa em `frontend/`. Se não rodou, abra-o e clique em **Run workflow**.
4. Quando ficar verde (1–2 minutos), o endereço aparece em **Settings → Pages**: `https://SEU-USUARIO.github.io/poseidonkk/`.

Pronto: o site está no ar. Sem jogos ainda, ele fica vazio — é a próxima parte.

---

## Parte 4 — Usar o painel (dia a dia)

Entre em `URL-DO-WORKER/admin/`.

### Adicionar um jogo
1. Clique em **Novo jogo**.
2. Em **Buscar jogo na Steam**, digite só o nome. Aparece uma lista; clique no jogo certo.
3. Nome, desenvolvedora, publicadora, descrição, gêneros, data de lançamento, capa, imagem horizontal e (se configurado) horas jogadas são preenchidos.
4. Preencha o que é **seu**: **nota** (0 a 10), **comentário**, **status** (Finalizado, Em andamento, Abandonado, Na fila), marque **Favorito** e/ou **100% concluído**.
5. Clique em **Salvar**. Em até ~30 segundos o site público mostra o jogo.

### Datas de início e conclusão
São **manuais e opcionais**. Se deixar em branco, essa parte simplesmente **não aparece** no modal do jogo. O mesmo vale para as horas.

### Destaque principal
Na parte de baixo do formulário há **Destaque principal da biblioteca**. Só um jogo por vez: ao marcar um, o anterior é desmarcado. Esse jogo abre o carrossel do site com efeito reforçado e fica mais tempo na tela. Os outros slides são os jogos mais bem avaliados (até 5 no total).

### Jogo que não está na Steam
Pule a busca e preencha os campos à mão; cole links `https://` de imagens.

### Editar ou excluir
Clique no jogo na lista à esquerda. **Excluir jogo** pede confirmação.

---

## Parte 5 (opcional) — Horas jogadas automáticas da Steam

Funciona para jogos que estão na **sua** conta Steam.

1. **Chave da API:** abra <https://steamcommunity.com/dev/apikey>, faça login, em "Domain Name" escreva `localhost` e copie a **Key**.
2. **Seu SteamID de 64 bits** (17 dígitos): abra <https://steamid.io>, cole o link do seu perfil e copie o `steamID64`.
3. **Perfil público:** na Steam, **Perfil → Editar perfil → Configurações de privacidade** → **Detalhes do jogo = Público** (e desmarque "sempre manter total de horas privado", se existir).
4. Em `worker/wrangler.toml`, preencha `STEAM_ID = "seu-steamid64"`.
5. Na pasta `worker`:

```bash
npx wrangler secret put STEAM_API_KEY
npx wrangler deploy
```

**Como usa:** em cada jogo, a opção **"Atualizar as horas automaticamente pela Steam"** fica marcada sozinha quando a Steam encontra horas desse jogo na sua conta. O Worker atualiza todo dia às 03:00 (Brasília). Quer na hora? No painel, **Sincronizar horas com a Steam**. Se digitar as horas manualmente e desmarcar a opção, aquele jogo não é mais alterado.

---

## Parte 6 — Backup automático

O fluxo **"Backup da biblioteca"** (aba Actions) roda toda segunda-feira e salva a lista em `frontend/public/games.json`. Se a Cloudflare ficar fora do ar, o site mostra essa cópia. Para rodar na hora: **Actions → Backup da biblioteca → Run workflow**.

---

## Parte 7 — Rodar no seu computador (opcional)

```bash
# site
cd frontend
npm install
npm run dev        # abre em http://localhost:5173 (com apiUrl vazio = modo demonstração)

# testes do backend
cd ../worker
npm test
```

---

## Limites do plano grátis (folgados para uso pessoal)

- **Workers:** 100.000 requisições por dia.
- **D1:** 5 GB de armazenamento; milhões de leituras por dia.
- **GitHub Pages:** 1 GB de site, 100 GB de tráfego por mês.

Uma biblioteca pessoal fica muito abaixo disso.

---

## Problemas comuns

| Sintoma | Causa / solução |
|---|---|
| Site mostra jogos fictícios | `apiUrl` está vazio em `frontend/public/config.js`. Preencha, faça `git push`. |
| Site vazio ou mensagem de erro | Confira `ALLOWED_ORIGINS` no `wrangler.toml` (`https://seu-usuario.github.io`, sem barra final nem `/poseidonkk`) e rode `npx wrangler deploy`. |
| Página em branco / arquivos não carregam no Pages | Confirme **Settings → Pages → Source = GitHub Actions** e que o fluxo ficou verde. |
| "Entrar com GitHub" dá erro | A **callback URL** do OAuth App precisa ser exatamente `URL-DO-WORKER/api/auth/callback`; confira também `GITHUB_CLIENT_ID` e o segredo `GITHUB_CLIENT_SECRET`. |
| Entra mas diz "acesso negado" | `ADMIN_GITHUB_LOGIN` não bate com seu usuário do GitHub. |
| Busca da Steam não acha o jogo | Tente o nome em inglês ou cole o **Steam App ID** (número no link da loja: `store.steampowered.com/app/`**`1245620`**`/`). |
| Horas não aparecem | Perfil/detalhes de jogos não está público, `STEAM_ID` ou `STEAM_API_KEY` ausentes, ou o jogo não está na sua conta. |
| Mudei algo e não apareceu | O site guarda cache por ~30 s; recarregue com Ctrl+F5. |
| `database_id` inválido ao publicar | Cole de novo o ID do passo 2.2 no `wrangler.toml`. |
| Quero outro nome de usuário/domínio | Troque em `ALLOWED_ORIGINS`/`ADMIN_GITHUB_LOGIN` e rode `npx wrangler deploy`. |

### Domínio próprio (opcional)
No GitHub: **Settings → Pages → Custom domain**. Depois inclua o novo endereço em `ALLOWED_ORIGINS` (separe por vírgula) e rode `npx wrangler deploy`.

### Atualizar o projeto depois
Qualquer mudança em `frontend/` + `git push` republica o site. Mudanças em `worker/`: `cd worker && npx wrangler deploy`.

---

## Segurança — resumo

- Só o usuário definido em `ADMIN_GITHUB_LOGIN` consegue editar; qualquer outra conta é recusada.
- Segredos ficam apenas na Cloudflare (`wrangler secret`), nunca no repositório.
- O cookie de sessão é HttpOnly, Secure e expira em 7 dias.
- O site público só **lê** dados; escrita exige login.
