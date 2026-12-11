// Fundo em degradê com as cores do jogo em destaque (muda junto com o rodízio do hero).
// As cores vêm de uma miniatura da própria imagem do jogo; se não der para ler (rede, CORS), usa a cor gerada do jogo.
// O visitante liga/desliga pelo botão do grupo "Tema"; o painel admin pode remover o recurso (aí o botão some).
import { featureOn, state } from './store.js';
import { hue, resized, reduceMotion } from './util.js';

const KEY = 'pk-glow';
const root = document.documentElement;
const safeGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const safeSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* modo privado */ } };

const cache = new Map(); // id → [corA, corB]
const hsl = (h, s, l) => `hsl(${Math.round(h)} ${Math.round(s)}% ${Math.round(l)}%)`;

// Cor "de reserva": a mesma matiz usada na capa gerada do jogo.
const fallback = (g) => { const h = hue(g); return [hsl(h, 70, 52), hsl((h + 38) % 360, 70, 52)]; };

function fromPixels(data) {
  const BINS = 12, bins = Array.from({ length: BINS }, () => ({ w: 0, s: 0, l: 0, h: 0, x: 0, y: 0 }));
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
    if (data[i + 3] < 200 || d < 0.08 || l < 0.1 || l > 0.92) continue; // ignora cinzas, preto e branco
    const s = d / (1 - Math.abs(2 * l - 1));
    let hh = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    hh = (hh * 60 + 360) % 360;
    const wgt = s * (1 - Math.abs(2 * l - 1)) + 0.02; // cores vivas pesam mais
    const bin = bins[Math.floor(hh / (360 / BINS)) % BINS];
    bin.w += wgt; bin.s += s * wgt; bin.l += l * wgt;
    bin.x += Math.cos((hh * Math.PI) / 180) * wgt; bin.y += Math.sin((hh * Math.PI) / 180) * wgt;
  }
  const ranked = bins.filter((b) => b.w > 0).sort((a, b) => b.w - a.w);
  if (!ranked.length) return null;
  const toColor = (b) => {
    const hh = ((Math.atan2(b.y, b.x) * 180) / Math.PI + 360) % 360;
    return [hh, Math.min(85, Math.max(55, (b.s / b.w) * 100)), Math.min(58, Math.max(42, (b.l / b.w) * 100))];
  };
  const a = toColor(ranked[0]);
  const far = ranked.slice(1).find((b) => { const d = Math.abs(toColor(b)[0] - a[0]); return Math.min(d, 360 - d) >= 40; });
  const bb = far ? toColor(far) : [(a[0] + 38) % 360, a[1], a[2]]; // sem segunda cor distinta: vizinha na roda de cores
  return [hsl(...a), hsl(...bb)];
}

function sample(src) {
  return new Promise((resolve) => {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.referrerPolicy = 'no-referrer';
    const t = setTimeout(() => resolve(null), 5000);
    im.onload = () => {
      clearTimeout(t);
      try {
        const c = document.createElement('canvas');
        c.width = 32; c.height = 18;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(im, 0, 0, 32, 18);
        resolve(fromPixels(ctx.getImageData(0, 0, 32, 18).data));
      } catch { resolve(null); } // canvas "contaminado" (sem CORS)
    };
    im.onerror = () => { clearTimeout(t); resolve(null); };
    im.src = src;
  });
}

async function colorsOf(g) {
  if (cache.has(g.id)) return cache.get(g.id);
  const src = g.header_image || g.cover_image;
  const found = src ? await sample(resized(src, 64)) : null;
  const colors = found || fallback(g);
  cache.set(g.id, colors);
  return colors;
}

