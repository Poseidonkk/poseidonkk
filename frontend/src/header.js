// Cabeçalho compartilhado por todas as páginas do site (a inicial e as secundárias).
// Fica num único lugar para as páginas novas nascerem com o mesmo cabeçalho. Os links da barra, do menu da marca
// e do celular são preenchidos depois por navigation.js.
const HEADER_HTML = `
    <div class="wrap topbar__in">
      <div class="brand">
        <a class="brand__home" href="./" aria-label="Poseidonkk, início">
          <img class="brand__logo" id="brandLogo" src="./logo.png" alt="" width="48" height="48">
        </a>
        <a class="brand__txt brand__link" href="./" tabindex="-1" aria-hidden="true"><b>Poseidonkk</b><small>Game Library</small></a>
        <button type="button" class="brand__txt brand__btn" id="brandBtn" aria-haspopup="true" aria-expanded="false" aria-controls="brandMenu" aria-label="Menu do site">
          <span class="brand__name"><b>Poseidonkk</b><small>Game Library</small></span>
          <svg class="brand__caret" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
        </button>
        <nav class="brand__panel" id="brandMenu" aria-label="Menu do site"></nav>
      </div>

      <button type="button" class="search-btn" id="searchToggle" data-only-home aria-label="Pesquisar" aria-expanded="false" aria-controls="search">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
        <i class="search-btn__dot" aria-hidden="true"></i>
      </button>

      <button type="button" class="menu-btn" id="menuBtn" aria-label="Abrir menu" aria-expanded="false" aria-controls="mobileNav">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path class="menu-btn__a" d="M4 7h16"/><path class="menu-btn__b" d="M4 12h16"/><path class="menu-btn__c" d="M4 17h16"/></svg>
      </button>

      <nav class="nav" aria-label="Seções desta página"></nav>
      <div class="navmore" id="navMore">
        <button type="button" class="navmore__btn" id="navMoreBtn" aria-haspopup="true" aria-expanded="false" aria-controls="navMorePanel">Seções
          <svg class="navmore__caret" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
        </button>
        <nav class="navmore__panel" id="navMorePanel" aria-label="Seções desta página"></nav>
      </div>

      <div class="tools">
        <label class="search" data-only-home>
          <span class="search__box">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
          <input id="search" type="search" placeholder="Pesquisar na biblioteca" aria-label="Pesquisar jogos" autocomplete="off" spellcheck="false">
          <kbd aria-hidden="true">/</kbd>
          </span>
        </label>

        <div class="seg" role="group" aria-label="Layout dos cards" data-only-home>
          <button type="button" data-layout="grid" aria-pressed="true" aria-label="Cards verticais" title="Cards verticais">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="4" y="3" width="7" height="18" rx="2"/><rect x="13" y="3" width="7" height="18" rx="2"/></svg>
          </button>
          <button type="button" data-layout="covers" aria-pressed="false" aria-label="Só capas" title="Só capas">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/></svg>
          </button>
          <button type="button" data-layout="list" aria-pressed="false" aria-label="Cards horizontais" title="Cards horizontais">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/></svg>
          </button>
        </div>

        <div class="accent" id="accent" hidden>
          <button type="button" class="accent__btn" aria-label="Cor de destaque" aria-haspopup="true" aria-expanded="false" title="Cor de destaque">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.9-.9 1.9-1.8 0-.5-.2-.9-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4C21 6.4 17 3 12 3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="7.5" cy="11" r="1.3"/><circle cx="10.5" cy="7" r="1.3"/><circle cx="15" cy="7.5" r="1.3"/></svg>
            <i class="accent__dot" aria-hidden="true"></i>
          </button>
          <div class="accent__pop" role="group" aria-label="Escolher cor de destaque"></div>
        </div>

        <div class="seg" role="group" aria-label="Tema">
          <button type="button" data-theme-btn="dark" aria-pressed="true" aria-label="Tema escuro" title="Escuro">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/></svg>
          </button>
          <button type="button" data-theme-btn="amoled" aria-pressed="false" aria-label="Tema AMOLED" title="AMOLED">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="8"/></svg>
          </button>
          <button type="button" data-theme-btn="light" aria-pressed="false" aria-label="Tema claro" title="Claro">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
          </button>
          <button type="button" class="seg__glow" id="glowBtn" aria-pressed="true" aria-label="Desligar fundo com as cores do destaque" title="Fundo com as cores do destaque: ligado" hidden>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3z"/><path d="M19 15l.8 1.9 1.9.8-1.9.8L19 20.4l-.8-1.9-1.9-.8 1.9-.8L19 15z"/></svg>
          </button>
        </div>
      </div>
    </div>
    <nav class="mnav" id="mobileNav" aria-label="Seções" hidden>
      <div class="mnav__tools" id="mnavTools"></div>
    </nav>
`;

export function mountHeader() {
  const el = document.getElementById('topbar');
  if (el && !el.firstElementChild) el.innerHTML = HEADER_HTML;
}
