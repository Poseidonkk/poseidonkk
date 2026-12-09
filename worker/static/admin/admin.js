// Painel administrativo do Poseidonkk.
// Fluxo: digitar o nome do jogo → escolher na lista da Steam → conferir os dados → dar nota → salvar.

const $ = (sel) => document.querySelector(sel);

function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const state = { dirty: false, user: null, games: [], selectedId: null, filter: '', statusFilter: '', order: 'alpha', tab: 'games', settings: null };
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

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function renderList() {
  const box = $('#list');
  const q = norm(state.filter);
  const items = state.games
    .filter((g) => !q || norm(g.name).includes(q))
    .filter((g) => !state.statusFilter || g.status === state.statusFilter)
    .sort(state.order === 'added'
      ? (a, b) => b.id - a.id // adicionados por último primeiro
      : (a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base', numeric: true }) || a.id - b.id);
  const filtered = items.length !== state.games.length;
  $('#count').textContent = filtered ? `${items.length} de ${state.games.length} jogos` : `${state.games.length} ${state.games.length === 1 ? 'jogo' : 'jogos'}`;
  if (!items.length) {
    box.replaceChildren(h('p', { class: 'empty' }, state.games.length ? 'Nada encontrado.' : 'Nenhum jogo ainda. Use "Novo jogo".'));
    return;
  }
  box.replaceChildren(
    ...items.map((g) =>
      h('button', { type: 'button', class: 'item', 'aria-current': String(g.id === state.selectedId), onclick: () => select(g.id) },
        h('span', { class: 'item__img' }, (g.cover_image || g.header_image) && h('img', { src: g.cover_image || g.header_image, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' })),
        h('span', { class: 'item__txt' },
          h('span', { class: 'item__name' }, g.name),
          h('span', { class: 'item__meta' }, [STATUS[g.status], g.rating != null && `nota ${String(g.rating).replace('.', ',')}`].filter(Boolean).join(' · '))),
        g.is_featured && h('span', { class: 'mark', title: 'Destaque principal' }, '★ destaque'),
        !g.is_featured && g.is_favorite && h('span', { class: 'mark', title: 'Favorito' }, '♥'),
      ),
    ),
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

async function select(id) {
  if (id !== state.selectedId && !(await leaveOk())) return;
  state.selectedId = id;
  renderList();
  renderEditor(state.games.find((g) => g.id === id) || null);
  if (matchMedia('(max-width: 980px)').matches) $('#editor').scrollIntoView({ behavior: 'smooth', block: 'start' }); // celular: o editor fica abaixo da lista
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
  const markDirty = () => { state.dirty = true; dirtyTag.hidden = false; };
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

  const formEl = h('form', { class: 'form', novalidate: true },
    field('Nome', q.name, { cls: 'f--6' }),
    field('Lançamento', q.release_date, { cls: 'f--3', optional: true }),
    field('Steam App ID', q.steam_app_id, { cls: 'f--3', optional: true }),
    field('Desenvolvedora', q.developer, { cls: 'f--6', optional: true }),
    field('Publicadora', q.publisher, { cls: 'f--6', optional: true }),
    field('Gêneros', q.genres, { hint: 'Separe por vírgula.', optional: true }),
    field('Etiquetas', q.tags, { hint: 'Suas marcas pessoais, separadas por vírgula (até 12). Aparecem nos cards e viram um filtro no site.', optional: true }),
    suggestions.length > 0 && h('div', { class: 'row row--chips' }, suggestions),
    field('Descrição', q.description, { optional: true }),
    h('div', { class: 'f' }, q.shotsNote),

    h('div', { class: 'f' },
      h('span', { class: 'legend' }, h('span', null, 'Imagens')),
      h('div', { class: 'imgs' }, coverPreview,
        h('div', { class: 'f' },
          field('Capa vertical (cards)', q.cover_image),
          field('Imagem horizontal (lista e destaque)', q.header_image)))),
    field('Link da Steam', q.steam_url, { optional: true }),

    h('fieldset', { class: 'f f--6' }, h('legend', { class: 'legend' }, 'Status'), h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Status' }, q.statusInputs),
      g.status === 'wishlist' && h('div', { class: 'row row--move' },
        h('span', { class: 'hint' }, 'Começou a jogar? Mude o status e dê a nota:'),
        ...[['backlog', 'Na fila'], ['playing', 'Em andamento']].map(([v, label]) =>
          h('button', { type: 'button', class: 'btn btn--quiet btn--sm', onclick: () => { q.statusInputs.forEach((l) => { const i = l.querySelector('input'); i.checked = i.value === v; }); q.rating.focus(); toast(`Status: ${label}. Salve para aplicar.`); } }, `Mover para "${label}"`)))),
    field('Nota (0 a 10)', q.rating, { cls: 'f--3', optional: true }),
    h('div', { class: 'f f--3' }, h('span', { class: 'legend' }, 'Marcas'),
      h('label', { class: 'check' }, q.is_favorite, 'Favorito'),
      h('label', { class: 'check' }, q.completed_100, '100% concluído')),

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

    errorBox,
    h('div', { class: 'actions actions--sticky' },
      editing
        ? h('button', { type: 'button', class: 'btn btn--ghost-danger', onclick: () => remove(game) }, 'Excluir jogo')
        : h('span', { class: 'sub' }, 'Nada é publicado até você salvar.'),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'btn btn--quiet', onclick: async () => { if (!(await leaveOk())) return; state.selectedId = null; renderList(); renderEditor(null); toast('Formulário limpo.'); } }, editing ? 'Novo jogo' : 'Limpar'),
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
      await loadGames();
      if (editing) {
        state.selectedId = saved.id;
        renderList();
        renderEditor(state.games.find((x) => x.id === saved.id));
        toast('Alterações salvas.');
      } else {
        // Jogo novo salvo: o formulário volta em branco, pronto para a próxima adição.
        state.selectedId = null;
        renderList();
        renderEditor(null);
        toast(`"${saved.name}" adicionado à biblioteca.`);
        $('#editor').scrollIntoView({ block: 'start' });
      }
    } catch (err) {
      errorBox.textContent = err.message;
      errorBox.hidden = false;
      errorBox.scrollIntoView({ block: 'nearest' });
    } finally {
      saveBtn.disabled = false;
    }
  });

  $('#editor').replaceChildren(
    steamSearchBox(editing),
    h('div', { class: 'panel__head' }, h('h2', null, editing ? `Editando: ${g.name}` : 'Dados do jogo'), dirtyTag),
    formEl,
  );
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
    await loadGames();
    state.selectedId = null;
    renderList();
    renderEditor(null);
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
    editing && h('p', { class: 'hint' }, 'Substitui nome, imagens, descrição e gêneros. Sua nota, comentário e marcas não mudam.'));
}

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
    document.querySelector('.form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) {
    status.textContent = err.message;
  }
}

// ---------- tela principal ----------
async function syncHours() {
  const btn = $('#sync');
  btn.disabled = true;
  try {
    const r = await api('/api/steam/sync-hours', { method: 'POST' });
    if (!r.configured) toast('Falta configurar STEAM_API_KEY e STEAM_ID no Worker (veja o tutorial).', true);
    else toast(`Horas sincronizadas: ${r.updated} atualizado(s) de ${r.checked} jogo(s) com sincronização automática.`);
    await loadGames();
    renderList();
    if (state.selectedId) renderEditor(state.games.find((g) => g.id === state.selectedId) || null);
  } catch (err) {
    toast(err.message, true);
  } finally {
    btn.disabled = false;
  }
}

const TABS = [
  ['games', 'Jogos'],
  ['socials', 'Redes sociais'],
  ['pages', 'Páginas'],
  ['features', 'Recursos'],
  ['steam', 'Steam'],
  ['visits', 'Visitas'],
];

function renderTabs() {
  $('#tabs').replaceChildren(
    ...TABS.map(([id, label]) =>
      h('button', { type: 'button', class: 'tabs__btn', 'aria-current': String(state.tab === id), onclick: async () => { if (id !== state.tab && !(await leaveOk())) return; showTab(id); } }, label)),
  );
  $('#tabs .tabs__btn[aria-current="true"]')?.scrollIntoView({ inline: 'center', block: 'nearest' }); // celular: a aba atual não fica escondida na rolagem
}

async function showTab(id) {
  state.tab = id;
  history.replaceState(null, '', `${location.pathname}#${id}`); // recarregar a página volta para a mesma aba
  renderTabs();
  const body = $('#tabbody');
  body.replaceChildren(h('p', { class: 'loading' }, 'Carregando…'));
  try {
    if (id === 'games') await renderGamesTab(body);
    else if (id === 'socials') await renderSocialsTab(body);
    else if (id === 'pages') await renderPagesTab(body);
    else if (id === 'features') await renderFeaturesTab(body);
    else if (id === 'steam') await renderSteamTab(body);
    else await renderVisitsTab(body);
  } catch (err) {
    body.replaceChildren(h('p', { class: 'form-error' }, err.message));
  }
}

async function renderGamesTab(body) {
  body.replaceChildren(
    h('div', { class: 'layout' },
      h('section', { class: 'panel', 'aria-labelledby': 'libH' },
        h('div', { class: 'panel__head' },
          h('div', null, h('h2', { id: 'libH' }, 'Biblioteca'), h('span', { class: 'sub', id: 'count' })),
          h('button', { type: 'button', class: 'btn', onclick: async () => { if (!(await leaveOk())) return; state.selectedId = null; renderList(); renderEditor(null); $('#steam-q')?.focus(); } }, 'Novo jogo')),
        h('input', { class: 'input', type: 'search', placeholder: 'Filtrar por nome', 'aria-label': 'Filtrar por nome', value: state.filter, oninput: (e) => { state.filter = e.target.value; renderList(); } }),
        h('div', { class: 'filters' },
          h('select', { class: 'select', 'aria-label': 'Filtrar por status', onchange: (e) => { state.statusFilter = e.target.value; renderList(); } },
            h('option', { value: '', selected: !state.statusFilter }, 'Status: todos'),
            Object.entries(STATUS).map(([v, label]) => h('option', { value: v, selected: state.statusFilter === v }, label))),
          h('select', { class: 'select', 'aria-label': 'Ordenar a lista', onchange: (e) => { state.order = e.target.value; renderList(); } },
            h('option', { value: 'alpha', selected: state.order === 'alpha' }, 'Ordem alfabética'),
            h('option', { value: 'added', selected: state.order === 'added' }, 'Últimos adicionados'))),
        h('div', { class: 'list', id: 'list' }),
        h('button', { type: 'button', class: 'btn btn--quiet', id: 'sync', onclick: syncHours }, 'Sincronizar horas com a Steam')),
      h('section', { class: 'panel', id: 'editor', 'aria-label': 'Editor de jogo' }),
    ),
  );
  try {
    await loadGames();
  } catch (err) {
    toast(err.message, true);
  }
  renderList();
  renderEditor(state.games.find((g) => g.id === state.selectedId) || null);
  if (!state.selectedId) $('#steam-q')?.focus();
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

async function renderSocialsTab(body) {
  await loadSettings();
  // A ordem da lista é a ordem dos ícones no site.
  let draft = clone(state.settings.socials);
  const list = h('div', { class: 'links' });
  const picker = h('select', { class: 'select', 'aria-label': 'Rede social a adicionar' },
    Object.entries(NETWORK_LABELS).map(([k, v]) => h('option', { value: k }, v)));

  const draw = () => {
    if (!draft.length) {
      list.replaceChildren(h('p', { class: 'empty' }, 'Nenhum link ainda. Escolha uma rede acima e clique em "Adicionar". Os ícones só aparecem no site depois que houver um link aqui.'));
      return;
    }
    list.replaceChildren(
      ...draft.map((item, i) =>
        h('div', { class: 'link', draggable: 'false', 'data-i': String(i) },
          h('div', { class: 'link__move' },
            h('button', { type: 'button', class: 'move', 'aria-label': `Subir ${NETWORK_LABELS[item.network]}`, title: 'Subir', disabled: i === 0, onclick: () => move(i, i - 1) }, '↑'),
            h('span', { class: 'link__pos', title: 'Arraste para reordenar', onpointerdown: (e) => { e.currentTarget.closest('.link').draggable = true; } }, String(i + 1)),
            h('button', { type: 'button', class: 'move', 'aria-label': `Descer ${NETWORK_LABELS[item.network]}`, title: 'Descer', disabled: i === draft.length - 1, onclick: () => move(i, i + 1) }, '↓')),
          h('span', { class: 'link__net' }, NETWORK_LABELS[item.network] || item.network),
          h('input', { class: 'input', type: item.network === 'email' ? 'text' : 'url', inputmode: item.network === 'email' ? 'email' : 'url', placeholder: item.network === 'email' ? 'contato@exemplo.com' : 'https://…', 'aria-label': `Endereço (${NETWORK_LABELS[item.network]})`, value: item.network === 'email' ? String(item.url || '').replace(/^mailto:/i, '') : item.url, oninput: (e) => { item.url = e.target.value; } }),
          h('input', { class: 'input', type: 'text', maxlength: 40, placeholder: 'Nome (opcional), ex.: Canal de cortes', 'aria-label': 'Nome do link', value: item.label || '', oninput: (e) => { item.label = e.target.value; } }),
          h('button', { type: 'button', class: 'btn btn--quiet btn--ghost-danger', 'aria-label': `Remover ${NETWORK_LABELS[item.network]}`, onclick: () => { draft.splice(i, 1); draw(); } }, 'Remover'))),
    );
  };
  const move = (from, to) => {
    if (to < 0 || to >= draft.length || from === to) return;
    draft.splice(to, 0, draft.splice(from, 1)[0]);
    draw();
    list.querySelectorAll('.link')[to]?.querySelector(from < to ? '.move:last-child' : '.move:first-child')?.focus();
  };
  // Arrastar e soltar (mouse): pega pelo número à esquerda.
  let dragFrom = -1;
  list.addEventListener('dragstart', (e) => { dragFrom = Number(e.target.closest('.link')?.dataset.i ?? -1); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(dragFrom)); });
  list.addEventListener('dragover', (e) => { if (dragFrom >= 0) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; list.querySelectorAll('.link').forEach((l) => l.classList.toggle('is-over', l === e.target.closest('.link'))); } });
  list.addEventListener('drop', (e) => { e.preventDefault(); const to = Number(e.target.closest('.link')?.dataset.i ?? -1); const from = dragFrom; dragFrom = -1; if (to >= 0 && from >= 0) move(from, to); });
  list.addEventListener('dragend', () => { dragFrom = -1; list.querySelectorAll('.link').forEach((l) => { l.draggable = false; l.classList.remove('is-over'); }); });
  draw();

  const save = h('button', { type: 'button', class: 'btn', onclick: async () => {
    save.disabled = true;
    try {
      await saveSettings({ socials: draft.map((d) => ({ network: d.network, url: d.url.trim(), label: (d.label || '').trim() })) });
      draft = clone(state.settings.socials);
      draw();
      toast('Redes sociais salvas. Aparecem no site em até 1 minuto.');
    } catch (err) {
      toast(err.message, true);
    } finally {
      save.disabled = false;
    }
  } }, 'Salvar redes sociais');

  body.replaceChildren(
    h('section', { class: 'panel' },
      h('div', { class: 'panel__head' }, h('div', null, h('h2', null, 'Redes sociais'), h('span', { class: 'sub' }, 'Você pode ter vários links da mesma rede, como dois canais do YouTube. A ordem desta lista é a ordem dos ícones no site: use as setas ou arraste pelo número.'))),
      h('div', { class: 'row row--add' }, picker,
        h('button', { type: 'button', class: 'btn btn--quiet', onclick: () => {
          // Entra logo depois do último link da mesma rede (ou no fim, se for uma rede nova).
          const at = draft.map((d) => d.network).lastIndexOf(picker.value);
          const idx = at < 0 ? draft.length : at + 1;
          draft.splice(idx, 0, { network: picker.value, url: '', label: '' });
          draw();
          list.querySelectorAll('.link')[idx]?.querySelector('input')?.focus();
        } }, 'Adicionar')),
      list,
      h('div', { class: 'actions' }, h('span', { class: 'hint' }, 'Links vazios não são salvos nem mostrados no site.'), save)),
  );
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
    list.querySelectorAll('.link:not(.link--fixed)')[to]?.querySelector(from < to ? '.move:last-child' : '.move:first-child')?.focus();
  };
  let dragFrom = -1;
  list.addEventListener('dragstart', (e) => { dragFrom = Number(e.target.closest('.link')?.dataset.i ?? -1); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(dragFrom)); });
  list.addEventListener('dragover', (e) => { if (dragFrom >= 0) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; list.querySelectorAll('.link').forEach((l) => l.classList.toggle('is-over', l === e.target.closest('.link'))); } });
  list.addEventListener('drop', (e) => { e.preventDefault(); const to = Number(e.target.closest('.link')?.dataset.i ?? -1); const from = dragFrom; dragFrom = -1; if (to >= 0 && from >= 0) move(from, to); });
  list.addEventListener('dragend', () => { dragFrom = -1; list.querySelectorAll('.link').forEach((l) => { l.draggable = false; l.classList.remove('is-over'); }); });
  draw();

  const save = h('button', { type: 'button', class: 'btn', onclick: async () => {
    save.disabled = true;
    try {
      await saveSettings({ pageOrder: draft });
      toast('Ordem das páginas salva. Aparece no site em até 1 minuto.');
    } catch (err) {
      toast(err.message, true);
    } finally {
      save.disabled = false;
    }
  } }, 'Salvar ordem');

  body.replaceChildren(
    h('section', { class: 'panel' },
      h('div', { class: 'panel__head' }, h('div', null, h('h2', null, 'Páginas do site'), h('span', { class: 'sub' }, 'Esta é a ordem do menu que abre ao clicar no nome "Poseidonkk", ao lado da logo. As páginas secundárias são encontradas sozinhas: basta existir um arquivo da página no site. A biblioteca é a página inicial e fica sempre em primeiro. Use as setas ou arraste pelo número.'))),
      data.problem && h('p', { class: 'form-error' }, data.problem),
      !data.pages.length && !data.problem && h('p', { class: 'empty' }, 'O site ainda não tem páginas secundárias. Quando uma for publicada, ela aparece aqui e o nome ao lado da logo vira um menu.'),
      list,
      h('div', { class: 'actions' }, h('span', { class: 'hint' }, 'O menu só aparece no site quando existe pelo menos uma página secundária.'), save)),
  );
}

