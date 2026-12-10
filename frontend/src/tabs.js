// Abas simples por endereço (#sobre, #privacidade): cada aba é uma seção [data-tabpanel] dentro de [data-tabs].
// A aba ativa fica em <html data-tab="...">, que o CSS usa para mostrar só um painel (um pequeno script no <head> da página
// já define isso antes da primeira pintura). Sem JavaScript nenhum, os dois painéis aparecem um depois do outro.
export function initTabs() {
  const root = document.querySelector('[data-tabs]');
  if (!root) return;
  const panels = [...root.querySelectorAll('[data-tabpanel]')];
  const tabs = [...root.querySelectorAll('[data-tab]')];
  const ids = panels.map((p) => p.id);
  const html = document.documentElement;
  const reduce = () => html.dataset.motion === 'reduce' || matchMedia('(prefers-reduced-motion: reduce)').matches;

  const show = (id) => {
    const target = ids.includes(id) ? id : ids[0];
    html.dataset.tab = target;
    tabs.forEach((t) => { if (t.dataset.tab === target) t.setAttribute('aria-current', 'true'); else t.removeAttribute('aria-current'); });
    document.querySelectorAll('[data-tab-link]').forEach((a) => { if (a.dataset.tabLink === target) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    return target;
  };
  // Só rola quando a troca foi pedida de longe (rodapé, menu do topo) e o título da página saiu da tela; clicar nas abas não move nada.
  const reveal = (instant = false) => {
    const bar = root.querySelector('.about__tabs')?.getBoundingClientRect();
    const topbar = document.getElementById('topbar')?.getBoundingClientRect().height || 0;
    if (bar && bar.top >= topbar && bar.bottom <= innerHeight) return;
    scrollTo({ top: Math.max(0, root.getBoundingClientRect().top + scrollY - topbar - 16), behavior: instant ? 'instant' : reduce() ? 'auto' : 'smooth' });
  };

  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href^="#"]');
    const id = a?.getAttribute('href').slice(1);
    if (!a || !ids.includes(id) || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    history.replaceState(null, '', `#${show(id)}`);
    reveal();
  });
  // Endereço editado à mão (ou botão voltar): o navegador tenta rolar até o painel, com animação, assim que ele aparece.
  // Tiramos os ids dos painéis por um instante para esse pulo não acontecer, e a página volta ao título.
  addEventListener('hashchange', () => {
    panels.forEach((p) => p.removeAttribute('id'));
    show(location.hash.slice(1));
    reveal(true);
    setTimeout(() => panels.forEach((p, i) => { p.id = ids[i]; }), 400);
  });

  show(location.hash.slice(1));
  // Chegou por um link com #: o navegador tenta rolar até o painel; aqui a página abre sempre no topo, com título e abas à vista.
  if (ids.includes(location.hash.slice(1))) {
    const top = () => scrollTo({ top: 0, behavior: 'instant' }); // 'instant' vence o scroll-behavior suave da página
    top();
    addEventListener('load', top, { once: true });
  }
}
