// Painel administrativo do Poseidonkk.
// Fluxo: digitar o nome do jogo → escolher na lista da Steam → conferir os dados → dar nota → salvar.

const $ = (sel) => document.querySelector(sel);

function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'string') el.style.cssText = v; // setAttribute('style') é bloqueado pela CSP (style-src 'self')
    else if (k === 'value' || k === 'checked') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const state = { dirty: false, user: null, games: [], selectedId: null, filter: '', statusFilter: '', quick: '', order: 'alpha', view: [], drawer: false, tab: 'games', settings: null };
const STATUS = { completed: 'Finalizado', playing: 'Em andamento', occasional: 'Ocasional', abandoned: 'Abandonado', backlog: 'Na fila', wishlist: 'Lista de desejos' };
const LOGIN_ERRORS = {
  'nao-autorizado': 'Esta conta do GitHub não tem permissão para acessar o painel.',
  estado: 'A verificação de segurança do login falhou. Tente entrar de novo.',
  token: 'O GitHub não confirmou o login. Confira o Client ID e o Client Secret.',
  usuario: 'Não consegui ler seu usuário no GitHub. Tente de novo.',
};

// ---------- infraestrutura ----------
async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (res.status === 401) {
    state.user = null;
    renderLogin();
    throw new Error('Sessão expirada. Entre novamente.');
  }
  if (!res.ok) throw new Error(data?.error || `Erro ${res.status}`);
  return data;
}

let toastTimer = 0;
function toast(message, isError = false) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.toggle('is-error', isError);
  el.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-on'), isError ? 6000 : 3500);
}

function confirmDialog(title, text, yesLabel) {
  const dlg = $('#confirm');
  $('#confirmTitle').textContent = title;
  $('#confirmText').textContent = text;
  $('#confirmYes').textContent = yesLabel;
  return new Promise((resolve) => {
    const done = (v) => { dlg.close(); resolve(v); };
    $('#confirmYes').onclick = () => done(true);
    $('#confirmNo').onclick = () => done(false);
    dlg.oncancel = () => resolve(false);
    dlg.showModal();
  });
}

// ---------- login ----------
function renderLogin() {
  teardownGames();
  $('#user').hidden = true;
  const code = new URLSearchParams(location.search).get('erro');
  $('#app').replaceChildren(
    h('section', { class: 'login' },
      h('img', { src: 'logo.png', alt: 'Poseidonkk' }),
      h('h1', null, 'Painel administrativo'),
      h('p', null, 'Apenas o dono da biblioteca pode entrar.'),
      code && h('p', { class: 'error', role: 'alert' }, LOGIN_ERRORS[code] || 'Não foi possível entrar.'),
      h('a', { class: 'btn', href: '/api/auth/login' }, 'Entrar com GitHub'),
    ),
  );
}

// ---------- lista ----------
async function loadGames() {
  state.games = await api('/api/games?fresh=1');
}
// Depois de salvar, atualizar ou excluir um jogo só esse jogo muda na lista: sem baixar a biblioteca inteira de novo.
function upsertGame(g) {
  const { steam_refreshed, ...game } = g; // eslint-disable-line no-unused-vars
  const i = state.games.findIndex((x) => x.id === game.id);
  if (i >= 0) state.games[i] = game; else state.games.unshift(game);
  return game;
}

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const fmtNote = (n) => String(n).replace('.', ',');
const noCover = (g) => !g.cover_image && !g.header_image;
const noRating = (g) => g.status !== 'wishlist' && g.rating == null;

