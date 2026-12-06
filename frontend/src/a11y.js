// Acessibilidade: botão "Reduzir animações" no rodapé (vale além da configuração do sistema).
const KEY = 'pk-motion';

export function initMotionToggle() {
  const btn = document.getElementById('motionBtn');
  if (!btn) return;
  const sync = () => btn.setAttribute('aria-pressed', String(document.documentElement.dataset.motion === 'reduce'));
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
