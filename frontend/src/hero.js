// Hero em rodízio: o favorito (escolhido no painel) vem primeiro, com efeito reforçado e mais tempo
// na tela, seguido pelos jogos mais bem avaliados. Sem favorito, abre pelo mais bem avaliado.
// O tempo de cada slide é um temporizador próprio (pausa ao passar o mouse ou focar por teclado).

import { h, icon, img, artEl, heroSrc, fmtRating, excerpt, STATUS_LABEL } from './util.js';
import { reduceMotion } from './util.js';

const FEATURED_MS = 9000;
const NORMAL_MS = 6000;
const MAX_SLIDES = 5;

export function pickSlides(games) {
  const rated = games
    .filter((g) => g.rating != null)
    .sort((a, b) => b.rating - a.rating || b.id - a.id);
  const featured = games.find((g) => g.is_featured);
  const rest = rated.filter((g) => !featured || g.id !== featured.id);
  const list = featured ? [featured, ...rest] : rest;
  return list.slice(0, MAX_SLIDES).map((game) => ({
    game,
    featured: !!featured && game.id === featured.id,
    rank: rated.findIndex((g) => g.id === game.id) + 1,
  }));
}

function buildSlide({ game: g, featured, rank }, i, total) {
  // Fundo: a imagem do jogo preenchendo a área toda (também é o que aparece no celular).
  // Começa pela imagem horizontal, que sempre existe, e troca pela versão grande da Steam se ela carregar.
  // Primeiro plano (só no desktop): a capa vertical.
  const wide = g.header_image || g.cover_image;
  const big = heroSrc(g);
  const bgSrc = wide || big;
  const bg = img(bgSrc, { eager: true, w: 1600, sizes: '100vw', fallbacks: [g.cover_image, big].filter((u) => u && u !== bgSrc) });
  if (bg) {
    // Imagem pequena esticada ficaria serrilhada: suaviza só nesse caso.
    bg.addEventListener('load', () => bg.classList.toggle('is-lowres', bg.naturalWidth < 1000));
    if (big && big !== bgSrc) {
      const probe = new Image();
      probe.referrerPolicy = 'no-referrer';
      probe.onload = () => { if (probe.naturalWidth >= 1000) bg.src = big; };
      probe.src = big;
    }
  }
  const posterSrc = g.cover_image || g.header_image || big;
  const poster = img(posterSrc, { eager: true, w: 420, fallbacks: [g.header_image, g.cover_image].filter((u) => u && u !== posterSrc) });
  const idx = `${String(i + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;

  const body = [
    h('div', { class: 'slide__top' },
      featured
        ? h('span', { class: 'eyebrow' }, icon('heart', 13), 'Favorito · destaque principal')
        : h('span', { class: 'eyebrow' }, rank ? `Top ${rank} · mais bem avaliados` : 'Destaque'),
      total > 1 && h('span', { class: 'slide__idx', 'aria-hidden': 'true' }, idx)),
    h('h2', { class: 'slide__title' }, g.name),
    // Sempre presente (vazio quando não há comentário) para reservar o mesmo espaço e manter nota, gêneros e botões na mesma posição em todos os slides.
    g.comment ? h('p', { class: 'slide__quote' }, `“${excerpt(g.comment, 220)}”`) : h('p', { class: 'slide__quote is-empty', 'aria-hidden': 'true' }),
    h('div', { class: 'slide__meta' },
      g.rating != null && h('span', { class: 'slide__rating' }, fmtRating(g.rating), h('small', null, ' /10')),
      ...g.genres.slice(0, 3).map((name) => h('span', { class: 'pill' }, name)),
      !g.genres.length && h('span', { class: 'pill' }, STATUS_LABEL[g.status])),
    h('div', { class: 'slide__actions' },
      h('a', { class: 'btn btn--primary', href: `#/jogo/${g.id}` }, 'Ver detalhes'),
      g.steam_url && h('a', { class: 'btn btn--ghost', href: g.steam_url, target: '_blank', rel: 'noopener noreferrer' }, 'Abrir na Steam')),
  ].filter(Boolean);
  body.forEach((el, k) => el.style.setProperty('--k', k));

  return h(
    'article',
    { class: `slide${featured ? ' is-featured' : ''}`, role: 'group', 'aria-roledescription': 'slide', 'aria-label': `${i + 1} de ${total}` },
    h('div', { class: 'slide__art' }, artEl(g), bg),
    h('div', { class: 'slide__shade' }),
    h('div', { class: 'slide__aura' }),
    h('div', { class: 'slide__body' }, body),
    h('div', { class: 'slide__poster', 'aria-hidden': 'true' },
      h('div', { class: 'slide__poster-in' }, artEl(g), poster, h('span', { class: 'slide__foil' }))),
  );
}

