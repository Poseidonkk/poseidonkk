import { reduceMotion } from './util.js';
// Efeitos ligados à rolagem. Cada um acontece uma vez só e tem função clara:
// entrada das seções, contagem dos números do resumo, barras das estatísticas,
// estado do cabeçalho e seção atual no menu. Nada aqui roda ao filtrar ou pesquisar.

const reduce = () => reduceMotion();
const easeOut = (t) => 1 - (1 - t) ** 3;

function countUp(el) {
  const to = Number(el.dataset.count);
  const dec = Number(el.dataset.dec || 0);
  if (!Number.isFinite(to) || reduce()) return;
  const fmt = (n) => (dec ? n.toFixed(dec).replace('.', ',') : String(Math.round(n)));
  const t0 = performance.now();
  const dur = 900;
  const tick = (now) => {
    const k = Math.min(1, (now - t0) / dur);
    el.textContent = fmt(to * easeOut(k));
    if (k < 1) requestAnimationFrame(tick);
  };
  el.textContent = fmt(0);
  requestAnimationFrame(tick);
}

export function initScrollEffects() {
  const targets = [...document.querySelectorAll('[data-reveal]')];

  if ('IntersectionObserver' in window && !reduce()) {
    document.documentElement.classList.add('js-reveal');
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          e.target.classList.add('in');
          e.target.querySelectorAll('[data-count]').forEach(countUp);
          io.unobserve(e.target);
        }
      },
      // threshold 0: aparece assim que a borda de cima da seção entra na tela. Com uma fração (ex.: 10%), seções muito altas
      // (lista de desejos com dezenas de jogos no celular, ~6500px) ficavam invisíveis por centenas de pixels de rolagem.
      { rootMargin: '0px 0px -3% 0px', threshold: 0 },
    );
    targets.forEach((t) => io.observe(t));
  } else {
    targets.forEach((t) => t.classList.add('in'));
  }

  // "Reduzir animações" ligado com a página aberta: tudo que esperava a rolagem aparece de uma vez.
  window.addEventListener('pk-motion', () => { if (reduce()) targets.forEach((t) => t.classList.add('in')); });

  // Cabeçalho: ganha borda e mais fundo depois que a página rola.
  const bar = document.querySelector('.topbar');
  // Cada seção pode ter vários links (barra, menu da marca, menu do celular): todos ficam marcados juntos.
  const links = new Map();
  document.querySelectorAll('.nav a[href^="#"], .brand__panel a[href^="#"], .mnav > a[href^="#"]').forEach((a) => {
    const id = a.getAttribute('href').slice(1);
    links.set(id, [...(links.get(id) || []), a]);
  });
  const all = () => links.forEach((l) => l.forEach((a) => a.removeAttribute('aria-current')));
  const mark = (id) => { all(); links.get(id)?.forEach((a) => a.setAttribute('aria-current', 'true')); };
  const onScroll = () => {
    bar.classList.toggle('is-scrolled', window.scrollY > 12);
    if (window.scrollY < 240) all(); // no topo, nenhuma seção marcada
    // No fim da página o bloco de redes (no rodapé) nunca chega ao meio da tela: marca "Redes" ali.
    const redes = links.get('socials')?.[0];
    if (redes && !redes.hidden && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 6) mark('socials');
  };
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // Menu: marca a seção que está na tela.
  if ('IntersectionObserver' in window && links.size) {
    const spy = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (links.has(e.target.id) && e.isIntersecting) mark(e.target.id);
        }
      },
      { rootMargin: '-35% 0px -55% 0px' },
    );
    links.forEach((_, id) => { const s = document.getElementById(id); if (s) spy.observe(s); });
  }
}

// O nome gigante do rodapé sempre cabe na largura disponível, em qualquer tela (de celular a ultrawide).
// Mede o texto com um tamanho de referência e escala para preencher a largura; refaz ao redimensionar e quando a fonte carrega.
export function initFooterMark() {
  const mark = document.getElementById('footerMark');
  const text = mark?.firstElementChild;
  if (!text) return;
  const REF = 100;
  const fit = () => {
    const avail = mark.clientWidth;
    if (!avail) return;
    mark.style.setProperty('--mark-size', `${REF}px`);
    const w = text.getBoundingClientRect().width;
    if (w) mark.style.setProperty('--mark-size', `${Math.floor((REF * avail * 0.985) / w * 10) / 10}px`);
  };
  fit();
  let lastW = mark.clientWidth;
  new ResizeObserver(() => { if (mark.clientWidth !== lastW) { lastW = mark.clientWidth; fit(); } }).observe(mark);
  document.fonts?.ready.then(fit);
}
