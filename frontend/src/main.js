import { loadGames, loadSettings, API_URL } from './api.js';
import { state, set, subscribe, featureOn } from './store.js';
import { initTheme, savedLayout, saveLayout } from './theme.js';
import { mountLibrary, renderLibrary, filtersFromUrl, syncUrl, applyFilter, visibleGames } from './library.js';
import { mountHero } from './hero.js';
import { initModal, openFromLocation, setModalList, warmLibrary } from './modal.js';
import { renderStrip, renderInsights } from './insights.js';
import { renderShelf } from './shelf.js';
import { initScrollEffects, initFooterMark } from './scroll.js';
import { renderSocials } from './socials.js';
import { initAccent } from './accent.js';
import { initComments, initMoreFilters } from './toolbar.js';
import { initGlow } from './glow.js';
import { initGlowTip } from './tip.js';
import { renderNavigation, loadPages, orderPages } from './navigation.js';
import { mountHeader } from './header.js';
import { initTopbar } from './topbar.js';
import { initToTop } from './totop.js';
import { initMobileNav } from './menu.js';
import { initMotionToggle } from './a11y.js';
import { trackVisit } from './track.js';
import { renderWishlist, syncWishlistLayout } from './wishlist.js';
import { h, setOptimizeImages, lastUpdated } from './util.js';

// Imagens dos cards não são arrastáveis (clicar e arrastar não "pega" a capa); clique, hover e links seguem normais.
document.addEventListener('dragstart', (e) => { if (e.target instanceof HTMLImageElement && e.target.closest('.card, .wcard, .shelf__card')) e.preventDefault(); });

const NOTICES = {
  demo: 'Modo demonstração: estes jogos são fictícios. Para ver a sua biblioteca, coloque o endereço do Worker em config.js.',
  snapshot: 'O servidor não respondeu; mostrando a última cópia salva da biblioteca.',
  error: 'Não consegui carregar a biblioteca agora. Tente novamente em instantes.',
};

// Dados estruturados (para buscadores): lista dos jogos da biblioteca, com o nome e o link da Steam.
function injectItemList(games) {
  const items = games.slice(0, 100).map((g, i) => ({
    '@type': 'ListItem', position: i + 1,
    item: { '@type': 'VideoGame', name: g.name, ...(g.steam_url ? { url: g.steam_url } : {}), ...(g.genres?.length ? { genre: g.genres } : {}) },
  }));
  if (!items.length) return;
  const s = document.createElement('script');
  s.type = 'application/ld+json';
  s.textContent = JSON.stringify({ '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Biblioteca de jogos do Poseidonkk', inLanguage: 'pt-BR', mainEntity: { '@type': 'ItemList', numberOfItems: games.length, itemListElement: items } }).replace(/</g, '\\u003c');
  document.head.append(s);
}

// Falha de carregamento: tela com a cara do site e botão para tentar de novo.
function loadErrorPanel() {
  return h('section', { class: 'wrap fail', role: 'alert' },
    h('div', { class: 'fail__card' },
      h('img', { class: 'fail__logo', src: './logo.png', alt: '', width: 72, height: 72 }),
      h('h2', null, navigator.onLine ? 'A biblioteca não carregou' : 'Você está sem internet'),
      h('p', null, navigator.onLine ? 'O servidor não respondeu agora. Isso costuma passar em instantes.' : 'Conecte-se de novo e tente carregar a biblioteca.'),
      h('button', { type: 'button', class: 'btn btn--primary', onclick: () => location.reload() }, 'Tentar de novo')));
}

