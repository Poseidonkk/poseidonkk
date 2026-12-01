import { loadGames } from './api.js';
import { state, set, subscribe } from './store.js';
import { initTheme, savedLayout, saveLayout } from './theme.js';
import { mountLibrary, renderLibrary } from './library.js';
import { mountHero } from './hero.js';
import { initModal, openFromLocation } from './modal.js';
import { renderStrip, renderInsights } from './insights.js';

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

  const { games, source } = await loadGames();
  state.games = games;

  const notice = document.getElementById('notice');
  if (NOTICES[source]) {
    notice.textContent = NOTICES[source];
    notice.hidden = false;
  }

  mountLibrary();
  mountHero(document.getElementById('hero'), games);
  renderStrip(document.getElementById('strip'), games);
  renderInsights(document.getElementById('estatisticas'), document.getElementById('insights'), games);
  renderLibrary({ animate: true });
  subscribe(() => renderLibrary());
  openFromLocation();
}

start();