function renderList() {
  const box = $('#list');
  if (!box) return;
  const q = norm(state.filter);
  const bySearch = state.games.filter((g) => !q || norm(g.name).includes(q));
  const items = bySearch
    .filter((g) => !state.statusFilter || g.status === state.statusFilter)
    .filter((g) => !state.quick || (state.quick === 'norating' ? noRating(g) : noCover(g)))
    .sort(state.order === 'added' ? (a, b) => b.id - a.id
      : state.order === 'rating' ? (a, b) => (b.rating ?? -1) - (a.rating ?? -1) || a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' })
      : (a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base', numeric: true }) || a.id - b.id);
  state.view = items.map((g) => g.id);
  const filtered = items.length !== state.games.length;
  $('#count').textContent = filtered ? `${items.length} de ${state.games.length} jogos` : `${state.games.length} ${state.games.length === 1 ? 'jogo' : 'jogos'}`;
  // Chips de status (com contagem do que a busca encontrou) e atalhos para achar fichas incompletas.
  const count = (fn) => bySearch.filter(fn).length;
  const chip = (label, n, on, onclick, extra = '') => h('button', { type: 'button', class: `fchip${extra}`, 'aria-pressed': String(on), onclick }, label, h('b', null, n));
  $('#chips').replaceChildren(
    chip('Todos', bySearch.length, !state.statusFilter && !state.quick, () => { state.statusFilter = ''; state.quick = ''; renderList(); }),
    ...Object.entries(STATUS).map(([v, label]) => chip(label, count((g) => g.status === v), state.statusFilter === v, () => { state.statusFilter = state.statusFilter === v ? '' : v; renderList(); }, ` fchip--${v}`)),
    h('span', { class: 'fchips__sep', 'aria-hidden': 'true' }),
    chip('Sem nota', count(noRating), state.quick === 'norating', () => { state.quick = state.quick === 'norating' ? '' : 'norating'; renderList(); }, ' fchip--warn'),
    chip('Sem capa', count(noCover), state.quick === 'nocover', () => { state.quick = state.quick === 'nocover' ? '' : 'nocover'; renderList(); }, ' fchip--warn'),
  );
  if (!items.length) {
    box.replaceChildren(h('p', { class: 'empty' }, state.games.length ? 'Nada encontrado.' : 'Nenhum jogo ainda. Use "Novo jogo".'));
    return;
  }
  box.replaceChildren(
    ...items.map((g) => {
      const wish = g.status === 'wishlist';
      return h('button', { type: 'button', class: 'gcard', 'data-st': g.status, 'data-id': g.id, 'aria-current': String(g.id === state.selectedId), 'aria-label': `${g.name}. ${STATUS[g.status]}${g.rating != null ? `. Nota ${fmtNote(g.rating)}` : ''}`, onclick: () => select(g.id) },
        h('span', { class: 'gcard__art' }, (g.cover_image || g.header_image) && h('img', { src: g.cover_image || g.header_image, alt: '', loading: 'lazy', decoding: 'async', draggable: 'false', referrerpolicy: 'no-referrer' })),
        h('span', { class: 'gcard__top' },
          g.rating != null ? h('span', { class: 'gbadge' }, fmtNote(g.rating)) : wish ? h('span', { class: 'gbadge gbadge--wish' }, 'Desejo') : h('span', { class: 'gbadge gbadge--none' }, 'Sem nota'),
          h('span', { class: 'gcard__marks' },
            g.is_featured && h('span', { class: 'gmark', title: 'Destaque principal' }, '★'),
            g.is_favorite && h('span', { class: 'gmark gmark--fav', title: 'Favorito' }, '♥'),
            g.completed_100 && h('span', { class: 'gmark', title: '100% concluído' }, '100%'))),
        h('span', { class: 'gcard__bottom' },
          h('span', { class: 'gcard__name' }, g.name),
          h('span', { class: 'gcard__st' }, h('i', null), STATUS[g.status]),
          noCover(g) && h('span', { class: 'gcard__warn' }, 'sem capa')));
    }),
  );
}

// Há alterações no formulário que ainda não foram salvas? Pergunta antes de trocar de jogo, de aba ou limpar.
async function leaveOk() {
  if (!state.dirty) return true;
  const ok = await confirmDialog('Descartar alterações?', 'Você mexeu neste jogo e ainda não salvou. Se continuar, o que foi digitado se perde.', 'Descartar');
  if (ok) state.dirty = false;
  return ok;
}
addEventListener('beforeunload', (e) => { if (state.dirty) { e.preventDefault(); e.returnValue = ''; } });

// Barra fixa de salvar (a mesma em todas as abas de configuração), com o aviso de alterações não salvas.
function saveBar(label, hint, onSave) {
  const tag = h('span', { class: 'dirty', hidden: true }, 'Alterações não salvas');
  const btn = h('button', { type: 'button', class: 'btn', onclick: async () => {
    btn.disabled = true;
    try { await onSave(); state.dirty = false; tag.hidden = true; } catch (err) { toast(err.message, true); } finally { btn.disabled = false; }
  } }, label);
  const bar = h('div', { class: 'actions actions--sticky' }, h('div', { class: 'row row--bar' }, tag, h('span', { class: 'hint' }, hint)), btn);
  bar.mark = () => { if (!bar.isConnected) return; state.dirty = true; tag.hidden = false; };
  state.dirty = false;
  return bar;
}
const watchDirty = (root, bar) => { root.addEventListener('input', bar.mark); root.addEventListener('change', bar.mark); };

async function select(id) {
  if (id !== state.selectedId && !(await leaveOk())) return;
  state.selectedId = id;
  renderList();
  renderEditor(state.games.find((g) => g.id === id) || null);
  openDrawer();
}

// Anterior / próximo dentro da lista que está na tela (respeita busca, filtros e ordem).
async function step(delta) {
  const i = state.view.indexOf(state.selectedId);
  const next = state.view[i + delta];
  if (i < 0 || next == null) return;
  await select(next);
  document.querySelector(`.gcard[data-id="${next}"]`)?.scrollIntoView({ block: 'nearest' });
}

async function newGame() {
  if (!(await leaveOk())) return;
  state.selectedId = null;
  renderList();
  renderEditor(null);
  openDrawer();
  $('#steam-q')?.focus({ preventScroll: true });
}

function setFold(el, open) {
  el.classList.toggle('is-collapsed', !open);
  el.querySelector('.fold__head')?.setAttribute('aria-expanded', String(open));
  if (open) requestAnimationFrame(() => el.scrollIntoView({ behavior: 'smooth', block: 'nearest' })); // mostra o que acabou de abrir
}

// ---------- painel lateral ----------
let ui = null; // elementos soltos na página enquanto a aba Jogos está aberta
let lastFocus = null;

function openDrawer() {
  if (!ui) return;
  if (!state.drawer) lastFocus = document.activeElement;
  state.drawer = true;
  ui.drawer.classList.add('is-open');
  ui.scrim.classList.add('is-open');
  ui.fab.classList.add('is-hidden');
  $('#app').inert = true; document.querySelector('.top').inert = true;
  document.documentElement.classList.add('is-locked');
  ui.drawer.scrollTop = 0; $('#editor').scrollTop = 0;
  ui.drawer.focus({ preventScroll: true });
}

async function closeDrawer() {
  if (!ui || !state.drawer) return;
  if (!(await leaveOk())) return;
  state.drawer = false;
  ui.drawer.classList.remove('is-open');
  ui.scrim.classList.remove('is-open');
  ui.fab.classList.remove('is-hidden');
  $('#app').inert = false; document.querySelector('.top').inert = false;
  document.documentElement.classList.remove('is-locked');
  const keep = state.selectedId;
  state.selectedId = null;
  renderList();
  (document.querySelector(`.gcard[data-id="${keep}"]`) || lastFocus)?.focus?.({ preventScroll: true });
}

function teardownGames() {
  if (!ui) return;
  ui.off();
  ui.drawer.remove(); ui.scrim.remove(); ui.fab.remove();
  $('#app').inert = false; document.querySelector('.top').inert = false;
  document.documentElement.classList.remove('is-locked');
  state.drawer = false; ui = null;
}

// ---------- editor ----------
const EMPTY = {
  name: '', steam_app_id: null, developer: '', publisher: '', description: '', cover_image: '', header_image: '', steam_url: '',
  release_date: '', rating: null, comment: '', status: 'backlog', is_favorite: false, is_featured: false, completed_100: false,
  hours_played: null, hours_source: 'manual', started_at: '', finished_at: '', genres: [], review: '',
};

let form = null; // referências aos campos do formulário atual

function field(label, input, { cls = '', hint, optional } = {}) {
  const id = `f-${Math.random().toString(36).slice(2, 8)}`;
  input.id = id;
  return h('div', { class: `f ${cls}` },
    h('label', { for: id }, h('span', null, label), optional && h('span', null, 'opcional')),
    input,
    hint && h('span', { class: 'hint' }, hint));
}

const text = (value, attrs) => h('input', { class: 'input', type: 'text', value: value ?? '', autocomplete: 'off', ...attrs });
const date = (value) => h('input', { class: 'input', type: 'date', value: value ?? '' });

function renderEditor(game) {
  const g = { ...EMPTY, ...(game || {}) };
  const editing = !!game;
  state.dirty = false;
  const dirtyTag = h('span', { class: 'dirty', hidden: true }, 'Alterações não salvas');
  const markDirty = () => { if (!dirtyTag.isConnected && state.drawer) return; state.dirty = true; dirtyTag.hidden = false; }; // formulário já substituído (ex.: salvou com o cursor num campo): o "change" tardio dele não vale
  const q = {};

  q.name = text(g.name, { maxlength: 200, required: true });
  q.developer = text(g.developer, { maxlength: 200 });
  q.publisher = text(g.publisher, { maxlength: 200 });
  q.release_date = date(g.release_date);
  q.genres = text((g.genres || []).join(', '), { placeholder: 'RPG de ação, Aventura' });
  q.tags = text((g.tags || []).join(', '), { placeholder: 'co-op, para relaxar, jogar com amigos' });
  q.screenshots = null; // só é enviado quando o jogo é (re)importado da Steam; senão o servidor mantém as capturas atuais
  const shotsText = (n) => (n ? `${n} captura${n === 1 ? '' : 's'} de tela da Steam ${n === 1 ? 'guardada' : 'guardadas'}.` : 'Sem capturas de tela da Steam (use "Buscar requisitos e capturas" na aba Recursos, ou importe o jogo de novo).');
  q.shotsNote = h('span', { class: 'hint' }, shotsText((g.screenshots || []).length));
  // Etiquetas já usadas em outros jogos, para tocar e adicionar (evita escrever "Co-op" e "coop" por engano).
  const known = new Map();
  for (const x of state.games) for (const t of x.tags || []) known.set(t, (known.get(t) || 0) + 1);
  const suggestions = [...known].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([t]) =>
    h('button', { type: 'button', class: 'chip-add', onclick: () => {
      const cur = q.tags.value.split(',').map((x) => x.trim()).filter(Boolean);
      if (!cur.some((x) => x.toLowerCase() === t.toLowerCase())) q.tags.value = [...cur, t].join(', ');
    } }, `+ ${t}`));
  q.description = h('textarea', { class: 'textarea', maxlength: 4000 }, g.description || '');
  q.comment = h('textarea', { class: 'textarea', maxlength: 4000, placeholder: 'O que você achou do jogo?' }, g.comment || '');
  q.review = h('textarea', { class: 'textarea textarea--tall', maxlength: 12000, placeholder: 'Opinião mais completa (opcional). Separe parágrafos com uma linha em branco.' }, g.review || '');
  q.rating = h('input', { class: 'input', type: 'number', min: 0, max: 10, step: 0.1, inputmode: 'decimal', value: g.rating ?? '', placeholder: 'sem nota' });
  q.hours_played = h('input', { class: 'input', type: 'number', min: 0, step: 0.1, inputmode: 'decimal', value: g.hours_played ?? '' });
  q.hours_source = h('input', { type: 'checkbox', checked: g.hours_source === 'steam' });
  q.started_at = date(g.started_at);
  q.finished_at = date(g.finished_at);
  q.cover_image = text(g.cover_image, { placeholder: 'https://…', inputmode: 'url' });
  q.header_image = text(g.header_image, { placeholder: 'https://…', inputmode: 'url' });
  q.steam_url = text(g.steam_url, { placeholder: 'https://store.steampowered.com/app/…', inputmode: 'url' });
  q.steam_app_id = h('input', { class: 'input', type: 'number', min: 1, step: 1, value: g.steam_app_id ?? '', inputmode: 'numeric' });
  q.is_favorite = h('input', { type: 'checkbox', checked: g.is_favorite });
  q.completed_100 = h('input', { type: 'checkbox', checked: g.completed_100 });
  q.is_featured = h('input', { type: 'checkbox', checked: g.is_featured });
  const statusName = `status-${Math.random().toString(36).slice(2, 6)}`;
  q.statusInputs = Object.entries(STATUS).map(([value, label]) =>
    h('label', null, h('input', { type: 'radio', name: statusName, value, checked: g.status === value }), h('span', null, label)));

  const coverPreview = h('div', { class: 'imgs__cover' });
  const syncPreview = () => {
    const src = q.cover_image.value.trim() || q.header_image.value.trim();
    coverPreview.replaceChildren(...(src.startsWith('https://') ? [h('img', { src, alt: '', referrerpolicy: 'no-referrer' })] : []));
  };
  q.cover_image.addEventListener('input', syncPreview);
  q.header_image.addEventListener('input', syncPreview);
  syncPreview();

  const errorBox = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const saveBtn = h('button', { type: 'submit', class: 'btn' }, editing ? 'Salvar alterações' : 'Salvar na biblioteca');

  form = q;
  form.fillFromSteam = (d) => {
    q.name.value = d.name || q.name.value;
    q.developer.value = d.developer || '';
    q.publisher.value = d.publisher || '';
    q.release_date.value = d.release_date || '';
    q.description.value = d.description || '';
    q.genres.value = (d.genres || []).join(', ');
    q.requirements = d.requirements || null; // vai junto ao salvar (não aparece no formulário)
    q.screenshots = Array.isArray(d.screenshots) ? d.screenshots : null; // idem: capturas de tela da Steam
    if (q.shotsNote) q.shotsNote.textContent = shotsText(q.screenshots?.length ?? 0);
    q.cover_image.value = d.cover_image || '';
    q.header_image.value = d.header_image || '';
    q.steam_url.value = d.steam_url || '';
    q.steam_app_id.value = d.steam_app_id || '';
    if (d.hours_played != null) {
      q.hours_played.value = d.hours_played;
      q.hours_source.checked = d.hours_source === 'steam';
    } else {
      q.hours_source.checked = false;
    }
    syncPreview();
    markDirty();
  };

  // Duas áreas: o que muda com frequência (avaliação, comentário, horas) fica à vista; os dados da ficha (nome, ID, imagens...) ficam num bloco recolhido.
  const summary = [g.developer, g.release_date && String(g.release_date).slice(0, 4), g.steam_app_id && `App ID ${g.steam_app_id}`].filter(Boolean).join(' · ') || 'Nome, lançamento, ID, desenvolvedora, imagens, descrição…';
  const steamBox = editing ? steamSearchBox(true) : null;
  const fold = h('section', { class: `fold f${editing ? ' is-collapsed' : ''}` },
    h('button', { type: 'button', class: 'fold__head', 'aria-expanded': String(!editing), onclick: () => setFold(fold, fold.classList.contains('is-collapsed')) },
      h('div', null, h('h3', null, 'Dados do jogo'), h('span', { class: 'sub' }, summary)), h('span', { class: 'fgroup__chev', 'aria-hidden': 'true' })),
    h('div', { class: 'fold__body form' },
      steamBox && h('div', { class: 'f' }, steamBox),
      field('Nome', q.name, { cls: 'f--6' }),
      field('Lançamento', q.release_date, { cls: 'f--3', optional: true }),
      field('Steam App ID', q.steam_app_id, { cls: 'f--3', optional: true }),
      field('Desenvolvedora', q.developer, { cls: 'f--6', optional: true }),
      field('Publicadora', q.publisher, { cls: 'f--6', optional: true }),
      field('Gêneros', q.genres, { hint: 'Separe por vírgula.', optional: true }),
      field('Descrição', q.description, { optional: true }),
      h('div', { class: 'f' }, q.shotsNote),

      h('div', { class: 'f' },
        h('span', { class: 'legend' }, h('span', null, 'Imagens')),
        h('div', { class: 'imgs' }, coverPreview,
          h('div', { class: 'f' },
            field('Capa vertical (cards)', q.cover_image),
            field('Imagem horizontal (lista e destaque)', q.header_image)))),
      field('Link da Steam', q.steam_url, { optional: true }),
    ));

  const formEl = h('form', { class: 'form', novalidate: true },
    h('fieldset', { class: 'f' }, h('legend', { class: 'legend' }, 'Status'), h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Status' }, q.statusInputs),
      g.status === 'wishlist' && h('div', { class: 'row row--move' },
        h('span', { class: 'hint' }, 'Começou a jogar? Mude o status e dê a nota:'),
        ...[['backlog', 'Na fila'], ['playing', 'Em andamento']].map(([v, label]) =>
          h('button', { type: 'button', class: 'btn btn--quiet btn--sm', onclick: () => { q.statusInputs.forEach((l) => { const i = l.querySelector('input'); i.checked = i.value === v; }); q.rating.focus(); toast(`Status: ${label}. Salve para aplicar.`); } }, `Mover para "${label}"`)))),
    field('Nota (0 a 10)', q.rating, { cls: 'f--4', optional: true }),
    h('div', { class: 'f f--8' }, h('span', { class: 'legend' }, 'Marcas'),
      h('div', { class: 'row row--marks' }, h('label', { class: 'check' }, q.is_favorite, 'Favorito'), h('label', { class: 'check' }, q.completed_100, '100% concluído'))),

    field('Etiquetas', q.tags, { hint: 'Suas marcas pessoais, separadas por vírgula (até 12). Aparecem nos cards e viram um filtro no site.', optional: true }),
    suggestions.length > 0 && h('div', { class: 'row row--chips' }, suggestions),
    field('Meu comentário', q.comment, { optional: true, hint: 'Texto curto: aparece na prévia do card e na janela do jogo.' }),
    field('Minha resenha', q.review, { optional: true, hint: 'Texto longo, mostrado na janela do jogo (recurso pode ser desligado na aba Recursos).' }),

    field('Horas jogadas', q.hours_played, { cls: 'f--4', optional: true }),
    field('Início', q.started_at, { cls: 'f--4', optional: true }),
    field('Conclusão', q.finished_at, { cls: 'f--4', optional: true }),
    h('label', { class: 'check f' }, q.hours_source, 'Atualizar as horas automaticamente pela Steam'),
    h('p', { class: 'hint f' }, 'Datas em branco não aparecem no modal do site.'),

    h('label', { class: 'featured' }, q.is_featured,
      h('div', null, h('b', null, 'Destaque principal da biblioteca'),
        h('span', null, 'Só um jogo por vez. Abre o carrossel do site com efeito reforçado e fica mais tempo na tela. Marcar este jogo substitui o destaque atual.'))),
    fold,
    errorBox,
    h('div', { class: 'actions actions--sticky' },
      editing
        ? h('button', { type: 'button', class: 'btn btn--ghost-danger', onclick: () => remove(game) }, 'Excluir jogo')
        : h('span', { class: 'sub' }, 'Nada é publicado até você salvar.'),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'btn btn--quiet', onclick: closeDrawer }, 'Fechar'),
        saveBtn)),
  );

  formEl.addEventListener('input', markDirty);
  formEl.addEventListener('change', markDirty);
  // Ctrl+S (ou Cmd+S) salva sem precisar descer até o botão.
  formEl.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); formEl.requestSubmit(); } });
  formEl.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorBox.hidden = true;
    saveBtn.disabled = true;
    try {
      const saved = await save(game, q);
      upsertGame(saved);
      if (editing) {
        state.selectedId = saved.id;
        renderList();
        renderEditor(state.games.find((x) => x.id === saved.id));
        toast(saved.steam_refreshed ? 'Alterações salvas. Dados da Steam atualizados (lançamento, imagens…).' : 'Alterações salvas.');
      } else {
        // Jogo novo salvo: o formulário volta em branco, pronto para a próxima adição.
        state.dirty = false;
        state.selectedId = null;
        state.drawer = true; // (closeDrawer só age com o painel aberto; o aviso de alterações já foi zerado)
        await closeDrawer();
        state.filter = ''; state.statusFilter = ''; state.quick = '';
        const search = $('#gsearch'); if (search) search.value = '';
        renderList();
        toast(`"${saved.name}" adicionado à biblioteca.`);
        const card = document.querySelector(`.gcard[data-id="${saved.id}"]`);
        card?.scrollIntoView({ block: 'center' });
        card?.classList.add('is-new');
      }
    } catch (err) {
      errorBox.textContent = err.message;
      errorBox.hidden = false;
      setFold(fold, true); // o erro costuma estar num campo da ficha
      errorBox.scrollIntoView({ block: 'nearest' });
    } finally {
      saveBtn.disabled = false;
    }
  });

  $('#drawerTag').replaceChildren(dirtyTag); // antes de trocar o formulário: ao remover um campo com foco o navegador dispara "change" no formulário antigo
  $('#editor').replaceChildren(...[!editing && steamSearchBox(false), formEl].filter(Boolean));
  // Cabeçalho do painel: título, aviso de alterações, posição na lista e setas.
  $('#drawerTitle').textContent = editing ? g.name : 'Novo jogo';
  const pos = state.view.indexOf(game?.id);
  $('#drawerPos').textContent = editing && pos >= 0 ? `${pos + 1} / ${state.view.length}` : '';
  $('#drawerPrev').disabled = !(editing && pos > 0);
  $('#drawerNext').disabled = !(editing && pos >= 0 && pos < state.view.length - 1);
}