// Intensidade escolhida pelo visitante (barra do seletor de cor): 0 = intensidade atual do site, 100 = multiplicador do admin.
const LEVEL = 'pk-glow-level';
export const glowAvailable = () => featureOn('bgGlow') && featureOn('glowSlider') && featureOn('accentPicker');
export function getGlowLevel() {
  const n = Number(safeGet(LEVEL));
  return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : 0;
}
// k = quanto o brilho multiplica; s = quanto o degradê cresce (em telas enormes o efeito também fica maior, não só mais forte).
function applyLevel(pct) {
  const boost = Math.min(10, Math.max(1, Number(state.glowBoost) || 3));
  const k = glowAvailable() ? 1 + (boost - 1) * (pct / 100) : 1;
  layer?.style.setProperty('--glow-k', k.toFixed(3));
  layer?.style.setProperty('--glow-s', (1 + (k - 1) * 0.35).toFixed(3));
}
export function setGlowLevel(pct) {
  safeSet(LEVEL, String(pct));
  applyLevel(pct);
}
// ---------- Movimento do fundo ----------
// Três modos, escolhidos pelo visitante no painel do seletor de cor (e guardados no navegador):
//   'pulse'  – as duas regiões respiram em fases opostas (CSS puro; ajustes em features.css, variáveis --pulse-*);
//   'cursor' – o degradê acompanha o mouse com um deslocamento pequeno e amortecido (só com mouse; ajustes logo abaixo);
//   'still'  – fundo parado.
// Com "reduzir movimento" (sistema ou botão do rodapé) o fundo fica parado; em telas de toque o modo cursor vira pulsação.
export const GLOW_MOTION = {
  default: 'pulse',   // modo inicial de quem nunca escolheu
  amplitude: 85,      // deslocamento máximo da região A, em px (a região B anda 70% disso, no sentido oposto); acima de ~100 pode aparecer borda
  stiffness: 0.03,    // "mola": maior = segue o cursor mais rápido
  damping: 0.86,      // atrito por quadro: menor = para mais depressa; maior = desliza mais
};
const MOTION_KEY = 'pk-glow-motion';
const MODES = ['still', 'cursor', 'pulse'];
const coarse = () => matchMedia('(hover: none), (pointer: coarse)').matches;
export const glowMotionModes = () => (coarse() ? ['still', 'pulse'] : MODES);
export const glowMotionLocked = () => reduceMotion();
export function getGlowMotion() {
  const v = safeGet(MOTION_KEY);
  const m = MODES.includes(v) ? v : GLOW_MOTION.default;
  return m === 'cursor' && coarse() ? 'pulse' : m;
}
let kids = null, raf = 0, tx = 0, ty = 0, px = 0, py = 0, vx = 0, vy = 0, last = 0;
function frame(now) {
  raf = 0;
  if (!kids || !root.classList.contains('has-glow') || document.hidden) return;
  const dt = Math.min(2, (now - last) / 16.7 || 1);
  last = now;
  vx = (vx + (tx - px) * GLOW_MOTION.stiffness * dt) * GLOW_MOTION.damping ** dt;
  vy = (vy + (ty - py) * GLOW_MOTION.stiffness * dt) * GLOW_MOTION.damping ** dt;
  px += vx * dt; py += vy * dt;
  const A = GLOW_MOTION.amplitude;
  kids[0].style.transform = `translate3d(${(px * A).toFixed(2)}px, ${(py * A).toFixed(2)}px, 0)`;
  kids[1].style.transform = `translate3d(${(-px * A * 0.7).toFixed(2)}px, ${(-py * A * 0.7).toFixed(2)}px, 0)`;
  const settled = Math.abs(tx - px) < 0.0008 && Math.abs(ty - py) < 0.0008 && Math.abs(vx) < 0.0008 && Math.abs(vy) < 0.0008;
  if (!settled) raf = requestAnimationFrame(frame); // parado = sem custo
}
const kick = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };
const onMove = (e) => {
  if (e.pointerType && e.pointerType !== 'mouse') return;
  tx = (e.clientX / innerWidth - 0.5) * 2;
  ty = (e.clientY / innerHeight - 0.5) * 2;
  kick();
};
const onLeave = () => { tx = 0; ty = 0; kick(); };
function applyMotion() {
  if (!layer) return;
  const mode = reduceMotion() ? 'still' : getGlowMotion();
  root.dataset.glowMotion = mode;
  removeEventListener('pointermove', onMove);
  document.removeEventListener('mouseleave', onLeave);
  cancelAnimationFrame(raf); raf = 0;
  tx = ty = px = py = vx = vy = 0;
  kids?.forEach((k) => { k.style.transform = ''; });
  if (mode === 'cursor') {
    addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('mouseleave', onLeave);
  }
}
window.addEventListener('pk-motion', () => applyMotion()); // "reduzir animações" muda o fundo na hora
export function setGlowMotion(mode) {
  if (!MODES.includes(mode)) return;
  safeSet(MOTION_KEY, mode);
  applyMotion();
  window.dispatchEvent(new Event('pk-glow-motion'));
}

export const glowOn = () => safeGet(KEY) !== 'off';
const wanted = () => featureOn('bgGlow') && safeGet(KEY) !== 'off';
let layer = null, current = null, token = 0;

async function paint(g) {
  if (!layer || !g) return;
  current = g;
  const mine = ++token;
  const [a, b] = await colorsOf(g);
  if (mine !== token) return; // chegou outro destaque enquanto lia as cores
  // Telas de toque: a cor não "escorre" (animar --glow-a/--glow-b repinta os dois degradês grandes a cada quadro por 1 s).
  // O fundo apaga rápido, troca a cor e volta (só opacidade, que roda na GPU).
  if (coarse() && root.classList.contains('has-glow') && layer.style.getPropertyValue('--glow-a')) {
    layer.classList.add('is-swap');
    await new Promise((r) => setTimeout(r, 240));
    if (mine !== token) return;
    layer.style.setProperty('--glow-a', a);
    layer.style.setProperty('--glow-b', b);
    requestAnimationFrame(() => layer.classList.remove('is-swap'));
    return;
  }
  layer.style.setProperty('--glow-a', a);
  layer.style.setProperty('--glow-b', b);
  root.classList.toggle('has-glow', wanted());
}

export function initGlow() {
  layer = document.getElementById('pageGlow');
  if (layer && !layer.children.length) { // duas camadas independentes (uma por região de cor), criadas aqui para valer em qualquer página
    kids = [document.createElement('i'), document.createElement('i')];
    kids[0].className = 'page-glow__a'; kids[1].className = 'page-glow__b';
    layer.append(...kids);
  }
  applyMotion();
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change', applyMotion);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && root.dataset.glowMotion === 'cursor') kick(); });
  const btn = document.getElementById('glowBtn');
  if (!layer) return;
  applyLevel(getGlowLevel());
  const available = featureOn('bgGlow');
  if (btn) btn.hidden = !available; // desligado no admin: o botão some do site
  if (!available) { root.classList.remove('has-glow'); return; }

  const sync = () => {
    const on = safeGet(KEY) !== 'off';
    btn?.setAttribute('aria-pressed', String(on));
    btn?.setAttribute('aria-label', on ? 'Desligar fundo com as cores do destaque' : 'Ligar fundo com as cores do destaque');
    btn?.setAttribute('title', on ? 'Fundo com as cores do destaque: ligado' : 'Fundo com as cores do destaque: desligado');
    root.classList.toggle('has-glow', on && !!current);
  };
  btn?.addEventListener('click', () => {
    safeSet(KEY, safeGet(KEY) === 'off' ? 'on' : 'off');
    sync();
    window.dispatchEvent(new Event('pk-glow-toggled'));
  });
  window.addEventListener('pk-hero', (e) => paint(e.detail));
  sync();
}
