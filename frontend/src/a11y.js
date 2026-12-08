// Acessibilidade: botão "Reduzir animações" no rodapé (vale além da configuração do sistema).
const KEY = 'pk-motion';

export const motionReduced = () => document.documentElement.dataset.motion === 'reduce';

// Liga/desliga "reduzir animações" (rodapé e menu de cor usam o mesmo caminho). Recarrega para valer em tudo.
export function toggleMotion() {
  const on = !motionReduced();
  if (on) document.documentElement.dataset.motion = 'reduce'; else delete document.documentElement.dataset.motion;
  try { on ? localStorage.setItem(KEY, 'reduce') : localStorage.removeItem(KEY); } catch { /* sem armazenamento */ }
  location.reload();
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
  btn.addEventListener('click', toggleMotion);
}
