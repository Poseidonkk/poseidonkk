// Navegação do site, em duas camadas:
//   • BARRA SUPERIOR (e menu do celular): as seções da PÁGINA ATUAL. Cada seção se declara no próprio HTML com
//     data-nav-label="Nome" (e o id da seção). data-nav-needs="wishlist|socials" faz o link só aparecer quando aquela parte existe.
//   • MENU DA MARCA (o nome ao lado da logo): a lista de PÁGINAS do site. Só vira menu quando existe alguma página secundária.
//
// Páginas secundárias são descobertas sozinhas: qualquer arquivo frontend/<nome>.html (menos index.html e os que começam
// com "_") entra no build e no arquivo pages.json (veja vite.config.js). A ordem da lista é editada em admin → Páginas
// e chega aqui como "pageOrder". A página inicial é sempre a primeira (biblioteca) e não pode ser movida.
// Para criar uma página nova, veja frontend/_modelo-pagina.html.

export const HOME = 'home';
export const HOME_PAGE = { id: HOME, label: 'Biblioteca', href: './' };

export const currentPage = () => document.documentElement.dataset.page || HOME;

// pages.json é gerado no build. Se não existir (ou o servidor devolver outra coisa), não há páginas secundárias.
export async function loadPages() {
  try {
    const res = await fetch('./pages.json', { cache: 'no-cache' });
    if (!res.ok) return [];
    const list = await res.json();
    return Array.isArray(list)
      ? list.filter((p) => p && /^[a-z0-9_-]{1,60}$/.test(p.id) && typeof p.href === 'string' && p.id !== HOME).map((p) => ({ id: p.id, href: p.href, label: String(p.label || p.id).slice(0, 40) }))
      : [];
  } catch {
    return [];
  }
}

// Página inicial primeiro (fixa); as outras na ordem salva; páginas novas, que ainda não estão na ordem, vão para o fim (A–Z).
export function orderPages(found = [], order = []) {
  const rank = new Map((Array.isArray(order) ? order : []).map((id, i) => [id, i]));
  const rest = [...found].sort((a, b) => (rank.has(a.id) ? rank.get(a.id) : 1e6) - (rank.has(b.id) ? rank.get(b.id) : 1e6) || a.label.localeCompare(b.label, 'pt-BR'));
  return [HOME_PAGE, ...rest];
}

const mk = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text != null) el.textContent = text; return el; };

function sectionLink(item, cls) {
  const a = mk('a', cls, item.label);
  a.href = `#${item.id}`;
  if (item.needs) { a.setAttribute(`data-needs-${item.needs}`, ''); a.hidden = true; } // quem cria a parte (lista de desejos, redes) mostra o link
  return a;
}

export function sectionsOfPage() {
  return [...document.querySelectorAll('[data-nav-label][id]')].map((el) => ({ id: el.id, label: el.dataset.navLabel, needs: el.dataset.navNeeds || '' }));
}

export function renderNavigation({ pages = [HOME_PAGE] } = {}) {
  const page = currentPage();
  const sections = sectionsOfPage();

  document.querySelector('.nav')?.replaceChildren(...sections.map((s) => sectionLink(s)));
  document.getElementById('navMorePanel')?.replaceChildren(...sections.map((s) => sectionLink(s, 'drop__item')));

  // Celular: seções da página e, se houver, as outras páginas do site.
  const mobile = document.getElementById('mobileNav');
  const tools = document.getElementById('mnavTools');
  if (mobile && tools) {
    mobile.querySelectorAll(':scope > a, :scope > .mnav__label').forEach((n) => n.remove());
    const extra = [];
    if (pages.length > 1) {
      extra.push(mk('p', 'mnav__label', 'Páginas'));
      pages.forEach((p) => { const a = mk('a', 'mnav__page', p.label); a.href = p.href; if (p.id === page) a.setAttribute('aria-current', 'page'); extra.push(a); });
    }
    tools.before(...sections.map((s) => sectionLink(s)), ...extra);
  }

  // Menu da marca: só existe quando há mais de uma página.
  const panel = document.getElementById('brandMenu');
  if (panel) {
    panel.replaceChildren(...(pages.length > 1
      ? [mk('p', 'drop__eyebrow', 'Páginas do site'), ...pages.map((p) => { const a = mk('a', 'drop__item', p.label); a.href = p.href; if (p.id === page) a.setAttribute('aria-current', 'page'); return a; })]
      : []));
  }
  document.documentElement.classList.toggle('has-pages', pages.length > 1);
}
