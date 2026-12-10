// Contador de visitas simples: uma chamada por sessão, sem cookies e sem guardar IP (o servidor só soma por dia).
// Não conta em localhost, de quem ativou "Não rastrear" nem de navegadores marcados pelo dono (?naocontar).

import { API_URL } from './api.js';

export function trackVisit() {
  try {
    // Link com ?naocontar liga a exclusão neste navegador (suas próprias visitas); ?contar desliga.
    const q = new URLSearchParams(location.search);
    if (q.has('naocontar')) localStorage.setItem('pk-nocount', '1');
    if (q.has('contar')) localStorage.removeItem('pk-nocount');
    if (localStorage.getItem('pk-nocount')) return;
    if (!API_URL || navigator.doNotTrack === '1' || /^(localhost|127\.|\[::1\])/.test(location.hostname)) return;
    if (sessionStorage.getItem('pk-hit')) return;
    sessionStorage.setItem('pk-hit', '1');
    const today = new Date().toISOString().slice(0, 10);
    const unique = localStorage.getItem('pk-seen') !== today;
    if (unique) localStorage.setItem('pk-seen', today);
    fetch(`${API_URL}/api/hit${unique ? '?u=1' : ''}`, { method: 'POST', mode: 'no-cors', keepalive: true }).catch(() => {});
  } catch { /* sem armazenamento: não conta */ }
}