export function mountHero(root, games) {
  const items = pickSlides(games);
  if (!items.length) {
    root.hidden = true;
    return;
  }

  const slides = items.map((it, i) => buildSlide(it, i, items.length));
  const multiple = items.length > 1;
  let index = 0;
  let playing = multiple && !reduceMotion(); // gira sozinho (salvo com "reduzir animações"); o botão de pausa fica sempre disponível
  let timer = null;
  let startedAt = 0;
  let remaining = 0;
  let held = false; // mouse em cima ou foco por teclado: segura o tempo
  let hoverIgnored = false;
  let dragging = false; // arrastando com mouse ou dedo: segura o tempo

  const tabs = items.map((it, i) =>
    h(
      'button',
      {
        type: 'button', class: `tab${it.featured ? ' tab--fav' : ''}`,
        'aria-label': `Destaque ${i + 1} de ${items.length}: ${it.featured ? 'favorito, ' : ''}${it.game.name}`,
        onclick: () => go(i),
      },
      h('span', { class: 'tab__track' }, h('span', { class: 'tab__fill' })),
    ),
  );

  const toggle = h('button', {
    type: 'button',
    class: 'hero__toggle',
    onclick: () => {
      playing = !playing;
      hoverIgnored = playing; // acabou de dar play com o mouse em cima: não segurar até sair
      sync();
      restart();
    },
  });
  const pager = h('div', { class: 'hero__pager', role: 'group', 'aria-label': 'Escolher destaque' }, tabs, toggle);
  const stage = h('div', { class: 'hero__stage', 'aria-live': 'off' }, slides, multiple && pager);

  function sync() {
    slides.forEach((s, i) => {
      const on = i === index;
      s.classList.toggle('is-active', on);
      s.setAttribute('aria-hidden', String(!on));
      s.inert = !on;
      if (on) tabs[i].setAttribute('aria-current', 'true');
      else tabs[i].removeAttribute('aria-current');
    });
    stage.classList.toggle('is-featured', items[index].featured);
    window.dispatchEvent(new CustomEvent('pk-hero', { detail: items[index].game })); // o fundo em degradê acompanha o destaque
    stage.classList.toggle('is-stopped', !playing);
    toggle.setAttribute('aria-label', playing ? 'Pausar rodízio' : 'Retomar rodízio');
    toggle.replaceChildren(icon(playing ? 'pause' : 'play', 16));
    stage.setAttribute('aria-live', playing ? 'off' : 'polite');
  }

  const duration = () => (items[index].featured ? FEATURED_MS : NORMAL_MS);
  const stopTimer = () => { clearTimeout(timer); timer = null; };
  // Barra de progresso: a aba ativa enche conforme o tempo do slide passa. Calculada aqui (e não em
  // animação CSS) para continuar funcionando com "reduzir movimento" e para pausar de forma exata.
  let raf = 0;
  const progress = () => {
    if (!playing) return 1; // parado: aba ativa fica cheia
    const left = held || !timer ? remaining : remaining - (performance.now() - startedAt);
    return Math.min(1, Math.max(0, 1 - left / duration()));
  };
  function paint() {
    tabs.forEach((t, i) => { t.firstChild.firstChild.style.transform = `scaleX(${i === index ? progress().toFixed(4) : 0})`; });
  }
  function loop() {
    cancelAnimationFrame(raf);
    paint();
    if (playing && !held && timer) raf = requestAnimationFrame(loop);
  }

  function arm() {
    stopTimer();
    if (playing && !held && multiple) {
      startedAt = performance.now();
      timer = setTimeout(() => go(index + 1), Math.max(0, remaining));
    }
    loop();
  }
  function restart() { remaining = duration(); arm(); }
  // "Reduzir animações" ligado/desligado em tempo real: para o rodízio automático ou volta a girar, sem recarregar.
  window.addEventListener('pk-motion', () => {
    playing = multiple && !reduceMotion();
    hoverIgnored = false;
    if (reduceMotion()) { stage.style.setProperty('--px', 0); stage.style.setProperty('--py', 0); }
    sync();
    restart();
  });

  function go(i) {
    index = (i + items.length) % items.length;
    sync();
    restart();
  }

  function updateHold() {
    const hovering = !hoverIgnored && matchMedia('(hover: hover)').matches && stage.matches(':hover');
    const keyboard = !!stage.querySelector(':focus-visible');
    const next = hovering || keyboard || dragging || document.hidden;
    if (next === held) return;
    if (next && timer) remaining -= performance.now() - startedAt;
    held = next;
    stage.classList.toggle('is-paused', held);
    arm();
  }
  stage.addEventListener('mouseenter', updateHold);
  stage.addEventListener('mouseleave', () => { hoverIgnored = false; updateHold(); });
  stage.addEventListener('focusin', updateHold);
  stage.addEventListener('focusout', () => setTimeout(updateHold, 0));
  document.addEventListener('visibilitychange', updateHold);
  pager.addEventListener('keydown', (e) => {
    const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    go(index + dir);
    tabs[index].focus();
  });

  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    let raf = 0;
    stage.addEventListener('pointermove', (e) => {
      if (raf || reduceMotion()) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const r = stage.getBoundingClientRect();
        stage.style.setProperty('--px', (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(3));
        stage.style.setProperty('--py', (((e.clientY - r.top) / r.height) * 2 - 1).toFixed(3));
      });
    });
    stage.addEventListener('pointerleave', () => { stage.style.setProperty('--px', 0); stage.style.setProperty('--py', 0); });
  }

  // Arrastar para trocar de destaque (mouse e toque). Só passa a valer depois de alguns pixels,
  // então um clique simples continua abrindo o jogo; o arrasto nunca dispara o clique.
  if (multiple) {
    const THRESHOLD = 8; // pixels até começar a contar como arrasto
    const SWIPE = 60; // pixels para trocar de slide
    let startX = 0, startY = 0, dx = 0, id = null, active = false, moved = false, dragFrame = 0;
    // O deslocamento vai direto no texto do slide ativo, no máximo uma vez por quadro. Antes era uma variável CSS no palco inteiro
    // (herdada por todos os slides), o que refazia o cálculo de estilo de tudo a cada movimento do dedo.
    const body = () => slides[index].querySelector('.slide__body');
    const paintDrag = () => { dragFrame = 0; const b = body(); if (b) b.style.transform = `translate3d(${(dx * 0.3).toFixed(1)}px, 0, 0)`; };
    const clearDrag = () => { cancelAnimationFrame(dragFrame); dragFrame = 0; slides.forEach((s) => s.querySelector('.slide__body')?.style.removeProperty('transform')); };
    stage.addEventListener('pointerdown', (e) => {
      if ((e.pointerType === 'mouse' && e.button !== 0) || e.target.closest('.hero__pager')) return;
      id = e.pointerId; startX = e.clientX; startY = e.clientY; dx = 0; active = true; moved = false;
    });
    stage.addEventListener('pointermove', (e) => {
      if (!active || e.pointerId !== id) return;
      dx = e.clientX - startX;
      if (!moved) {
        if (Math.abs(dx) < THRESHOLD || Math.abs(dx) < Math.abs(e.clientY - startY)) return;
        moved = true; dragging = true;
        try { stage.setPointerCapture(id); } catch (err) {}
        stage.classList.add('is-dragging');
        updateHold();
      }
      if (!dragFrame) dragFrame = requestAnimationFrame(paintDrag);
    });
    const finish = (e) => {
      if (!active || e.pointerId !== id) return;
      active = false;
      if (!moved) return;
      stage.classList.remove('is-dragging');
      clearDrag();
      dragging = false;
      if (e.type === 'pointerup' && Math.abs(dx) >= SWIPE) go(index + (dx < 0 ? 1 : -1));
      updateHold();
      // o clique que o navegador dispara ao soltar não pode abrir links
      const stop = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
      stage.addEventListener('click', stop, { capture: true, once: true });
      setTimeout(() => stage.removeEventListener('click', stop, { capture: true }), 0);
    };
    stage.addEventListener('pointerup', finish);
    stage.addEventListener('pointercancel', finish);
    stage.addEventListener('dragstart', (e) => e.preventDefault());
  }

  root.replaceChildren(stage);
  root.hidden = false;

  // Ajuste de altura: o destaque tem a altura de --hero-h (cabe na janela). Títulos longos encolhem só o necessário
  // para o texto caber nela, em vez de esticar o cartão e passar do fim da tela. Todos os slides ficam com a mesma altura.
  const MIN_TITLE = 30;
  function fit() {
    const limit = parseFloat(getComputedStyle(stage).minHeight) || 0;
    if (!limit) return;
    // Um único tamanho de título para todos os slides: o maior em que o slide mais "apertado" ainda cabe na altura do cartão.
    // (Antes cada título encolhia por conta própria e os slides ficavam com fontes bem diferentes entre si.)
    slides.forEach((slide) => { const t = slide.querySelector('.slide__title'); if (t) t.style.fontSize = ''; });
    let size = Infinity;
    slides.forEach((slide) => {
      const title = slide.querySelector('.slide__title'), body = slide.querySelector('.slide__body');
      if (!title || !body) return;
      let fs = parseFloat(getComputedStyle(title).fontSize);
      // Altura própria do conteúdo (soma dos blocos + espaçamentos). Não dá para medir pelo layout: os slides dividem a mesma célula,
      // então o corpo de cada um é esticado até o mais alto e a posição dos botões não diz quanto o conteúdo realmente ocupa.
      const cs = getComputedStyle(body);
      const need = () => {
        const kids = [...body.children];
        return (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0) + (parseFloat(cs.rowGap) || 0) * (kids.length - 1)
          + kids.reduce((n, el) => n + el.offsetHeight, 0);
      };
      for (let n = 0; n < 40 && need() > limit - 2 && fs > MIN_TITLE; n++) {
        fs = Math.max(MIN_TITLE, fs * 0.96);
        title.style.fontSize = `${fs.toFixed(1)}px`;
      }
      size = Math.min(size, fs);
      title.style.fontSize = '';
    });
    slides.forEach((slide) => {
      const title = slide.querySelector('.slide__title');
      if (title && Number.isFinite(size)) title.style.fontSize = `${size.toFixed(1)}px`;
      // Gêneros: só aparecem os que cabem em uma linha (nunca quebram para baixo).
      const meta = slide.querySelector('.slide__meta');
      if (meta) {
        const pills = [...meta.querySelectorAll('.pill')];
        pills.forEach((p) => p.classList.remove('is-cut'));
        const max = meta.clientWidth;
        pills.forEach((p, k) => { if (k > 0 && p.offsetLeft + p.offsetWidth > max) p.classList.add('is-cut'); });
      }
    });
  }
  let fitRaf = 0;
  const refit = () => { cancelAnimationFrame(fitRaf); fitRaf = requestAnimationFrame(fit); };
  window.addEventListener('resize', refit);
  window.addEventListener('orientationchange', refit);
  fit();
  document.fonts?.ready.then(refit);

  sync();
  restart();
}