function payload(q) {
  const num = (el) => (el.value.trim() === '' ? null : Number(el.value));
  const status = q.statusInputs.map((l) => l.querySelector('input')).find((i) => i.checked)?.value || 'backlog';
  return {
    name: q.name.value, steam_app_id: num(q.steam_app_id), developer: q.developer.value, publisher: q.publisher.value,
    description: q.description.value, cover_image: q.cover_image.value, header_image: q.header_image.value, steam_url: q.steam_url.value,
    release_date: q.release_date.value, rating: num(q.rating), comment: q.comment.value, review: q.review.value, status,
    is_favorite: q.is_favorite.checked, is_featured: q.is_featured.checked, completed_100: q.completed_100.checked,
    hours_played: num(q.hours_played), hours_source: q.hours_source.checked ? 'steam' : 'manual',
    started_at: q.started_at.value, finished_at: q.finished_at.value,
    genres: q.genres.value.split(',').map((s) => s.trim()).filter(Boolean),
    tags: q.tags.value.split(',').map((s) => s.trim()).filter(Boolean),
    ...(q.screenshots ? { screenshots: q.screenshots } : {}),
    ...(q.requirements ? { requirements: q.requirements } : {}), // sem importação nova, o servidor mantém os requisitos que já existem
  };
}

function save(game, q) {
  const body = payload(q);
  return game ? api(`/api/games/${game.id}`, { method: 'PUT', body }) : api('/api/games', { method: 'POST', body });
}

async function remove(game) {
  const ok = await confirmDialog(`Excluir "${game.name}"?`, 'O jogo, a nota e o comentário serão apagados da biblioteca. Isso não pode ser desfeito.', 'Excluir');
  if (!ok) return;
  try {
    await api(`/api/games/${game.id}`, { method: 'DELETE' });
    state.games = state.games.filter((x) => x.id !== game.id);
    state.dirty = false;
    await closeDrawer();
    renderList();
    toast('Jogo excluído.');
  } catch (err) {
    toast(err.message, true);
  }
}

// ---------- busca na Steam ----------
function steamSearchBox(editing) {
  const input = h('input', { class: 'input', type: 'search', placeholder: 'Digite o nome do jogo…', autocomplete: 'off', spellcheck: 'false', id: 'steam-q' });
  const results = h('div', { class: 'results', role: 'list' });
  const status = h('p', { class: 'sub', 'aria-live': 'polite' });
  let timer = 0;
  let seq = 0;

  async function search() {
    const term = input.value.trim();
    const mine = ++seq;
    if (term.length < 2) { results.replaceChildren(); status.textContent = ''; return; }
    status.textContent = 'Buscando na Steam…';
    try {
      const items = await api(`/api/steam/search?q=${encodeURIComponent(term)}`);
      if (mine !== seq) return;
      status.textContent = items.length ? '' : 'Nada encontrado. Preencha manualmente abaixo.';
      results.replaceChildren(...items.map((it) =>
        h('button', { type: 'button', class: 'result', role: 'listitem', onclick: () => importApp(it.appid, results, status) },
          it.image ? h('img', { src: it.image, alt: '', referrerpolicy: 'no-referrer' }) : h('span'),
          h('span', null, it.name))));
    } catch (err) {
      if (mine === seq) { status.textContent = err.message; results.replaceChildren(); }
    }
  }
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(search, 350); });

  return h('section', { class: 'steam' },
    h('label', { for: 'steam-q' }, editing ? 'Atualizar dados pela Steam' : 'Buscar jogo na Steam'),
    input, status, results,
    editing && h('p', { class: 'hint' }, 'Substitui nome, imagens, descrição e gêneros. Sua nota, comentário e marcas não mudam.'),
    editing && state.selectedId && form?.steam_app_id?.value && refreshButton(state.selectedId));
}

// Atualização rápida: busca na Steam de novo (data de lançamento, equipe, imagens, requisitos) sem mexer na sua nota, status ou horas.
function refreshButton(id) {
  const note = h('span', { class: 'hint', role: 'status' });
  const btn = h('button', { type: 'button', class: 'btn btn--quiet', onclick: async () => {
    if (state.dirty) { note.textContent = 'Salve ou descarte as alterações antes de atualizar.'; return; }
    btn.disabled = true; note.textContent = 'Buscando na Steam…';
    try {
      const r = await api(`/api/games/${id}/refresh`, { method: 'POST' });
      upsertGame(r.game);
      renderList();
      renderEditor(state.games.find((g) => g.id === id) || null);
      toast(r.changed.length ? `Atualizado: ${r.changed.map((c) => FIELD_NAMES[c] || c).join(', ')}.` : 'Já estava atualizado.');
    } catch (err) {
      note.textContent = err.message; btn.disabled = false;
    }
  } }, 'Atualizar agora, sem mexer na minha nota');
  return h('div', { class: 'row row--req' }, btn, note);
}
const FIELD_NAMES = { release_date: 'lançamento', developer: 'desenvolvedora', publisher: 'publicadora', description: 'descrição', cover_image: 'capa', header_image: 'imagem', screenshots: 'capturas', requirements: 'requisitos', genres: 'gêneros' };

