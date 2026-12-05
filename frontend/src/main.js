import { loadGames, loadSettings } from './api.js';
import { state, set, subscribe } from './store.js';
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

const NOTICES = {
  demo: 'Modo demonstração: estes jogos são fictícios. Para ver a sua biblioteca, coloque o endereço do Worker em config.js.',
  snapshot: 'O servidor não respondeu; mostrando a última cópia salva da biblioteca.',
  error: 'Não consegui carregar a biblioteca agora. Tente novamente em instantes.',
};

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

  // Atalho: "/" foca a pesquisa.
  document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
    if (/^(input|textarea|select)$/i.test(document.activeElement?.tagName || '') || document.querySelector('dialog[open]')) return;
    e.preventDefault();
    document.getElementById('search').focus();
  });

  // Jogos e configurações do painel admin chegam juntos; as configurações nunca bloqueiam o site.
  const [{ games, source }, settings] = await Promise.all([loadGames(), loadSettings()]);
  state.games = games;
  state.features = settings.features;
  state.socials = settings.socials;
  setModalList(visibleGames);
  initAccent(settings.features.accentPicker);
  renderSocials([document.getElementById('socials'), document.getElementById('socialsTop')], settings.socials);
  initToTop();
  initMobileNav();
  trackVisit();
  Object.assign(state, filtersFromUrl(games));
  document.getElementById('skeleton')?.remove();

  const notice = document.getElementById('notice');
  if (NOTICES[source]) {
    notice.textContent = NOTICES[source];
    notice.hidden = false;
  }

  mountLibrary();
  mountHero(document.getElementById('hero'), games);
  renderStrip(document.getElementById('strip'), games);
  renderInsights(document.getElementById('estatisticas'), document.getElementById('insights'), games, applyFilter);
  renderShelf(document.getElementById('agora'), document.getElementById('shelfRow'), games);
  renderLibrary({ animate: true });
  initScrollEffects();
  initFooterMark();
  subscribe(() => { renderLibrary(); syncUrl(); });
  openFromLocation();
}

start();
