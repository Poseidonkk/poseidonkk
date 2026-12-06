// Acessibilidade: botão "Reduzir animações" no rodapé (vale além da configuração do sistema).
const KEY = 'pk-motion';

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
  btn.addEventListener('click', () => {
    const on = document.documentElement.dataset.motion !== 'reduce';
    if (on) document.documentElement.dataset.motion = 'reduce'; else delete document.documentElement.dataset.motion;
    try { on ? localStorage.setItem(KEY, 'reduce') : localStorage.removeItem(KEY); } catch { /* sem armazenamento */ }
    sync();
    // O carrossel e o destaque leem a preferência ao montar: recarrega para valer em tudo.
    location.reload();
  });
}