async function renderFeaturesTab(body) {
  await loadSettings();
  const draft = { ...state.settings.features };
  const delays = { controls: 1.1, search: 2.5, accent: 0.8, ...(state.settings.collapseDelays || {}) };
  const misc = { glowBoost: state.settings.glowBoost ?? 3 };
  const wish = { url: state.settings.wishlistUrl ?? '' };
  const save = h('button', { type: 'button', class: 'btn', onclick: async () => {
    save.disabled = true;
    try {
      await saveSettings({ features: draft, wishlistUrl: wish.url, collapseDelays: { controls: Number(delays.controls), search: Number(delays.search), accent: Number(delays.accent) }, glowBoost: Number(misc.glowBoost) });
      toast('Recursos salvos. Aparecem no site em até 1 minuto.');
    } catch (err) {
      toast(err.message, true);
    } finally {
      save.disabled = false;
    }
  } }, 'Salvar recursos');

  // Busca os requisitos dos jogos já cadastrados (em lotes de 20; clique de novo enquanto houver restantes).
  const reqMsg = h('span', { class: 'hint', role: 'status' });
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

  // Backup: baixa tudo em um arquivo JSON ou restaura de um arquivo (sem apagar o que já existe).
  const bkMsg = h('span', { class: 'hint', role: 'status' });
  const exportBtn = h('button', { type: 'button', class: 'btn btn--quiet', onclick: async () => {
    exportBtn.disabled = true;
    bkMsg.textContent = 'Gerando backup…';
    try {
      const data = await api('/api/admin/export');
      downloadJson(`poseidonkk-backup-${new Date().toISOString().slice(0, 10)}.json`, data);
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

  const wishInput = h('input', { class: 'input', type: 'url', inputmode: 'url', placeholder: 'https://store.steampowered.com/wishlist/id/seu-perfil/', value: wish.url, oninput: (e) => { wish.url = e.target.value.trim(); } });

  // Grupos recolhíveis (a escolha fica salva neste navegador).
  const groups = [];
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
  const setAll = (close) => groups.forEach(([sec, head, id]) => { if (sec.classList.contains('is-collapsed') !== close) toggle(sec, head, id); });
  const group = (g) => {
    const rows = g.items.map(([key, title, text, spec]) => {
      const input = h('input', { type: 'checkbox', checked: draft[key] !== false, onchange: (e) => { draft[key] = e.target.checked; if (g.master) syncMaster(); } });
      const sw = h('label', { class: `switch${g.master && key !== g.master ? ' switch--sub' : ''}` }, input, h('span', { class: 'switch__ui', 'aria-hidden': 'true' }), h('span', { class: 'switch__txt' }, h('b', null, title), h('span', null, text)));
      if (!spec) return { key, node: sw };
      const fields = (Array.isArray(spec) ? spec : [spec]).map((f) => (typeof f === 'string' ? { obj: delays, key: f, label: 'Fica aberto depois que o mouse sai:', unit: 'segundos', min: 0.2, max: 30, step: 0.1 } : { obj: misc, ...f }));
      const inputs = fields.map((f) => h('label', { class: 'delay' }, h('span', null, f.label), h('input', { class: 'input input--num', type: 'number', min: String(f.min), max: String(f.max), step: String(f.step), inputmode: 'decimal', 'aria-label': `${f.label} ${title}`, value: String(f.obj[f.key]), oninput: (e) => { f.obj[f.key] = e.target.value; } }), h('span', null, f.unit)));
      return { key, node: h('div', { class: 'switchrow' }, sw, ...inputs) };
    });
    const syncMaster = () => rows.forEach((r) => r.node.classList.toggle('is-off', draft[g.master] === false && r.key !== g.master));
    if (g.master) syncMaster();
    const id = `fg-${g.title}`;
    const sec = h('section', { class: 'panel fgroup' });
    const head = h('button', { type: 'button', class: 'fgroup__head', 'aria-expanded': 'true', onclick: () => toggle(sec, head, id) },
      h('div', null, h('h2', null, g.title), h('span', { class: 'sub' }, g.text)),
      h('span', { class: 'fgroup__chev', 'aria-hidden': 'true' }));
    sec.append(head);
    sec.append(h('div', { class: 'fgroup__body' },
      h('div', { class: 'switches' }, rows.map((r) => r.node)),
      g.wishlistUrl && h('div', { class: 'f' },
        h('label', { class: 'legend' }, h('span', null, 'Endereço da sua lista de desejos na Steam')),
        wishInput,
        h('p', { class: 'hint' }, 'O botão "Ver na Steam" leva para este link, para quem quiser presentear. Deixe vazio para não mostrar o botão.'))));
    groups.push([sec, head, id]);
    if (collapsed().has(id)) toggle(sec, head, id, true);
    return sec;
  };

  body.replaceChildren(
    h('div', { class: 'fgroups' },
      h('div', { class: 'row row--tools' },
        h('button', { type: 'button', class: 'btn btn--quiet btn--sm', onclick: () => setAll(true) }, 'Recolher tudo'),
        h('button', { type: 'button', class: 'btn btn--quiet btn--sm', onclick: () => setAll(false) }, 'Expandir tudo')),
      FEATURE_GROUPS.map(group),
      h('section', { class: 'panel fgroup' },
        h('div', { class: 'panel__head' }, h('div', null, h('h2', null, 'Dados e manutenção'), h('span', { class: 'sub' }, 'Ferramentas gerais, que não mudam o visual do site.'))),
        h('div', { class: 'f' }, h('span', { class: 'legend' }, h('span', null, 'Requisitos de sistema e capturas de tela')),
          h('div', { class: 'row row--req' }, reqBtn, reqMsg)),
        h('div', { class: 'f' }, h('span', { class: 'legend' }, h('span', null, 'Backup do catálogo')),
          h('p', { class: 'hint' }, 'O arquivo guarda todos os jogos (com nota, comentário e resenha), as redes sociais e os recursos. Guarde uma cópia de vez em quando.'),
          h('label', { class: 'check' }, restoreSettings, 'Ao importar, restaurar também redes sociais e recursos do arquivo'),
          h('div', { class: 'row row--req' }, exportBtn, importBtn, file, bkMsg))),
      h('div', { class: 'actions actions--sticky' }, h('span', { class: 'hint' }, 'As mudanças só valem depois de salvar.'), save)),
  );
}

// ---------- conta Steam ----------
async function renderSteamTab(body) {
  const st = await api('/api/admin/steam');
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

  const notes = [
    !st.hasKey && 'A chave da Steam (STEAM_API_KEY) não está configurada no Worker. Sem ela, a sincronização de horas não funciona e só dá para vincular com o link que tem o número do perfil.',
    st.steamId && st.hasKey && st.visible === false && 'O perfil aparece como privado para a Steam. A Steam só libera a biblioteca e as horas se o perfil estiver público e "Detalhes dos jogos" estiver público (em Steam › Privacidade).',
    st.steamId && st.hasKey && st.visible === true && 'Perfil público: a sincronização de horas deve funcionar. Confira também se "Detalhes dos jogos" está público.',
  ].filter(Boolean);

  body.replaceChildren(
    h('section', { class: 'panel' },
      h('div', { class: 'panel__head' }, h('div', null, h('h2', null, 'Conta Steam'), h('span', { class: 'sub' }, 'Usada para sincronizar as horas jogadas. Não precisa mais editar o STEAM_ID no arquivo de configuração.'))),
      linked,
      notes.map((n) => h('p', { class: 'notice' }, n)),
      h('div', { class: 'row' }, input,
        h('button', { type: 'button', class: 'btn', onclick: () => send(input.value, 'Conta Steam vinculada.') }, 'Vincular')),
      msg,
      h('div', { class: 'actions' },
        h('span', { class: 'hint' }, 'Cole o link do perfil, o nome do perfil ou o SteamID. "Entrar com a Steam" só confirma que a conta é sua e pega o ID; não dá acesso a dados privados.'),
        h('div', { class: 'row' },
          h('a', { class: 'btn btn--quiet', href: '/api/admin/steam/login' }, 'Entrar com a Steam'),
          st.source === 'panel' && h('button', { type: 'button', class: 'btn btn--quiet btn--ghost-danger', onclick: () => send('', 'Conta desvinculada.') }, 'Desvincular')))),
  );
}

async function renderVisitsTab(body) {
  const v = await api('/api/admin/visits');
  const max = Math.max(1, ...v.series.map((d) => d.views));
  const tile = (label, d) => h('div', { class: 'tile' }, h('span', null, label), h('b', null, String(d.views)), h('small', null, `${d.uniques} ${d.uniques === 1 ? 'visitante' : 'visitantes'}`));
  const fmtDay = (iso) => iso.slice(8, 10) + '/' + iso.slice(5, 7);
  body.replaceChildren(
    h('section', { class: 'panel' },
      h('div', { class: 'panel__head' }, h('div', null, h('h2', null, 'Visitas ao site'), h('span', { class: 'sub' }, 'Contagem simples e anônima, sem cookies. Guarda só números por dia.'))),
      h('div', { class: 'tiles' }, tile('Hoje', v.today), tile('Últimos 7 dias', v.last7), tile('Últimos 30 dias', v.last30), tile('Desde o início', v.total)),
      h('div', { class: 'chartwrap' }, h('span', { class: 'chart__max', 'aria-hidden': 'true' }, `máx. ${max}`), h('div', { class: 'chart', role: 'img', 'aria-label': `Visitas por dia nos últimos 30 dias, máximo ${max}` },
        v.series.map((d) => h('div', { class: 'chart__col', title: `${fmtDay(d.day)}: ${d.views} visita(s), ${d.uniques} visitante(s)` },
          h('span', { class: 'chart__bar', style: `height:${Math.max(d.views ? 4 : 1, (d.views / max) * 100)}%` }))))),
      h('div', { class: 'chart__axis' }, h('span', null, fmtDay(v.series[0].day)), h('span', null, 'Hoje')),
      h('p', { class: 'hint' }, '"Visitas" conta cada vez que alguém abre o site (uma por sessão do navegador). "Visitantes" conta cada navegador uma vez por dia. As suas próprias visitas também entram na conta.')),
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
      const fromHash = location.hash.slice(1);
      if (TABS.some(([id]) => id === fromHash)) state.tab = fromHash;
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
