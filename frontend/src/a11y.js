// Acessibilidade: botão "Reduzir animações" no rodapé (vale além da configuração do sistema).
const KEY = 'pk-motion';

export const motionReduced = () => document.documentElement.dataset.motion === 'reduce';

// Liga/desliga "reduzir animações" (rodapé e menu de cor usam o mesmo caminho). Na página inicial recarrega, porque o
// carrossel, o fundo e as entradas por rolagem são montados em JavaScript; nas demais páginas o CSS já resolve, sem piscar.
export function toggleMotion() {
  const on = !motionReduced();
  if (on) document.documentElement.dataset.motion = 'reduce'; else delete document.documentElement.dataset.motion;
  try { on ? localStorage.setItem(KEY, 'reduce') : localStorage.removeItem(KEY); } catch { /* sem armazenamento */ }
  if (document.getElementById('hero')) location.reload();
  else window.dispatchEvent(new Event('pk-motion'));
}

export function initMotionToggle() {
  const btn = document.getElementById('motionBtn');
  if (!btn) return;
  const sync = () => {
    const off = document.documentElement.dataset.motion === 'reduce';
    btn.setAttribute('aria-pressed', String(off));
    btn.textContent = off ? 'Retomar animações' : 'Reduzir animações';
    btn.title = off ? 'Volta a ligar as animações, a rolagem suave e o carrossel automático' : 'Desliga animações, rolagem suave e o carrossel automático';
  };
  sync();
  window.addEventListener('pk-motion', sync);
  btn.addEventListener('click', toggleMotion);
}
