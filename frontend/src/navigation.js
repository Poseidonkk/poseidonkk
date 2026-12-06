// Estrutura única da navegação do site. Barra superior, menu da marca (suspenso) e menu do celular são gerados daqui.
//
// COMO ADICIONAR UMA PÁGINA NOVA NO FUTURO:
//   1. Crie o arquivo da página (ex.: frontend/sobre.html) e liste-o em vite.config (entradas) e no sitemap.xml.
//   2. Acrescente um item abaixo, como no exemplo "sobre" (kind: 'page'). Ele aparece sozinho na barra, no menu da marca e no celular.
//   3. Para agrupar várias páginas num bloco do menu da marca, use { label: 'Mais', children: [ ...itens ] }.
//   Nas páginas secundárias, chame `renderNavigation({ page: 'sobre' })`: os links de seção apontam de volta para "./#seção"
//   e o item da página atual fica marcado.
//
// Campos: id · label · href · kind ('section' = âncora da página inicial | 'page' = outra página) · needs (só aparece quando
// aquela parte existe: 'wishlist' | 'socials') · bar (false = fica só nos menus, não na barra superior).

export const HOME = 'home';

export const NAV = [
  { id: 'biblioteca', label: 'Biblioteca', href: '#biblioteca', kind: 'section' },
  { id: 'desejos', label: 'Lista de desejos', href: '#desejos', kind: 'section', needs: 'wishlist' },
  { id: 'estatisticas', label: 'Estatísticas', href: '#estatisticas', kind: 'section' },
  { id: 'socials', label: 'Redes', href: '#socials', kind: 'section', needs: 'socials' },
  // Exemplo (descomente quando a página existir):
  // { id: 'sobre', label: 'Sobre', href: 'sobre.html', kind: 'page' },
];

// Blocos para o menu da marca: itens soltos formam o bloco "Nesta página"; grupos (children) viram blocos com título.
export function navGroups(items = NAV) {
  const loose = items.filter((i) => !i.children);
  const pages = loose.filter((i) => i.kind === 'page');
  const sections = loose.filter((i) => i.kind !== 'page');
  const groups = [];
  if (sections.length) groups.push({ title: 'Nesta página', items: sections });
  if (pages.length) groups.push({ title: 'Páginas', items: pages });
  for (const g of items.filter((i) => i.children)) groups.push({ title: g.label, items: g.children });
  return groups;
}

const flat = (items = NAV) => items.flatMap((i) => (i.children ? i.children : [i]));

function link(item, page, cls) {
  const a = document.createElement('a');
  const onHome = page === HOME;
  a.href = item.kind === 'section' && !onHome ? `./${item.href}` : item.href;
  a.textContent = item.label;
  if (cls) a.className = cls;
  if (item.needs) { a.setAttribute(`data-needs-${item.needs}`, ''); a.hidden = true; }
  if (item.kind === 'page' && item.id === page) a.setAttribute('aria-current', 'page');
  return a;
}

export function renderNavigation({ page = HOME } = {}) {
  const items = flat();
  const bar = document.querySelector('.nav');
  if (bar) bar.replaceChildren(...items.filter((i) => i.bar !== false).map((i) => link(i, page)));

  const mobile = document.getElementById('mobileNav');
  const tools = document.getElementById('mnavTools');
  if (mobile && tools) {
    mobile.querySelectorAll(':scope > a').forEach((a) => a.remove());
    tools.before(...items.map((i) => link(i, page)));
  }

  const panel = document.getElementById('brandMenu');
  if (panel) {
    panel.replaceChildren(...navGroups().flatMap((g) => {
      const t = document.createElement('p');
      t.className = 'brand__eyebrow';
      t.textContent = g.title;
      return [t, ...g.items.map((i) => link(i, page, 'brand__item'))];
    }));
  }
}
