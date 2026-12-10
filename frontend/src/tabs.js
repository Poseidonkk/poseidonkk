// Abas simples por endereço (#sobre, #privacidade): cada aba é uma seção [data-tabpanel] dentro de [data-tabs].
// Sem JavaScript, as duas seções aparecem uma depois da outra e os links continuam funcionando.
export function initTabs() {
  const root = document.querySelector('[data-tabs]');
  if (!root) return;
  const panels = [...root.querySelectorAll('[data-tabpanel]')];
  const tabs = [...root.querySelectorAll('[data-tab]')];
  const ids = panels.map((p) => p.id);
  const reduce = () => document.documentElement.dataset.motion === 'reduce' || matchMedia('(prefers-reduced-motion: reduce)').matches;

  const show = (id, { scroll = false } = {}) => {
    const target = ids.includes(id) ? id : ids[0];
    panels.forEach((p) => { p.hidden = p.id !== target; });
    tabs.forEach((t) => { const on = t.dataset.tab === target; if (on) t.setAttribute('aria-current', 'true'); else t.removeAttribute('aria-current'); });
    document.querySelectorAll('[data-tab-link]').forEach((a) => { if (a.dataset.tabLink === target) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    if (scroll) root.scrollIntoView({ behavior: reduce() ? 'auto' : 'smooth', block: 'start' });
    return target;
  };

  // Clique em qualquer link para uma aba (aba, menu do topo, rodapé): troca o painel e acerta o endereço sem empilhar histórico.
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href^="#"]');
    const id = a?.getAttribute('href').slice(1);
    if (!a || !ids.includes(id) || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    history.replaceState(null, '', `#${show(id, { scroll: true })}`);
  });
  addEventListener('hashchange', () => show(location.hash.slice(1), { scroll: true }));
  show(location.hash.slice(1));
}