async function importApp(appid, results, status) {
  const existing = state.games.find((g) => g.steam_app_id === appid);
  if (existing && existing.id !== state.selectedId) {
    toast('Este jogo já está na biblioteca. Abrindo para edição.');
    select(existing.id);
    return;
  }
  status.textContent = 'Importando dados…';
  try {
    const data = await api(`/api/steam/app/${appid}`);
    form.fillFromSteam(data);
    results.replaceChildren();
    status.textContent = '';
    toast(data.cover_image ? 'Dados importados. Confira, dê sua nota e salve.' : 'Importado (sem capa vertical na Steam). Confira e salve.');
    const fold = document.querySelector('.fold');
    if (fold) { setFold(fold, true); fold.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  } catch (err) {
    status.textContent = err.message;
  }
}

// ---------- tela principal ----------
const TABS = [
  ['games', 'Jogos'],
  ['site', 'Site'],
  ['steam', 'Steam'],
  ['data', 'Dados'],
];
// Abas com seções: Site (redes, páginas, recursos) e Dados (visitas, backup).
const SUBS = {
  site: [['socials', 'Redes sociais'], ['pages', 'Páginas'], ['features', 'Recursos']],
  data: [['visits', 'Visitas'], ['backup', 'Backup']],
};
const LEGACY = { socials: ['site', 'socials'], pages: ['site', 'pages'], features: ['site', 'features'], visits: ['data', 'visits'] }; // endereços antigos (#socials...)
state.sub = { site: 'socials', data: 'visits' };
state.range = 30;

// Aviso discreto (bolinha) nas abas Dados > Backup quando faz mais de 30 dias que este navegador baixou um backup, ou nunca baixou.
const backupAge = () => {
  try { const v = localStorage.getItem('pk-last-backup'); return v ? Math.floor((Date.now() - new Date(v).getTime()) / 86400000) : null; } catch { return 0; }
};
const backupStale = () => { const d = backupAge(); return d == null || d > 30; };
const staleDot = () => backupStale() && h('span', { class: 'tabdot', role: 'img', 'aria-label': 'Backup antigo ou nunca baixado', title: 'Faz mais de 30 dias do último backup baixado por este navegador' });

function renderTabs() {
  const nav = $('#tabs');
  nav.setAttribute('role', 'tablist');
  nav.replaceChildren(
    ...TABS.map(([id, label]) =>
      h('button', { type: 'button', class: 'tabs__btn', role: 'tab', 'aria-selected': String(state.tab === id), 'aria-current': String(state.tab === id), onclick: async () => { if (id !== state.tab && !(await leaveOk())) return; showTab(id); } }, label, id === 'data' && staleDot())),
  );
  $('#tabs .tabs__btn[aria-current="true"]')?.scrollIntoView({ inline: 'center', block: 'nearest' }); // celular: a aba atual não fica escondida na rolagem
}

const SECTIONS = { socials: renderSocialsTab, pages: renderPagesTab, features: renderFeaturesTab, visits: renderVisitsTab, backup: renderBackupTab };

async function showSub(sub) {
  const tab = state.tab;
  state.sub[tab] = sub;
  history.replaceState(null, '', `${location.pathname}#${tab}/${sub}`);
  $('#subnav').replaceChildren(...SUBS[tab].map(([id, label]) =>
    h('button', { type: 'button', class: 'subnav__btn', role: 'tab', 'aria-selected': String(id === sub), onclick: async () => { if (id !== state.sub[tab] && !(await leaveOk())) return; showSub(id); } }, label, id === 'backup' && staleDot())));
  const box = $('#subbody');
  box.replaceChildren(h('p', { class: 'loading' }, 'Carregando…'));
  try {
    await SECTIONS[sub](box);
  } catch (err) {
    box.replaceChildren(h('p', { class: 'form-error' }, err.message));
  }
}

async function showTab(id) {
  teardownGames();
  state.tab = id;
  state.dirty = false;
  history.replaceState(null, '', `${location.pathname}#${id}${SUBS[id] ? `/${state.sub[id]}` : ''}`); // recarregar a página volta para a mesma aba
  renderTabs();
  const body = $('#tabbody');
  if (SUBS[id]) {
    body.replaceChildren(h('nav', { class: 'subnav', id: 'subnav', role: 'tablist', 'aria-label': 'Seções' }), h('div', { id: 'subbody' }));
    await showSub(state.sub[id]);
    return;
  }
  body.replaceChildren(h('p', { class: 'loading' }, 'Carregando…'));
  try {
    if (id === 'games') await renderGamesTab(body);
    else await renderSteamTab(body);
  } catch (err) {
    body.replaceChildren(h('p', { class: 'form-error' }, err.message));
  }
}

const PLUS = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
const svgEl = (html) => { const t = document.createElement('template'); t.innerHTML = html; return t.content.firstChild; };
const CHEV = (dir) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${dir < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}"/></svg>`;

async function renderGamesTab(body) {
  teardownGames();
  const drawer = h('aside', { class: 'drawer', id: 'drawer', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'drawerTitle', tabindex: '-1' },
    h('header', { class: 'drawer__head' },
      h('div', { class: 'drawer__nav' },
        h('button', { type: 'button', class: 'iconbtn', id: 'drawerPrev', 'aria-label': 'Jogo anterior', title: 'Jogo anterior', onclick: () => step(-1) }, svgEl(CHEV(-1))),
        h('button', { type: 'button', class: 'iconbtn', id: 'drawerNext', 'aria-label': 'Próximo jogo', title: 'Próximo jogo', onclick: () => step(1) }, svgEl(CHEV(1))),
        h('span', { class: 'sub', id: 'drawerPos', 'aria-live': 'polite' })),
      h('div', { class: 'drawer__title' }, h('h2', { id: 'drawerTitle' }), h('span', { id: 'drawerTag' })),
      h('button', { type: 'button', class: 'iconbtn', 'aria-label': 'Fechar', title: 'Fechar (Esc)', onclick: closeDrawer },
        svgEl('<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>'))),
    h('div', { class: 'drawer__body', id: 'editor' }));
  const scrim = h('div', { class: 'scrim', onclick: closeDrawer });
  const fab = h('button', { type: 'button', class: 'fab', 'aria-label': 'Novo jogo', onclick: newGame }, h('span', { class: 'fab__plus' }, svgEl(PLUS)), h('span', { class: 'fab__label' }, 'Novo jogo'));
  document.body.append(scrim, drawer, fab);

  // Botão flutuante: aparece por extenso e, passados uns segundos, vira só o "+". Reabre ao passar o mouse, focar ou rolar para cima.
  let miniT = 0, lastY = scrollY;
  const mini = () => fab.classList.add('is-mini');
  const wake = (again = 2600) => { fab.classList.remove('is-mini'); clearTimeout(miniT); miniT = setTimeout(mini, again); };
  const onScroll = () => { const y = scrollY; if (y < lastY - 24) wake(); if (Math.abs(y - lastY) > 24) lastY = y; };
  const onKey = (e) => { if (e.key === 'Escape' && state.drawer && !$('#confirm').open) { e.preventDefault(); closeDrawer(); } };
  fab.addEventListener('pointerenter', () => wake(3200));
  fab.addEventListener('focus', () => wake(3200));
  addEventListener('scroll', onScroll, { passive: true });
  document.addEventListener('keydown', onKey);
  miniT = setTimeout(mini, 3500);
  ui = { drawer, scrim, fab, off: () => { clearTimeout(miniT); removeEventListener('scroll', onScroll); document.removeEventListener('keydown', onKey); } };

  body.replaceChildren(
    h('section', { class: 'panel gtop', 'aria-labelledby': 'libH' },
      h('div', { class: 'panel__head' },
        h('div', null, h('h2', { id: 'libH' }, 'Biblioteca'), h('span', { class: 'sub', id: 'count' })),
        h('button', { type: 'button', class: 'btn btn--quiet', id: 'sync', onclick: (e) => syncHours(e.currentTarget) }, 'Sincronizar horas com a Steam')),
      h('div', { class: 'gtools' },
        h('input', { class: 'input', type: 'search', id: 'gsearch', placeholder: 'Filtrar por nome', 'aria-label': 'Filtrar por nome', value: state.filter, oninput: (e) => { state.filter = e.target.value; renderList(); } }),
        h('select', { class: 'select', 'aria-label': 'Ordenar', onchange: (e) => { state.order = e.target.value; renderList(); } },
          h('option', { value: 'alpha', selected: state.order === 'alpha' }, 'A–Z'),
          h('option', { value: 'added', selected: state.order === 'added' }, 'Últimos adicionados'),
          h('option', { value: 'rating', selected: state.order === 'rating' }, 'Maior nota'))),
      h('div', { class: 'fchips', id: 'chips' })),
    h('div', { class: 'ggrid', id: 'list' }),
  );
  try {
    await loadGames();
  } catch (err) {
    toast(err.message, true);
  }
  state.selectedId = null;
  renderList();
  renderEditor(null);
}

// ---------- configurações do site (redes sociais e recursos) ----------
const NETWORK_LABELS = {
  youtube: 'YouTube', twitch: 'Twitch', kick: 'Kick', instagram: 'Instagram', tiktok: 'TikTok', x: 'X (Twitter)',
  facebook: 'Facebook', threads: 'Threads', bluesky: 'Bluesky', discord: 'Discord', telegram: 'Telegram',
  steam: 'Steam', github: 'GitHub', reddit: 'Reddit', spotify: 'Spotify', linkedin: 'LinkedIn', email: 'E-mail', website: 'Site / outro',
};
const clone = (v) => JSON.parse(JSON.stringify(v));

async function loadSettings() {
  state.settings = await api('/api/admin/settings');
  return state.settings;
}

async function saveSettings(patch) {
  const next = { ...clone(state.settings), ...patch };
  state.settings = await api('/api/admin/settings', { method: 'PUT', body: next });
}

// Mesmos ícones do site (24x24), para a prévia e os cartões.
const GLYPHS = {
  youtube: '<rect x="2.5" y="5.5" width="19" height="13" rx="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 9.2v5.6l5-2.8z"/>',
  twitch: '<path d="M5 3h15v11l-4 4h-4l-3 3v-3H5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M15 7.5v4M11 7.5v4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  kick: '<path d="M5 4h4v5l4-5h5l-5.5 6.5L18 20h-5l-4-6v6H5z"/>',
  instagram: '<rect x="3.5" y="3.5" width="17" height="17" rx="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17" cy="7" r="1.2"/>',
  tiktok: '<path d="M14 4v10.2a3.6 3.6 0 1 1-3.6-3.6M14 4c.3 2.6 2 4.2 4.6 4.4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  x: '<path d="M5 4.5l14 15M19 4.5l-14 15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  facebook: '<path d="M14 21v-8h2.7l.5-3.2H14V7.9c0-.9.4-1.6 1.7-1.6h1.6V3.5c-.3 0-1.3-.2-2.4-.2-2.5 0-4 1.5-4 4.1v2.4H8v3.2h2.9V21z"/>',
  threads: '<path d="M16.6 11.2c-.3-3-2-4.6-4.7-4.6-2.6 0-4.4 1.9-4.4 5.4s1.8 5.4 4.6 5.4c2.2 0 3.7-1.2 3.7-2.9 0-1.9-1.8-2.8-4-2.8-1.3 0-2.2.5-2.2 1.4 0 .8.7 1.3 1.7 1.3 1.7 0 2.9-1.2 2.9-3.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  bluesky: '<path d="M12 11.2C10.8 8.8 7.7 5 4.9 4.7 3.4 4.6 3.4 6.2 3.7 8.200c.5 3 2.3 3.8 4.8 3.6-2.7.5-4.1 1.8-2.5 4 2.6 3.2 4.8-.2 6-3.2 1.2 3 3.4 6.4 6 3.2 1.6-2.2.2-3.5-2.5-4 2.5.2 4.3-.6 4.8-3.6.3-2 .3-3.6-1.2-3.5-2.8.3-5.9 4.1-7.1 6.500z"/>',
  discord: '<path d="M7 6.5c1.6-.8 3.2-1.2 5-1.200s3.4.4 5 1.200c1.6 2.6 2.5 5.4 2.7 8.5-1.3 1-2.7 1.6-4.2 2l-.9-1.600M7 6.500C5.4 9.1 4.5 11.9 4.3 15c1.3 1 2.7 1.6 4.2 2l.9-1.600M8.5 16.200c2.3.7 4.7.7 7 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="9.3" cy="11.8" r="1.3"/><circle cx="14.7" cy="11.8" r="1.3"/>',
  telegram: '<path d="M21 4L3.5 11l5 1.800L10 19l3-3.8 4.5 3.300z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M8.5 12.800L21 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  steam: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="15.2" cy="9.6" r="2.6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3.5 13l5 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="9.5" cy="15.4" r="1.8" fill="none" stroke="currentColor" stroke-width="2"/>',
  github: '<path d="M9 19c-4 1.2-4-2-6-2.500m12 4.500v-3.100c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.3 4.3 0 0 0-.1-3.200s-1-.3-3.4 1.300a11.7 11.7 0 0 0-6.2 0C6.6 3.2 5.6 3.5 5.6 3.500a4.3 4.3 0 0 0-.1 3.200A4.6 4.6 0 0 0 4.2 9.900c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  reddit: '<ellipse cx="12" cy="14" rx="7.5" ry="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="9.5" cy="13.5" r="1.2"/><circle cx="14.5" cy="13.5" r="1.2"/><path d="M10 16.500c1.2.7 2.8.7 4 0M12 9l1-4 4 1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  spotify: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7.5 9.800c3.2-1 6.5-.7 9 .8M8 12.800c2.6-.7 5-.5 7.3.8M8.6 15.600c2-.5 3.8-.3 5.6.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  linkedin: '<rect x="3.5" y="3.5" width="17" height="17" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 10.500V16M8 7.800v.1M11.5 16v-5.500M11.5 12.500c0-1.3 1-2.2 2.3-2.2 1.4 0 2.2.9 2.2 2.400V16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  email: '<rect x="3" y="5.5" width="18" height="13" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 8l8 5.500L20 8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  website: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 12h18M12 3c2.5 2.6 3.7 5.6 3.7 9S14.5 18.4 12 21c-2.5-2.6-3.7-5.6-3.7-9S9.5 5.6 12 3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
};
const glyphSvg = (network, size = 20) => svgEl(`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">${GLYPHS[network] || GLYPHS.website}</svg>`);

// Valida um link como o servidor faz (para avisar assim que o campo perde o foco, e não só ao salvar).
function socialProblem(item) {
  const v = String(item.url || '').trim();
  if (!v) return '';
  if (item.network === 'email') return /^(mailto:)?[^\s@<>"',;:()[\]\\]+@[^\s@<>"',;:()[\]\\]+\.[^\s@<>"',;:()[\]\\]{2,}$/i.test(v) ? '' : 'Digite um e-mail válido, ex.: contato@exemplo.com';
  try { const u = new URL(v); return u.protocol === 'https:' || u.protocol === 'http:' ? '' : 'O endereço precisa começar com https://'; } catch { return 'O endereço precisa começar com https://'; }
}

// Ordenação por arrastar (mouse, toque e caneta) sem biblioteca. `items()` devolve os elementos na ordem atual;
// ao soltar sobre outro item chama onMove(de, para). O item arrastado segue o dedo e o destino fica marcado.
function sortable(root, { items, canStart, onMove }) {
  root.addEventListener('pointerdown', (e) => {
    if ((e.pointerType === 'mouse' && e.button !== 0) || !e.isPrimary) return;
    const list = items();
    const el = list.find((n) => n.contains(e.target));
    if (!el || !canStart(e, el)) return;
    const from = list.indexOf(el);
    const sx = e.clientX + scrollX, sy = e.clientY + scrollY;
    let active = false, to = from, raf = 0, last = e;
    const mark = () => list.forEach((n, i) => { n.classList.toggle('is-before', active && i === to && to < from); n.classList.toggle('is-after', active && i === to && to > from); });
    const frame = () => {
      raf = 0;
      if (!active) return;
      el.style.transform = `translate(${last.clientX + scrollX - sx}px, ${last.clientY + scrollY - sy}px)`;
      // Destino = o item (que não é o arrastado) com o centro mais perto do ponteiro.
      let best = from, dist = Infinity;
      list.forEach((n, i) => {
        if (n === el) return;
        const r = n.getBoundingClientRect();
        const d = Math.hypot(last.clientX - (r.left + r.width / 2), (last.clientY - (r.top + r.height / 2)) * (r.width > r.height * 3 ? 1 : 0.35));
        if (d < dist) { dist = d; best = i; }
      });
      if (best !== to) { to = best; mark(); }
      if (last.clientY < 70) scrollBy(0, -14); else if (last.clientY > innerHeight - 70) scrollBy(0, 14);
      raf = requestAnimationFrame(frame);
    };
    const move = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      last = ev;
      if (!active) {
        if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 6) return;
        active = true;
        el.classList.add('is-dragging');
        document.body.classList.add('is-sorting');
        getSelection()?.removeAllRanges();
      }
      if (!raf) raf = requestAnimationFrame(frame);
    };
    const end = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', end);
      removeEventListener('pointercancel', end);
      cancelAnimationFrame(raf);
      const moved = active && ev.type === 'pointerup' && to !== from;
      if (active) {
        // O clique que sai de um arrasto não deve selecionar nem abrir nada.
        const stopClick = (c) => { c.stopPropagation(); c.preventDefault(); };
        addEventListener('click', stopClick, { capture: true, once: true });
        setTimeout(() => removeEventListener('click', stopClick, { capture: true }), 0);
      }
      el.style.transform = '';
      el.classList.remove('is-dragging');
      list.forEach((n) => n.classList.remove('is-before', 'is-after'));
      document.body.classList.remove('is-sorting');
      active = false;
      if (moved) onMove(from, to);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
  });
}

