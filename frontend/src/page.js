// Entrada das páginas secundárias (frontend/<nome>.html): cabeçalho, tema, navegação e rodapé iguais aos da página inicial.
// A página só precisa ter <html data-page="nome">, seções com data-nav-label e carregar este arquivo (veja _modelo-pagina.html).
import { loadSettings } from './api.js';
import { state, featureOn } from './store.js';
import { mountHeader } from './header.js';
import { renderNavigation, loadPages, orderPages } from './navigation.js';
import { initTheme } from './theme.js';
import { initAccent } from './accent.js';
import { initMobileNav } from './menu.js';
import { initTopbar } from './topbar.js';
import { initScrollEffects } from './scroll.js';
import { initMotionToggle } from './a11y.js';
import { initTabs } from './tabs.js';

async function start() {
  mountHeader();
  renderNavigation();
  initTheme();
  const [settings, found] = await Promise.all([loadSettings(), loadPages()]);
  state.features = settings.features;
  state.collapseDelays = settings.collapseDelays;
  state.glowBoost = settings.glowBoost;
  renderNavigation({ pages: orderPages(found, settings.pageOrder) });
  initAccent(featureOn('accentPicker'));
  const glow = document.getElementById('glowBtn');
  if (glow) glow.hidden = true; // o fundo em degradê acompanha o destaque da página inicial
  initMobileNav();
  initTopbar();
  initScrollEffects();
  initMotionToggle();
  initTabs();
  // Botão "lista de desejos na Steam" (páginas que tiverem [data-wishlist-link]): só aparece se o painel tiver o link e o recurso estiver ligado.
  document.querySelectorAll('[data-wishlist-link]').forEach((a) => {
    if (settings.wishlistUrl && featureOn('wishlist')) { a.href = settings.wishlistUrl; a.hidden = false; }
  });
}
start();
