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

const state = { user: null, games: [], selectedId: null, filter: '' };
const STATUS = { completed: 'Finalizado', playing: 'Em andamento', abandoned: 'Abandonado', backlog: 'Na fila' };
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
  const items = state.games.filter((g) => !q || norm(g.name).includes(q));
  $('#count').textContent = `${state.games.length} ${state.games.length === 1 ? 'jogo' : 'jogos'}`;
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

function select(id) {
  state.selectedId = id;
  renderList();
  renderEditor(state.games.find((g) => g.id === id) || null);
}

// ---------- editor ----------
const EMPTY = {
  name: '', steam_app_id: null, developer: '', publisher: '', description: '', cover_image: '', header_image: '', steam_url: '',
  release_date: '', rating: null, comment: '', status: 'backlog', is_favorite: false, is_featured: false, completed_100: false,
  hours_played: null, hours_source: 'manual', started_at: '', finished_at: '', genres: [],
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
  const q = {};

  q.name = text(g.name, { maxlength: 200, required: true });
  q.developer = text(g.developer, { maxlength: 200 });
  q.publisher = text(g.publisher, { maxlength: 200 });
  q.release_date = date(g.release_date);
  q.genres = text((g.genres || []).join(', '), { placeholder: 'RPG de ação, Aventura' });
  q.description = h('textarea', { class: 'textarea', maxlength: 4000 }, g.description || '');
  q.comment = h('textarea', { class: 'textarea', maxlength: 4000, placeholder: 'O que você achou do jogo?' }, g.comment || '');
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
  };

  const formEl = h('form', { class: 'form', novalidate: true },
    field('Nome', q.name, { cls: 'f--6' }),
    field('Lançamento', q.release_date, { cls: 'f--3', optional: true }),
    field('Steam App ID', q.steam_app_id, { cls: 'f--3', optional: true }),
    field('Desenvolvedora', q.developer, { cls: 'f--6', optional: true }),
    field('Publicadora', q.publisher, { cls: 'f--6', optional: true }),
    field('Gêneros', q.genres, { hint: 'Separe por vírgula.', optional: true }),
    field('Descrição', q.description, { optional: true }),

    h('div', { class: 'f' },
      h('span', { class: 'legend' }, h('span', null, 'Imagens')),
      h('div', { class: 'imgs' }, coverPreview,
        h('div', { class: 'f' },
          field('Capa vertical (cards)', q.cover_image),
          field('Imagem horizontal (lista e destaque)', q.header_image)))),
    field('Link da Steam', q.steam_url, { optional: true }),

    h('fieldset', { class: 'f f--6' }, h('legend', { class: 'legend' }, 'Status'), h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Status' }, q.statusInputs)),
    field('Nota (0 a 10)', q.rating, { cls: 'f--3', optional: true }),
    h('div', { class: 'f f--3' }, h('span', { class: 'legend' }, 'Marcas'),
      h('label', { class: 'check' }, q.is_favorite, 'Favorito'),
      h('label', { class: 'check' }, q.completed_100, '100% concluído')),

    field('Meu comentário', q.comment, { optional: true }),

    field('Horas jogadas', q.hours_played, { cls: 'f--4', optional: true }),
    field('Início', q.started_at, { cls: 'f--4', optional: true }),
    field('Conclusão', q.finished_at, { cls: 'f--4', optional: true }),
    h('label', { class: 'check f' }, q.hours_source, 'Atualizar as horas automaticamente pela Steam'),
    h('p', { class: 'hint f' }, 'Datas em branco não aparecem no modal do site.'),

    h('label', { class: 'featured' }, q.is_featured,
      h('div', null, h('b', null, 'Destaque principal da biblioteca'),
        h('span', null, 'Só um jogo por vez. Abre o carrossel do site com efeito reforçado e fica mais tempo na tela. Marcar este jogo substitui o destaque atual.'))),

    errorBox,
    h('div', { class: 'actions' },
      editing
        ? h('button', { type: 'button', class: 'btn btn--ghost-danger', onclick: () => remove(game) }, 'Excluir jogo')
        : h('span', { class: 'sub' }, 'Nada é publicado até você salvar.'),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'btn btn--quiet', onclick: () => { state.selectedId = null; renderList(); renderEditor(null); toast('Formulário limpo.'); } }, editing ? 'Novo jogo' : 'Limpar'),
        saveBtn)),
  );

  formEl.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorBox.hidden = true;
    saveBtn.disabled = true;
    try {
      const saved = await save(game, q);
      await loadGames();
      state.selectedId = saved.id;
      renderList();
      renderEditor(state.games.find((x) => x.id === saved.id));
      toast(editing ? 'Alterações salvas.' : 'Jogo adicionado à biblioteca.');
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
    h('div', { class: 'panel__head' }, h('h2', null, editing ? `Editando: ${g.name}` : 'Dados do jogo')),
    formEl,
  );
}

function payload(q) {
  const num = (el) => (el.value.trim() === '' ? null : Number(el.value));
  const status = q.statusInputs.map((l) => l.querySelector('input')).find((i) => i.checked)?.value || 'backlog';
  return {
    name: q.name.value, steam_app_id: num(q.steam_app_id), developer: q.developer.value, publisher: q.publisher.value,
    description: q.description.value, cover_image: q.cover_image.value, header_image: q.header_image.value, steam_url: q.steam_url.value,
    release_date: q.release_date.value, rating: num(q.rating), comment: q.comment.value, status,
    is_favorite: q.is_favorite.checked, is_featured: q.is_featured.checked, completed_100: q.completed_100.checked,
    hours_played: num(q.hours_played), hours_source: q.hours_source.checked ? 'steam' : 'manual',
    started_at: q.started_at.value, finished_at: q.finished_at.value,
    genres: q.genres.value.split(',').map((s) => s.trim()).filter(Boolean),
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

async function renderDashboard() {
  $('#user').hidden = false;
  $('#who').textContent = `@${state.user}`;
  $('#app').replaceChildren(
    h('div', { class: 'layout' },
      h('section', { class: 'panel', 'aria-labelledby': 'libH' },
        h('div', { class: 'panel__head' },
          h('div', null, h('h2', { id: 'libH' }, 'Biblioteca'), h('span', { class: 'sub', id: 'count' })),
          h('button', { type: 'button', class: 'btn', onclick: () => { state.selectedId = null; renderList(); renderEditor(null); $('#steam-q')?.focus(); } }, 'Novo jogo')),
        h('input', { class: 'input', type: 'search', placeholder: 'Filtrar por nome', 'aria-label': 'Filtrar por nome', oninput: (e) => { state.filter = e.target.value; renderList(); } }),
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
  renderEditor(null);
  $('#steam-q')?.focus();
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
      history.replaceState(null, '', location.pathname);
      await renderDashboard();
    } else {
      renderLogin();
    }
  } catch {
    $('#app').replaceChildren(h('p', { class: 'loading' }, 'Não consegui falar com o servidor. Recarregue a página.'));
  }
}

start();