async function renderSocialsTab(body) {
  await loadSettings();
  // A ordem da lista é a ordem dos ícones no site.
  let draft = clone(state.settings.socials);
  const list = h('div', { class: 'links links--cards' });
  const preview = h('div', { class: 'sprev', 'aria-label': 'Prévia dos ícones no site' });

  const bar = saveBar('Salvar redes sociais', 'Links vazios não são salvos nem mostrados no site.', async () => {
    const clean = draft.filter((d) => d.url.trim());
    const bad = clean.findIndex((d) => socialProblem(d));
    if (bad >= 0) { list.querySelectorAll('.scard')[draft.indexOf(clean[bad])]?.querySelector('input')?.focus(); throw new Error(`${NETWORK_LABELS[clean[bad].network]}: ${socialProblem(clean[bad])}`); }
    await saveSettings({ socials: clean.map((d) => ({ network: d.network, url: d.url.trim(), label: (d.label || '').trim() })) });
    draft = clone(state.settings.socials);
    draw();
    toast('Redes sociais salvas. Aparecem no site em até 1 minuto.');
  });

  // Prévia: os ícones na ordem do site. Clique seleciona (e mostra o link abaixo); arraste ou use ◀ ▶ para mudar a ordem.
  let sel = null; // item selecionado (objeto do rascunho)
  const selBar = h('div', { class: 'selbar', hidden: true });
  const paint = () => {
    preview.querySelectorAll('.sprev__i').forEach((c, i) => { const on = draft[i] === sel; c.classList.toggle('is-sel', on); c.setAttribute('aria-pressed', String(on)); });
    list.querySelectorAll('.link').forEach((c, i) => c.classList.toggle('is-sel', draft[i] === sel));
    const at = draft.indexOf(sel);
    selBar.hidden = at < 0;
    if (at < 0) return;
    const nm = NETWORK_LABELS[sel.network] || sel.network;
    selBar.replaceChildren(
      h('span', { class: 'selbar__t' }, h('b', null, sel.label || nm), ` · posição ${at + 1} de ${draft.length}`, !sel.url.trim() && ' · sem link (não aparece no site)'),
      h('button', { type: 'button', class: 'btn btn--quiet', 'aria-label': 'Mover para a esquerda', disabled: at === 0, onclick: () => move(at, at - 1, 'sel') }, '◀'),
      h('button', { type: 'button', class: 'btn btn--quiet', 'aria-label': 'Mover para a direita', disabled: at === draft.length - 1, onclick: () => move(at, at + 1, 'sel') }, '▶'),
      h('button', { type: 'button', class: 'btn btn--quiet', onclick: () => { const row = list.querySelectorAll('.link')[at]; row?.scrollIntoView({ block: 'center', behavior: 'smooth' }); row?.querySelector('input')?.focus({ preventScroll: true }); } }, 'Editar link'));
  };
  const select = (item, reveal) => {
    sel = item;
    paint();
    if (reveal) list.querySelectorAll('.link')[draft.indexOf(item)]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  const drawPreview = () => {
    preview.replaceChildren(...(draft.length
      ? draft.map((d, i) => {
          const name = d.label || NETWORK_LABELS[d.network];
          const live = d.url.trim() && !socialProblem(d);
          return h('button', { type: 'button', class: `sprev__i${live ? '' : ' is-off'}`, 'data-i': String(i), 'aria-pressed': 'false',
            title: live ? `${name}: arraste ou use Alt + setas para mudar a ordem` : `${name}: sem link válido, não aparece no site`,
            'aria-label': `${name}, posição ${i + 1} de ${draft.length}${live ? '' : ', sem link válido'}`,
            onclick: () => select(d, true),
            onkeydown: (e) => {
              if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
              e.preventDefault();
              const to = i + (e.key === 'ArrowRight' ? 1 : -1);
              if (e.altKey) move(i, to, 'chip');
              else preview.querySelectorAll('.sprev__i')[to]?.focus();
            } }, glyphSvg(d.network, 20));
        })
      : [h('span', { class: 'hint' }, 'Os ícones aparecem aqui conforme você adiciona redes.')]));
    paint();
  };
  sortable(preview, { items: () => [...preview.querySelectorAll('.sprev__i')], canStart: () => true, onMove: (from, to) => move(from, to, 'chip') });

  const draw = () => {
    drawPreview();
    if (!draft.length) {
      list.replaceChildren(h('p', { class: 'empty' }, 'Nenhum link ainda. Toque numa rede acima para adicionar. Os ícones só aparecem no site depois que houver um link aqui.'));
      paint();
      return;
    }
    list.replaceChildren(
      ...draft.map((item, i) => {
        const name = NETWORK_LABELS[item.network] || item.network;
        const mail = item.network === 'email';
        const problem = h('span', { class: 'hint hint--err', role: 'alert', hidden: true });
        const url = h('input', { class: 'input', type: mail ? 'text' : 'url', inputmode: mail ? 'email' : 'url', placeholder: mail ? 'contato@exemplo.com' : 'https://…', 'aria-label': `Endereço (${name})`, value: mail ? String(item.url || '').replace(/^mailto:/i, '') : item.url,
          oninput: (e) => { item.url = e.target.value; url.removeAttribute('aria-invalid'); problem.hidden = true; drawPreview(); },
          onblur: () => { const msg = socialProblem(item); problem.textContent = msg; problem.hidden = !msg; if (msg) url.setAttribute('aria-invalid', 'true'); } });
        return h('div', { class: 'link scard', 'data-i': String(i) },
          h('div', { class: 'link__move' },
            h('button', { type: 'button', class: 'move', 'aria-label': `Subir ${name}`, title: 'Subir', disabled: i === 0, onclick: () => move(i, i - 1) }, '↑'),
            h('span', { class: 'link__pos', title: 'Arraste o cartão para reordenar' }, String(i + 1)),
            h('button', { type: 'button', class: 'move', 'aria-label': `Descer ${name}`, title: 'Descer', disabled: i === draft.length - 1, onclick: () => move(i, i + 1) }, '↓')),
          h('span', { class: 'link__net', onclick: () => select(item, false) }, h('span', { class: 'link__ico' }, glyphSvg(item.network, 20)), name),
          h('div', { class: 'scard__f' }, url, problem),
          h('input', { class: 'input', type: 'text', maxlength: 40, placeholder: 'Nome (opcional), ex.: Canal de cortes', 'aria-label': 'Nome do link', value: item.label || '', oninput: (e) => { item.label = e.target.value; } }),
          h('button', { type: 'button', class: 'btn btn--quiet btn--ghost-danger', 'aria-label': `Remover ${name}`, onclick: () => { draft.splice(i, 1); draw(); bar.mark(); } }, 'Remover'));
      }),
    );
    paint();
  };
  // `focus`: devolve o foco ao controle usado ('chip' = ícone da prévia, 'sel' = barra da seleção, 'btn' = setas do cartão).
  const move = (from, to, focus = 'btn') => {
    if (to < 0 || to >= draft.length || from === to) return;
    draft.splice(to, 0, draft.splice(from, 1)[0]);
    draw();
    bar.mark();
    if (focus === 'chip') preview.querySelectorAll('.sprev__i')[to]?.focus();
    else if (focus === 'sel') selBar.querySelector('button:nth-of-type(' + (to > from ? 2 : 1) + ')')?.focus();
    else list.querySelectorAll('.link')[to]?.querySelector(from < to ? '.move:last-child' : '.move:first-child')?.focus();
  };
  // Cartões: com o mouse arrasta de qualquer área livre; no toque, só pelo número e pelo nome (o resto continua rolando a página).
  sortable(list, {
    items: () => [...list.querySelectorAll('.link')],
    canStart: (e) => (e.pointerType === 'mouse' ? !e.target.closest('input, button, select, textarea, a, label') : !!e.target.closest('.link__move, .link__net')),
    onMove: (from, to) => move(from, to, 'none'),
  });

  // Adicionar: um botão por rede, com o ícone. Entra logo depois do último link da mesma rede (ou no fim, se for rede nova).
  const add = (network) => {
    const at = draft.map((d) => d.network).lastIndexOf(network);
    const idx = at < 0 ? draft.length : at + 1;
    draft.splice(idx, 0, { network, url: '', label: '' });
    draw();
    bar.mark();
    const row = list.querySelectorAll('.link')[idx];
    row?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    row?.querySelector('input')?.focus({ preventScroll: true });
  };
  const nets = h('div', { class: 'netbtns', role: 'group', 'aria-label': 'Adicionar rede social' },
    Object.entries(NETWORK_LABELS).map(([k, v]) => h('button', { type: 'button', class: 'netbtn', onclick: () => add(k) }, glyphSvg(k, 18), v)));
  draw();

  body.replaceChildren(
    h('section', { class: 'panel' },
      h('div', { class: 'panel__head' }, h('div', null, h('h2', null, 'Redes sociais'), h('span', { class: 'sub' }, 'Você pode ter vários links da mesma rede, como dois canais do YouTube. A ordem desta lista é a ordem dos ícones no site; arraste os ícones da prévia ou os cartões, ou use as setas.'))),
      nets,
      h('div', { class: 'f' }, h('span', { class: 'legend' }, h('span', null, 'Como aparece no site')), preview, selBar, h('p', { class: 'hint' }, 'Toque num ícone para selecionar. Arraste para mudar a ordem, ou use ◀ ▶ (no teclado: Alt + setas). A lista abaixo acompanha. Ícones apagados ainda não têm link e não aparecem no site.')),
      list),
    bar,
  );
  watchDirty(list, bar);
}

// Recursos agrupados por área do site. [chave, título, explicação]
const FEATURE_GROUPS = [
  { title: 'Desempenho', text: 'Carregamento das imagens.', items: [
    ['fastImages', 'Imagens otimizadas', 'As capas da Steam passam por um serviço gratuito (images.weserv.nl) que entrega o tamanho certo em WebP, bem mais leve. Se o serviço falhar, o site usa a imagem original. Desligue se preferir que nenhum serviço de terceiros receba o endereço das imagens.'],
  ] },
  { title: 'Topo do site', text: 'Cabeçalho e controles do visitante.', items: [
    ['themeFade', 'Transição ao trocar de tema', 'Faz um fade suave quando o visitante troca entre escuro, AMOLED e claro. Desligue para a troca ser instantânea (o mais leve possível). Navegadores sem suporte sempre trocam na hora.'],
    ['bgGlow', 'Fundo com as cores do destaque', 'O fundo da página vira um degradê com as cores do jogo em destaque e muda junto com o rodízio. O visitante ganha um botão no grupo "Tema" para ligar ou desligar (fica salvo no navegador dele) e, na primeira visita, uma dica mostra onde ele está. Desligado aqui, o fundo e o botão somem do site.'],
    ['collapseControls', 'Botões recolhidos (layout e tema)', 'Os grupos de botões de layout dos cards e de tema mostram só a opção escolhida. Ao passar o mouse sobre eles, abrem as outras opções; alguns segundos depois de o mouse sair, recolhem de novo. Só no computador.', ['controls']],
    ['collapseSearch', 'Busca recolhida', 'A busca fica recolhida (só a lupa). Ao passar o mouse, abre; se o visitante clicar para escrever, continua aberta; se não, recolhe alguns segundos depois de o mouse sair. Só no computador.', ['search']],
    ['accentPicker', 'Seletor de cor de destaque', 'Mostra o botão para o visitante escolher a cor de destaque (fica salvo só no navegador dele).', ['accent']],
    ['glowSlider', 'Barra de intensidade do fundo', 'Dentro do seletor de cor, uma barra deixa o visitante aumentar o brilho do fundo em degradê (útil em telas muito largas, onde o efeito quase não aparece). 0% é a intensidade atual do site; 100% é o multiplicador definido abaixo. Precisa do seletor de cor e do fundo em degradê ligados.', { key: 'glowBoost', label: 'Intensidade em 100%: multiplicar por', unit: '× (1 a 10)', min: 1, max: 10, step: 0.5 }],
  ] },
  { title: 'Biblioteca e cards', text: 'A grade de jogos com nota.', items: [
    ['tags', 'Etiquetas pessoais', 'Mostra as etiquetas nos cards e na janela do jogo, e o filtro "Etiqueta". Desligar só esconde; as etiquetas continuam salvas.'],
    ['commentPreview', 'Prévia do comentário nos cards', 'Ao passar o mouse sobre um card, mostra um trecho do seu comentário sobre a capa (só no computador).'],
  ] },
  { title: 'Janela do jogo', text: 'O que aparece ao abrir um jogo.', items: [
    ['review', 'Resenha', 'Mostra o campo "Minha resenha" (texto longo, além do comentário curto). Desligar só esconde; o texto continua salvo.'],
    ['screenshots', 'Capturas de tela', 'Mostra a galeria de capturas de tela (vindas da própria Steam) na janela do jogo. Desligar só esconde; os endereços continuam salvos.'],
    ['requirements', 'Requisitos de sistema', 'Mostra os requisitos mínimos e recomendados de PC (quando a Steam informa). Desligar só esconde; os dados continuam salvos.'],
  ] },
  { title: 'Lista de desejos', text: 'Seção separada, com jogos que você ainda não jogou (sem nota).', items: [
    ['wishlist', 'Seção "Lista de desejos"', 'Mostra os jogos com status "Lista de desejos" numa seção própria, com o botão para a sua lista na Steam.'],
  ], wishlistUrl: true },
  { title: 'Estatísticas', text: 'A seção "Em números" e a faixa de resumo no topo da página.', master: 'stats', items: [
    ['stats', 'Seção de estatísticas inteira', 'Desligar esconde a seção e o link "Estatísticas" fica sem destino; os painéis abaixo deixam de aparecer.'],
    ['statsStrip', 'Faixa de resumo', 'Os números logo abaixo dos destaques: jogos, finalizados, nota média, 100%.'],
    ['statsStatus', 'Por status', 'Barras com a quantidade de jogos em cada status.'],
    ['statsGenres', 'Gêneros mais jogados', 'Os gêneros com mais jogos.'],
    ['statsTop', 'Cinco mais bem avaliados', 'Ranking das maiores notas.'],
    ['statsBands', 'Distribuição das notas', 'Quantos jogos há em cada faixa de nota.'],
    ['statsHours', 'Mais horas jogadas', 'Ranking por horas (só aparece se houver horas).'],
    ['statsDecades', 'Por década de lançamento', 'Quantos jogos de cada década.'],
    ['statsYears', 'Tempo e conclusões', 'Total de horas e jogos concluídos por ano, em barras.'],
    ['statsTimeline', 'Zerados por ano (linha do tempo)', 'Gráfico de colunas com os jogos concluídos em cada ano (precisa de data de conclusão).'],
  ] },
];

function downloadJson(name, data) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- páginas do site ----------
// A lista vem do próprio site (pages.json, gerado no build): uma página nova aparece aqui sozinha.
async function renderPagesTab(body) {
  await loadSettings();
  const data = await api('/api/admin/pages');
  const byId = new Map(data.pages.map((p) => [p.id, p]));
  // Ordem salva primeiro; páginas novas (ainda fora da ordem) no fim, de A a Z; páginas que não existem mais saem.
  const saved = (data.order || []).filter((id) => byId.has(id));
  const fresh = data.pages.filter((p) => !saved.includes(p.id)).sort((a, b) => a.label.localeCompare(b.label, 'pt-BR')).map((p) => p.id);
  let draft = [...saved, ...fresh];
  const list = h('div', { class: 'links' });

  const draw = () => {
    const rows = [
      h('div', { class: 'link link--fixed' },
        h('div', { class: 'link__move' }, h('span', { class: 'link__pos', title: 'A página inicial fica sempre em primeiro' }, '1')),
        h('span', { class: 'link__net' }, 'Biblioteca'),
        h('span', { class: 'hint' }, 'Página inicial · fixa, não pode ser movida')),
      ...draft.map((id, i) => {
        const p = byId.get(id);
        const isNew = fresh.includes(id) && !saved.includes(id);
        return h('div', { class: 'link', draggable: 'false', 'data-i': String(i) },
          h('div', { class: 'link__move' },
            h('button', { type: 'button', class: 'move', 'aria-label': `Subir ${p.label}`, title: 'Subir', disabled: i === 0, onclick: () => move(i, i - 1) }, '↑'),
            h('span', { class: 'link__pos', title: 'Arraste para reordenar', onpointerdown: (e) => { e.currentTarget.closest('.link').draggable = true; } }, String(i + 2)),
            h('button', { type: 'button', class: 'move', 'aria-label': `Descer ${p.label}`, title: 'Descer', disabled: i === draft.length - 1, onclick: () => move(i, i + 1) }, '↓')),
          h('span', { class: 'link__net' }, p.label),
          h('span', { class: 'hint' }, `${p.href}${isNew ? ' · nova (ainda sem posição salva)' : ''}`));
      }),
    ];
    list.replaceChildren(...rows);
  };
  const move = (from, to) => {
    if (to < 0 || to >= draft.length || from === to) return;
    draft.splice(to, 0, draft.splice(from, 1)[0]);
    draw();
    bar.mark();
    list.querySelectorAll('.link:not(.link--fixed)')[to]?.querySelector(from < to ? '.move:last-child' : '.move:first-child')?.focus();
  };
  let dragFrom = -1;
  list.addEventListener('dragstart', (e) => { dragFrom = Number(e.target.closest('.link')?.dataset.i ?? -1); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(dragFrom)); });
  list.addEventListener('dragover', (e) => { if (dragFrom >= 0) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; list.querySelectorAll('.link').forEach((l) => l.classList.toggle('is-over', l === e.target.closest('.link'))); } });
  list.addEventListener('drop', (e) => { e.preventDefault(); const to = Number(e.target.closest('.link')?.dataset.i ?? -1); const from = dragFrom; dragFrom = -1; if (to >= 0 && from >= 0) move(from, to); });
  list.addEventListener('dragend', () => { dragFrom = -1; list.querySelectorAll('.link').forEach((l) => { l.draggable = false; l.classList.remove('is-over'); }); });
  draw();

  const bar = saveBar('Salvar ordem', 'O menu só aparece no site quando existe pelo menos uma página secundária.', async () => {
    await saveSettings({ pageOrder: draft });
    toast('Ordem das páginas salva. Aparece no site em até 1 minuto.');
  });

  body.replaceChildren(
    h('section', { class: 'panel' },
      h('div', { class: 'panel__head' }, h('div', null, h('h2', null, 'Páginas do site'), h('span', { class: 'sub' }, 'Esta é a ordem do menu que abre ao clicar no nome "Poseidonkk", ao lado da logo. As páginas secundárias são encontradas sozinhas: basta existir um arquivo da página no site. A biblioteca é a página inicial e fica sempre em primeiro. Use as setas ou arraste pelo número.'))),
      data.problem && h('p', { class: 'form-error' }, data.problem),
      !data.pages.length && !data.problem && h('p', { class: 'empty' }, 'O site ainda não tem páginas secundárias. Quando uma for publicada, ela aparece aqui e o nome ao lado da logo vira um menu.'),
      list),
    bar,
  );
}