async function start() {
  mountHeader();
  renderNavigation(); // seções da página na barra e no celular (antes de lista de desejos/redes mostrarem as suas)
  initTheme();
  initModal();
  state.layout = savedLayout();

  document.querySelectorAll('button[data-layout]').forEach((b) =>
    b.addEventListener('click', () => {
      saveLayout(b.dataset.layout);
      set({ layout: b.dataset.layout });
    }),
  );

  // Atalhos: "/" foca a pesquisa, "R" abre um jogo aleatório. (← → e Esc ficam no modal.)
  document.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
    const key = e.key.toLowerCase();
    if (key !== '/' && key !== 'r') return;
    if (/^(input|textarea|select)$/i.test(document.activeElement?.tagName || '') || document.activeElement?.isContentEditable || document.querySelector('dialog[open]')) return;
    e.preventDefault();
    if (key === '/') {
      const input = document.getElementById('search');
      window.dispatchEvent(new Event('pk-open-search')); // no celular o campo fica recolhido
      input.focus();
    } else {
      const btn = document.getElementById('randomBtn');
      if (!btn.hidden) btn.click();
    }
  });

  // Sem internet: aviso discreto (some quando a conexão volta).
  const offline = document.getElementById('notice');
  const syncOnline = () => {
    if (navigator.onLine) { if (offline.dataset.kind === 'offline') { offline.hidden = true; offline.dataset.kind = ''; } return; }
    if (!offline.hidden) return;
    offline.textContent = 'Você está sem internet. O que já carregou continua disponível.';
    offline.dataset.kind = 'offline';
    offline.hidden = false;
  };
  window.addEventListener('offline', syncOnline);
  window.addEventListener('online', syncOnline);

  // Jogos e configurações do painel admin chegam juntos; as configurações nunca bloqueiam o site.
  const [{ games, source }, settings, found] = await Promise.all([loadGames(), loadSettings(), loadPages()]);
  renderNavigation({ pages: orderPages(found, settings.pageOrder) }); // agora com as páginas do site (menu da marca)
  // Jogos na lista de desejos ficam à parte: sem nota, fora da biblioteca, das estatísticas e dos destaques.
  // Mesma ordem da seção (A–Z): a numeração e as setas da janela do jogo seguem o que o visitante vê na tela.
  state.wishlist = games.filter((g) => g.status === 'wishlist').sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }));
  const library = games.filter((g) => g.status !== 'wishlist');
  state.games = library;
  state.wishlistUrl = settings.wishlistUrl;
  state.features = settings.features;
  state.collapseDelays = settings.collapseDelays;
  state.glowBoost = settings.glowBoost;
  setOptimizeImages(featureOn('fastImages'));
  state.socials = settings.socials;
  setModalList(visibleGames);
  initAccent(featureOn('accentPicker'));
  initComments();
  initMoreFilters();
  initTopbar();
  // Clique numa etiqueta (na janela do jogo): filtra a biblioteca.
  window.addEventListener('pk-filter', (e) => applyFilter(e.detail || {}));
  renderSocials([document.getElementById('socials'), document.getElementById('socialsTop')], settings.socials);
  initToTop();
  initMobileNav();
  injectItemList(library);
  initMotionToggle();
  trackVisit();
  const rss = document.getElementById('rssLink');
  if (rss && API_URL) { rss.href = `${API_URL}/api/feed.xml`; rss.hidden = false; }
  const updated = source === 'error' ? null : lastUpdated(games);
  const stamp = document.getElementById('updatedAt');
  if (updated && stamp) {
    const t = stamp.querySelector('time');
    t.dateTime = updated.toISOString();
    t.textContent = updated.toLocaleDateString('pt-BR');
    stamp.hidden = false;
  }
  Object.assign(state, filtersFromUrl(library));
  document.getElementById('skeleton')?.remove();

  const notice = document.getElementById('notice');
  if (source === 'error') {
    document.getElementById('hero').replaceWith(loadErrorPanel());
    document.querySelector('main').classList.add('is-error');
  } else if (NOTICES[source]) {
    notice.textContent = NOTICES[source];
    notice.hidden = false;
  }

  mountLibrary();
  initGlow();
  mountHero(document.getElementById('hero'), library);
  initGlowTip();
  renderStrip(document.getElementById('strip'), library);
  renderInsights(document.getElementById('estatisticas'), document.getElementById('insights'), library, applyFilter);
  renderShelf(document.getElementById('agora'), document.getElementById('shelfRow'), library);
  renderWishlist();
  renderLibrary({ animate: true });
  initScrollEffects();
  initFooterMark();
  subscribe(() => { renderLibrary(); syncWishlistLayout(); syncUrl(); });
  openFromLocation();
  warmLibrary();
}

start();
