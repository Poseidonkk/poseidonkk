// Contador de visitas simples: uma chamada por sessão, sem cookies e sem guardar IP (o servidor só soma por dia).
// Não conta em localhost nem de quem ativou "Não rastrear" no navegador.

import { API_URL } from './api.js';

export function trackVisit() {
  try {
    if (!API_URL || navigator.doNotTrack === '1' || /^(localhost|127\.|\[::1\])/.test(location.hostname)) return;
    if (sessionStorage.getItem('pk-hit')) return;
    sessionStorage.setItem('pk-hit', '1');
    const today = new Date().toISOString().slice(0, 10);
    const unique = localStorage.getItem('pk-seen') !== today;
    if (unique) localStorage.setItem('pk-seen', today);
    fetch(`${API_URL}/api/hit${unique ? '?u=1' : ''}`, { method: 'POST', mode: 'no-cors', keepalive: true }).catch(() => {});
  } catch { /* sem armazenamento: não conta */ }
}