const FEATURE_DEFAULTS = { collapseDelays: { controls: 1.1, search: 2.5, accent: 0.8 }, glowBoost: 3 };

async function renderFeaturesTab(body) {
  await loadSettings();
  const draft = { ...state.settings.features };
  const delays = { ...FEATURE_DEFAULTS.collapseDelays, ...(state.settings.collapseDelays || {}) };
  const misc = { glowBoost: state.settings.glowBoost ?? FEATURE_DEFAULTS.glowBoost };
  const wish = { url: state.settings.wishlistUrl ?? '' };
  const total = FEATURE_GROUPS.reduce((n, g) => n + g.items.length, 0);

  const bar = saveBar('Salvar recursos', 'As mudanças só valem depois de salvar.', async () => {
    await saveSettings({ features: draft, wishlistUrl: wish.url, collapseDelays: { controls: Number(delays.controls), search: Number(delays.search), accent: Number(delays.accent) }, glowBoost: Number(misc.glowBoost) });
    toast('Recursos salvos. Aparecem no site em até 1 minuto.');
  });

  const wishInput = h('input', { class: 'input', type: 'url', inputmode: 'url', placeholder: 'https://store.steampowered.com/wishlist/id/seu-perfil/', value: wish.url, oninput: (e) => { wish.url = e.target.value; } });
  const summary = h('span', { class: 'sub', 'aria-live': 'polite' });
  const empty = h('p', { class: 'empty', hidden: true }, 'Nenhum recurso com esse nome.');
  const groups = []; // { sec, head, id, rows, count, g }
  const collapsed = () => { try { return new Set(JSON.parse(localStorage.getItem('pk-admin-collapsed') || '[]')); } catch { return new Set(); } };
  const toggle = (sec, head, id, silent = false) => {
    const closed = !sec.classList.contains('is-collapsed');
    sec.classList.toggle('is-collapsed', closed);
    head.setAttribute('aria-expanded', String(!closed));
    if (silent) return;
    const set = collapsed();
    closed ? set.add(id) : set.delete(id);
    try { localStorage.setItem('pk-admin-collapsed', JSON.stringify([...set])); } catch { /* modo privado */ }
  };
  const setAll = (close) => groups.forEach(({ sec, head, id }) => { if (sec.classList.contains('is-collapsed') !== close) toggle(sec, head, id); });
  const refresh = () => {
    let on = 0;
    for (const grp of groups) {
      const n = grp.g.items.filter(([key]) => draft[key] !== false).length;
      on += n;
      grp.count.textContent = `${n} de ${grp.g.items.length} ativos`;
      grp.count.classList.toggle('is-partial', n < grp.g.items.length);
      if (grp.g.master) grp.rows.forEach((r) => r.node.classList.toggle('is-off', draft[grp.g.master] === false && r.key !== grp.g.master));
    }
    summary.textContent = `${on} de ${total} recursos ativos${on < total ? ` · ${total - on} desligado${total - on === 1 ? '' : 's'}` : ''}`;
  };
  const group = (g) => {
    const rows = g.items.map(([key, title, text, spec]) => {
      const input = h('input', { type: 'checkbox', checked: draft[key] !== false, 'data-key': key, onchange: (e) => { draft[key] = e.target.checked; refresh(); } });
      const sw = h('label', { class: `switch${g.master && key !== g.master ? ' switch--sub' : ''}` }, input, h('span', { class: 'switch__ui', 'aria-hidden': 'true' }), h('span', { class: 'switch__txt' }, h('b', null, title), h('span', null, text)));
      const hay = norm(`${title} ${text}`);
      if (!spec) return { key, hay, input, node: sw };
      const fields = (Array.isArray(spec) ? spec : [spec]).map((f) => (typeof f === 'string' ? { obj: delays, key: f, label: 'Fica aberto depois que o mouse sai:', unit: 'segundos', min: 0.2, max: 30, step: 0.1 } : { obj: misc, ...f }));
      const inputs = fields.map((f) => h('label', { class: 'delay' }, h('span', null, f.label), h('input', { class: 'input input--num', type: 'number', min: String(f.min), max: String(f.max), step: String(f.step), inputmode: 'decimal', 'aria-label': `${f.label} ${title}`, 'data-num': `${f.obj === delays ? 'd' : 'm'}:${f.key}`, value: String(f.obj[f.key]), oninput: (e) => { f.obj[f.key] = e.target.value; } }), h('span', null, f.unit)));
      return { key, hay, input, node: h('div', { class: 'switchrow' }, sw, ...inputs) };
    });
    const id = `fg-${g.title}`;
    const sec = h('section', { class: 'panel fgroup' });
    const count = h('span', { class: 'fgroup__count' });
    const head = h('button', { type: 'button', class: 'fgroup__head', 'aria-expanded': 'true', onclick: () => toggle(sec, head, id) },
      h('div', null, h('h2', null, g.title), h('span', { class: 'sub' }, g.text)),
      count,
      h('span', { class: 'fgroup__chev', 'aria-hidden': 'true' }));
    sec.append(head);
    sec.append(h('div', { class: 'fgroup__body' },
      h('div', { class: 'switches' }, rows.map((r) => r.node)),
      g.wishlistUrl && h('div', { class: 'f' },
        h('label', { class: 'legend' }, h('span', null, 'Endereço da sua lista de desejos na Steam')),
        wishInput,
        h('p', { class: 'hint' }, 'O botão "Ver na Steam" leva para este link, para quem quiser presentear. Deixe vazio para não mostrar o botão.'))));
    groups.push({ sec, head, id, rows, count, g });
    if (collapsed().has(id)) toggle(sec, head, id, true);
    return sec;
  };

  // Busca: mostra só os recursos que combinam (e abre os grupos enquanto houver texto).
  const search = h('input', { class: 'input', type: 'search', placeholder: 'Buscar recurso…', 'aria-label': 'Buscar recurso', oninput: () => {
    const q = norm(search.value.trim());
    let any = false;
    for (const grp of groups) {
      let hit = 0;
      for (const r of grp.rows) { const show = !q || r.hay.includes(q) || norm(grp.g.title).includes(q); r.node.hidden = !show; if (show) hit++; }
      grp.sec.hidden = hit === 0;
      grp.sec.classList.toggle('is-searching', !!q);
      if (hit) any = true;
    }
    empty.hidden = any;
  } });

  const restore = h('button', { type: 'button', class: 'btn btn--quiet btn--sm', onclick: async () => {
    if (!(await confirmDialog('Restaurar padrões?', 'Liga todos os recursos e volta os tempos e a intensidade do fundo ao valor original. O endereço da lista de desejos não muda. Nada é salvo até você clicar em "Salvar recursos".', 'Restaurar'))) return;
    for (const grp of groups) for (const r of grp.rows) { draft[r.key] = true; r.input.checked = true; }
    Object.assign(delays, FEATURE_DEFAULTS.collapseDelays); misc.glowBoost = FEATURE_DEFAULTS.glowBoost;
    body.querySelectorAll('[data-num]').forEach((el) => { const [o, k] = el.dataset.num.split(':'); el.value = String((o === 'd' ? delays : misc)[k]); });
    refresh();
    bar.mark();
  } }, 'Restaurar padrões');

  const secs = FEATURE_GROUPS.map(group);
  refresh();
  body.replaceChildren(
    h('div', { class: 'fgroups' },
      h('div', { class: 'ftools' },
        h('div', { class: 'ftools__find' }, search, summary),
        h('div', { class: 'row row--tools' },
          h('button', { type: 'button', class: 'btn btn--quiet btn--sm', onclick: () => setAll(true) }, 'Recolher tudo'),
          h('button', { type: 'button', class: 'btn btn--quiet btn--sm', onclick: () => setAll(false) }, 'Expandir tudo'),
          restore)),
      secs, empty, bar),
  );
  for (const t of ['input', 'change']) body.addEventListener(t, (e) => { if (e.target !== search) bar.mark(); });
}

