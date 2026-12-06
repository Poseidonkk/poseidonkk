import { loadGames, loadSettings } from './api.js';
import { state, set, subscribe, featureOn } from './store.js';
import { initTheme, savedLayout, saveLayout } from './theme.js';
import { mountLibrary, renderLibrary, filtersFromUrl, syncUrl, applyFilter, visibleGames } from './library.js';
import { mountHero } from './hero.js';
import { initModal, openFromLocation, setModalList } from './modal.js';
import { renderStrip, renderInsights } from './insights.js';
import { renderShelf } from './shelf.js';
import { initScrollEffects, initFooterMark } from './scroll.js';
import { renderSocials } from './socials.js';
import { initAccent } from './accent.js';
import { initToTop } from './totop.js';
import { initMobileNav } from './menu.js';
import { trackVisit } from './track.js';
import { renderWishlist } from './wishlist.js';
import { h } from './util.js';

const NOTICES = {
  demo: 'Modo demonstração: estes jogos são fictícios. Para ver a sua biblioteca, coloque o endereço do Worker em config.js.',
  snapshot: 'O servidor não respondeu; mostrando a última cópia salva da biblioteca.',
  error: 'Não consegui carregar a biblioteca agora. Tente novamente em instantes.',
};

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
  initTheme();
  initModal();
  state.layout = savedLayout();

  document.querySelectorAll('[data-layout]').forEach((b) =>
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
  const [{ games, source }, settings] = await Promise.all([loadGames(), loadSettings()]);
  // Jogos na lista de desejos ficam à parte: sem nota, fora da biblioteca, das estatísticas e dos destaques.
  state.wishlist = games.filter((g) => g.status === 'wishlist');
  const library = games.filter((g) => g.status !== 'wishlist');
  state.games = library;
  state.wishlistUrl = settings.wishlistUrl;
  state.features = settings.features;
  state.socials = settings.socials;
  setModalList(visibleGames);
  initAccent(featureOn('accentPicker'));
  renderSocials([document.getElementById('socials'), document.getElementById('socialsTop')], settings.socials);
  initToTop();
  initMobileNav();
  trackVisit();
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
  mountHero(document.getElementById('hero'), library);
  renderStrip(document.getElementById('strip'), library);
  renderInsights(document.getElementById('estatisticas'), document.getElementById('insights'), library, applyFilter);
  renderShelf(document.getElementById('agora'), document.getElementById('shelfRow'), library);
  renderWishlist();
  renderLibrary({ animate: true });
  initScrollEffects();
  initFooterMark();
  subscribe(() => { renderLibrary(); syncUrl(); });
  openFromLocation();
}

start();
