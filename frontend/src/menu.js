// Menu suspenso do celular: abre sob a barra superior, fecha ao escolher um item, tocar fora ou apertar Esc.
export function initMobileNav() {
  const btn = document.getElementById('menuBtn');
  const panel = document.getElementById('mobileNav');
  if (!btn || !panel) return;
  const topbar = btn.closest('.topbar');
  let open = false;

  const set = (next, restoreFocus = false) => {
    open = next;
    btn.setAttribute('aria-expanded', String(open));
    btn.setAttribute('aria-label', open ? 'Fechar menu' : 'Abrir menu');
    topbar.classList.toggle('menu-open', open);
    if (open) { panel.hidden = false; requestAnimationFrame(() => panel.classList.add('is-open')); }
    else {
      panel.classList.remove('is-open');
      const done = () => { if (!open) panel.hidden = true; };
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) done(); else setTimeout(done, 200);
      if (restoreFocus) btn.focus();
    }
  };

  btn.addEventListener('click', () => set(!open));
  panel.addEventListener('click', (e) => { if (e.target.closest('a')) set(false); });
  document.addEventListener('pointerdown', (e) => { if (open && !topbar.contains(e.target)) set(false); });
  document.addEventListener('keydown', (e) => { if (open && e.key === 'Escape') set(false, true); });
  // Ao voltar para a tela larga o menu some e o estado é zerado.
  matchMedia('(min-width: 721px)').addEventListener('change', (e) => { if (e.matches && open) set(false); });
}