// Sincroniza as horas jogadas (usado pelo botão da aba Jogos e pelo da aba Steam).
async function syncHours(btn, msg) {
  btn.disabled = true;
  if (msg) msg.textContent = 'Sincronizando…';
  try {
    const r = await api('/api/steam/sync-hours', { method: 'POST' });
    if (!r.configured) {
      toast('Falta configurar STEAM_API_KEY e STEAM_ID no Worker (veja o tutorial).', true);
      if (msg) msg.textContent = 'Falta configurar STEAM_API_KEY e STEAM_ID no Worker.';
    } else {
      const text = `${r.updated} atualizado(s) de ${r.checked} jogo(s) com sincronização automática.`;
      state.lastSync = { at: new Date(), text };
      toast(`Horas sincronizadas: ${text}`);
      if (msg) msg.textContent = `Última sincronização às ${state.lastSync.at.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}: ${text}`;
    }
    await loadGames();
    renderList();
    if (state.selectedId && !state.dirty) renderEditor(state.games.find((g) => g.id === state.selectedId) || null);
  } catch (err) {
    toast(err.message, true);
    if (msg) msg.textContent = err.message;
  } finally {
    btn.disabled = false;
  }
}

// ---------- conta Steam ----------
async function renderSteamTab(body) {
  const [st] = await Promise.all([api('/api/admin/steam'), state.games.length ? null : loadGames().catch(() => {})]);
  const input = h('input', { class: 'input', type: 'text', placeholder: 'https://steamcommunity.com/id/seu-nome', 'aria-label': 'Link do seu perfil da Steam', autocomplete: 'off', spellcheck: 'false' });
  const msg = h('p', { class: 'hint', role: 'status' });

  const send = async (profile, okText) => {
    msg.textContent = '';
    try {
      state.steam = await api('/api/admin/steam', { method: 'PUT', body: { profile } });
      toast(okText);
      await renderSteamTab(body);
    } catch (err) {
      msg.textContent = err.message;
      toast(err.message, true);
    }
  };

  const linked = st.steamId
    ? h('div', { class: 'steamacc' },
        st.avatar && h('img', { class: 'steamacc__avatar', src: st.avatar, alt: '', referrerpolicy: 'no-referrer' }),
        h('div', null,
          h('b', null, st.name || 'Conta vinculada'),
          h('span', { class: 'sub' }, `SteamID ${st.steamId} · ${st.source === 'panel' ? 'vinculada pelo painel' : 'vem do arquivo de configuração (STEAM_ID)'}`)))
    : h('p', { class: 'empty' }, 'Nenhuma conta vinculada ainda.');

  // Checklist: o que falta para a sincronização de horas funcionar.
  const check = (ok, title, detail) => h('li', { class: `check-i${ok === true ? ' is-ok' : ok === false ? ' is-bad' : ' is-unk'}` },
    h('span', { class: 'check-i__ico', 'aria-hidden': 'true' }, ok === true ? '✓' : ok === false ? '!' : '?'), h('div', null, h('b', null, title), h('span', null, detail)));
  const withId = state.games.filter((g) => g.steam_app_id).length;
  const auto = state.games.filter((g) => g.hours_source === 'steam').length;
  const checklist = h('ul', { class: 'checklist' },
    check(st.hasKey, 'Chave da Steam no Worker', st.hasKey ? 'STEAM_API_KEY configurada.' : 'Falta configurar STEAM_API_KEY no Worker (veja o tutorial). Sem ela a sincronização de horas não funciona.'),
    check(!!st.steamId, 'Conta vinculada', st.steamId ? 'Pronto.' : 'Cole o link do seu perfil abaixo.'),
    check(st.steamId && st.hasKey ? (st.visible === true ? true : st.visible === false ? false : null) : null, 'Perfil público', st.visible === false ? 'A Steam só libera a biblioteca e as horas se o perfil e "Detalhes dos jogos" estiverem públicos.' : st.visible === true ? 'Público. Confira também se "Detalhes dos jogos" está público.' : 'Vincule a conta e configure a chave para verificar.'),
    check(auto > 0 ? true : null, 'Jogos com horas automáticas', `${auto} de ${state.games.length} jogos usam as horas da Steam (${withId} têm Steam App ID). Ligue "Atualizar as horas pela Steam" no painel do jogo.`));

  const syncMsg = h('p', { class: 'hint', role: 'status' }, state.lastSync ? `Última sincronização às ${state.lastSync.at.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}: ${state.lastSync.text}` : '');
  const syncBtn = h('button', { type: 'button', class: 'btn', onclick: () => syncHours(syncBtn, syncMsg) }, 'Sincronizar horas agora');
  const reqMsg = h('p', { class: 'hint', role: 'status' });
  const reqBtn = h('button', { type: 'button', class: 'btn btn--quiet', onclick: async () => {
    reqBtn.disabled = true;
    reqMsg.textContent = 'Buscando na Steam…';
    try {
      const r = await api('/api/steam/sync-requirements', { method: 'POST' });
      reqMsg.textContent = r.checked === 0
        ? 'Todos os jogos com Steam App ID já foram verificados.'
        : `${r.checked} verificados, ${r.found} com requisitos publicados.${r.remaining ? ` Faltam ${r.remaining}: clique de novo.` : ' Pronto.'}`;
    } catch (err) {
      reqMsg.textContent = err.message;
    } finally {
      reqBtn.disabled = false;
    }
  } }, 'Buscar requisitos e capturas dos jogos');

  // Atualização em lote: jogos de desejo costumam ser cadastrados antes do lançamento, sem data e sem requisitos.
  const scope = h('select', { class: 'input', 'aria-label': 'Quais jogos atualizar' },
    h('option', { value: 'pending' }, 'Sem data de lançamento ou da lista de desejos'),
    h('option', { value: 'wishlist' }, 'Só a lista de desejos'),
    h('option', { value: 'all' }, 'Todos com Steam App ID'));
  const refMsg = h('p', { class: 'hint', role: 'status', 'aria-live': 'polite' });
  let stop = false;
  const refBtn = h('button', { type: 'button', class: 'btn', onclick: async () => {
    const pick = { pending: (g) => g.status === 'wishlist' || !g.release_date, wishlist: (g) => g.status === 'wishlist', all: () => true }[scope.value];
    const list = state.games.filter((g) => g.steam_app_id && pick(g));
    if (!list.length) { refMsg.textContent = 'Nenhum jogo nesse grupo.'; return; }
    if (refBtn.dataset.running) { stop = true; refBtn.textContent = 'Parando…'; return; }
    refBtn.dataset.running = '1'; stop = false; refBtn.textContent = 'Parar';
    let done = 0, changed = 0, failed = 0;
    for (const g of list) {
      if (stop) break;
      refMsg.textContent = `Atualizando ${done + 1} de ${list.length}: ${g.name}…`;
      try { const r = await api(`/api/games/${g.id}/refresh`, { method: 'POST' }); if (r.changed.length) changed++; } catch { failed++; }
      done++;
    }
    delete refBtn.dataset.running; refBtn.textContent = 'Atualizar dados agora';
    refMsg.textContent = `${stop ? 'Parou' : 'Pronto'}: ${done} verificados, ${changed} com dados novos${failed ? `, ${failed} não responderam (tente de novo)` : ''}.`;
    await loadGames().catch(() => {});
  } }, 'Atualizar dados agora');

  body.replaceChildren(
    h('section', { class: 'panel' },
      h('div', { class: 'panel__head' }, h('div', null, h('h2', null, 'Atualizar dados dos jogos'), h('span', { class: 'sub' }, 'Busca na Steam lançamento, equipe, imagens e requisitos. Não mexe em nota, comentário, status nem horas. Ao tirar um jogo da lista de desejos, isso já acontece sozinho.'))),
      h('div', { class: 'row row--req' }, scope, refBtn), refMsg),
    h('section', { class: 'panel' },
      h('div', { class: 'panel__head' }, h('div', null, h('h2', null, 'Conta Steam'), h('span', { class: 'sub' }, 'Usada para sincronizar as horas jogadas.'))),
      linked,
      checklist,
      h('div', { class: 'row' }, input,
        h('button', { type: 'button', class: 'btn', onclick: () => send(input.value, 'Conta Steam vinculada.') }, 'Vincular')),
      msg,
      h('div', { class: 'actions' },
        h('span', { class: 'hint' }, 'Cole o link do perfil, o nome do perfil ou o SteamID. "Entrar com a Steam" só confirma que a conta é sua e pega o ID; não dá acesso a dados privados.'),
        h('div', { class: 'row' },
          h('a', { class: 'btn btn--quiet', href: '/api/admin/steam/login' }, 'Entrar com a Steam'),
          st.source === 'panel' && h('button', { type: 'button', class: 'btn btn--quiet btn--ghost-danger', onclick: () => send('', 'Conta desvinculada.') }, 'Desvincular')))),
    h('section', { class: 'panel' },
      h('div', { class: 'panel__head' }, h('div', null, h('h2', null, 'Sincronização'), h('span', { class: 'sub' }, 'Traz as horas jogadas da Steam para os jogos marcados com horas automáticas.'))),
      h('div', { class: 'row row--req' }, syncBtn), syncMsg),
    h('section', { class: 'panel' },
      h('div', { class: 'panel__head' }, h('div', null, h('h2', null, 'Requisitos de sistema e capturas de tela'), h('span', { class: 'sub' }, 'Busca na Steam o que ainda falta nos jogos já cadastrados (em lotes de 20; clique de novo enquanto houver restantes).'))),
      h('div', { class: 'row row--req' }, reqBtn), reqMsg),
  );
}

const SITE_URL = 'https://poseidonkk.github.io/poseidonkk/'; // endereço público do site (usado no link "não contar minhas visitas")

async function renderVisitsTab(body) {
  const days = state.range || 30;
  const v = await api(`/api/admin/visits?days=${days}`);
  const max = Math.max(1, ...v.series.map((d) => d.views));
  const fmtDay = (iso) => iso.slice(8, 10) + '/' + iso.slice(5, 7);
  const tile = (label, d, extra) => h('div', { class: 'tile' }, h('span', null, label), h('b', null, String(d.views)), h('small', null, `${d.uniques} ${d.uniques === 1 ? 'visitante' : 'visitantes'}`), extra);
  // Comparação com o período anterior do mesmo tamanho.
  const delta = v.prev.views === 0 ? (v.period.views > 0 ? { text: 'novo', cls: 'is-up' } : null)
    : (() => { const pct = Math.round(((v.period.views - v.prev.views) / v.prev.views) * 100); return { text: `${pct > 0 ? '+' : pct < 0 ? '−' : ''}${Math.abs(pct)}% vs. período anterior`, cls: pct > 0 ? 'is-up' : pct < 0 ? 'is-down' : '' }; })();
  const range = h('div', { class: 'subnav subnav--sm', role: 'group', 'aria-label': 'Período' },
    [[7, '7 dias'], [30, '30 dias'], [90, '90 dias']].map(([n, label]) =>
      h('button', { type: 'button', class: 'subnav__btn', 'aria-pressed': String(n === days), onclick: () => { state.range = n; renderVisitsTab(body); } }, label)));
  const link = `${SITE_URL}?naocontar`;
  const mid = v.series[Math.floor(v.series.length / 2)];
  body.replaceChildren(
    h('section', { class: 'panel' },
      h('div', { class: 'panel__head' }, h('div', null, h('h2', null, 'Visitas ao site'), h('span', { class: 'sub' }, 'Contagem simples e anônima, sem cookies. Guarda só números por dia.')), range),
      h('div', { class: 'tiles' },
        tile('Hoje', v.today), tile('Últimos 7 dias', v.last7), tile('Últimos 30 dias', v.last30),
        tile(`Neste período (${days} dias)`, v.period, delta && h('small', { class: `delta ${delta.cls}` }, delta.text)),
        v.best && h('div', { class: 'tile' }, h('span', null, 'Melhor dia do período'), h('b', null, String(v.best.views)), h('small', null, fmtDay(v.best.day))),
        tile('Desde o início', v.total)),
      h('div', { class: 'chartwrap' }, h('span', { class: 'chart__max', 'aria-hidden': 'true' }, `máx. ${max}`), h('div', { class: `chart${days > 30 ? ' chart--dense' : ''}`, role: 'img', 'aria-label': `Visitas por dia nos últimos ${days} dias` },
        v.series.map((d) => h('div', { class: 'chart__col', title: `${fmtDay(d.day)}: ${d.views} visita(s), ${d.uniques} visitante(s)` },
          h('span', { class: 'chart__bar', style: `height:${Math.max(d.views ? 4 : 1, (d.views / max) * 100)}%` }))))),
      h('div', { class: 'chart__axis' }, h('span', null, fmtDay(v.series[0].day)), h('span', null, fmtDay(mid.day)), h('span', null, 'Hoje')),
      h('p', { class: 'hint' }, '"Visitas" conta cada vez que alguém abre o site (uma por sessão do navegador). "Visitantes" conta cada navegador uma vez por dia.')),
    h('section', { class: 'panel' },
      h('div', { class: 'panel__head' }, h('div', null, h('h2', null, 'Não contar as minhas visitas'), h('span', { class: 'sub' }, 'Abra este link uma vez em cada navegador ou aparelho seu. Ele fica marcado e deixa de contar.'))),
      h('div', { class: 'row row--req' },
        h('a', { class: 'btn btn--quiet', href: link, target: '_blank', rel: 'noopener' }, 'Abrir o site sem contar'),
        h('code', { class: 'code' }, link)),
      h('p', { class: 'hint' }, 'Para voltar a contar neste navegador, abra o site com ?contar no final do endereço. O link só afeta o navegador onde foi aberto.')),
  );
}

// ---------- backup ----------
async function renderBackupTab(body) {
  const bkMsg = h('p', { class: 'hint', role: 'status' });
  let last = null;
  try { last = localStorage.getItem('pk-last-backup'); } catch { /* modo privado */ }
  const days = last ? Math.floor((Date.now() - new Date(last).getTime()) / 86400000) : null;
  const when = h('p', { class: `notice${days == null || days > 30 ? '' : ' notice--ok'}` },
    days == null ? 'Nenhum backup baixado por este navegador ainda. Baixe um agora e guarde o arquivo em outro lugar.'
      : days === 0 ? 'Último backup baixado por este navegador: hoje.'
      : `Último backup baixado por este navegador: há ${days} dia${days === 1 ? '' : 's'}${days > 30 ? '. Faz tempo: vale baixar outro.' : '.'}`);
  const exportBtn = h('button', { type: 'button', class: 'btn', onclick: async () => {
    exportBtn.disabled = true;
    bkMsg.textContent = 'Gerando backup…';
    try {
      const data = await api('/api/admin/export');
      downloadJson(`poseidonkk-backup-${new Date().toISOString().slice(0, 10)}.json`, data);
      try { localStorage.setItem('pk-last-backup', new Date().toISOString()); } catch { /* modo privado */ }
      document.querySelectorAll('.tabdot').forEach((d) => d.remove());
      bkMsg.textContent = `Backup baixado: ${data.games.length} jogos, redes sociais e recursos.`;
    } catch (err) {
      bkMsg.textContent = err.message;
    } finally {
      exportBtn.disabled = false;
    }
  } }, 'Baixar backup');
  const restoreSettings = h('input', { type: 'checkbox' });
  const file = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: async () => {
    const f = file.files[0];
    file.value = '';
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!Array.isArray(data.games)) throw new Error('Este arquivo não parece um backup do Poseidonkk.');
      const ok = await confirmDialog('Importar backup?', `O arquivo tem ${data.games.length} jogos. Jogos que já existem (mesmo Steam App ID ou mesmo nome) serão atualizados com os dados do arquivo; os outros serão adicionados. Nada é apagado.`, 'Importar');
      if (!ok) return;
      bkMsg.textContent = 'Importando…';
      const r = await api('/api/admin/import', { method: 'POST', body: { ...data, restore_settings: restoreSettings.checked } });
      await loadGames();
      bkMsg.textContent = `Pronto: ${r.created} adicionados, ${r.updated} atualizados${r.failed.length ? `, ${r.failed.length} com problema (${r.failed.slice(0, 3).map((x) => `${x.name}: ${x.error}`).join('; ')})` : ''}${r.settings ? '. Redes e recursos restaurados.' : '.'}`;
    } catch (err) {
      bkMsg.textContent = err.message;
    }
  } });
  const importBtn = h('button', { type: 'button', class: 'btn btn--quiet', onclick: () => file.click() }, 'Importar backup…');
  body.replaceChildren(
    h('section', { class: 'panel' },
      h('div', { class: 'panel__head' }, h('div', null, h('h2', null, 'Backup do catálogo'), h('span', { class: 'sub' }, 'O arquivo guarda todos os jogos (com nota, comentário e resenha), as redes sociais e os recursos. Guarde uma cópia de vez em quando.'))),
      when,
      h('div', { class: 'row row--req' }, exportBtn),
      h('div', { class: 'f' }, h('span', { class: 'legend' }, h('span', null, 'Restaurar de um arquivo')),
        h('label', { class: 'check' }, restoreSettings, 'Ao importar, restaurar também redes sociais e recursos do arquivo'),
        h('div', { class: 'row row--req' }, importBtn, file)),
      bkMsg),
  );
}

async function renderDashboard() {
  $('#user').hidden = false;
  $('#who').textContent = `@${state.user}`;
  $('#app').replaceChildren(h('nav', { class: 'tabs', id: 'tabs', 'aria-label': 'Seções do painel' }), h('div', { id: 'tabbody' }));
  await showTab(state.tab);
}

async function start() {
  $('#logout').addEventListener('click', async () => {
    try { await api('/api/auth/logout', { method: 'POST' }); } catch { /* já saiu */ }
    state.user = null;
    history.replaceState(null, '', location.pathname);
    renderLogin();
  });
  try {
    const me = await fetch('/api/auth/me', { credentials: 'same-origin' }).then((r) => r.json());
    if (me.authenticated) {
      state.user = me.login;
      const steamResult = new URLSearchParams(location.search).get('steam');
      const [hTab, hSub] = location.hash.slice(1).split('/');
      const [legacyTab, legacySub] = LEGACY[hTab] || [];
      const fromHash = legacyTab || hTab;
      if (TABS.some(([id]) => id === fromHash)) state.tab = fromHash;
      const wantSub = legacySub || hSub;
      if (SUBS[fromHash]?.some(([id]) => id === wantSub)) state.sub[fromHash] = wantSub;
      history.replaceState(null, '', location.pathname);
      if (steamResult) state.tab = 'steam';
      await renderDashboard();
      if (steamResult === 'ok') toast('Conta Steam vinculada.');
      if (steamResult === 'erro') toast('Não consegui confirmar a conta na Steam. Tente de novo.', true);
    } else {
      renderLogin();
    }
  } catch {
    $('#app').replaceChildren(h('p', { class: 'loading' }, 'Não consegui falar com o servidor. Recarregue a página.'));
  }
}

start();
