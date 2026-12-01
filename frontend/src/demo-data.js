// Jogos fictícios, usados só no modo demonstração (quando config.js está sem apiUrl).
// Nenhuma imagem: as capas são geradas por CSS.

const g = (id, name, extra) => ({
  id, name, steam_app_id: null, developer: 'Estúdio Fictício', publisher: 'Editora Fictícia',
  description: 'Texto de exemplo. Em uso real, a descrição vem da Steam e aparece aqui em português.',
  cover_image: null, header_image: null, steam_url: null, release_date: null, rating: null, comment: null,
  status: 'backlog', is_favorite: false, is_featured: false, completed_100: false,
  hours_played: null, hours_source: 'manual', started_at: null, finished_at: null,
  created_at: `2025-01-${String(30 - id).padStart(2, '0')} 12:00:00`, genres: [], ...extra,
});

export const DEMO_GAMES = [
  g(1, 'Abismo Cobalto', { hue: 215, rating: 9.5, status: 'completed', is_favorite: true, is_featured: true, completed_100: true, release_date: '2023-03-14', genres: ['RPG de ação', 'Aventura'], hours_played: 62, started_at: '2024-02-02', comment: 'Um jogo que entende o silêncio. As últimas três horas valem o jogo inteiro.' }),
  g(2, 'Marés de Ferro', { hue: 200, rating: 9.0, status: 'completed', release_date: '2022-06-02', genres: ['Estratégia'], hours_played: 88, started_at: '2023-05-10', finished_at: '2023-08-19', comment: 'Cada decisão pesa. Terminei querendo recomeçar com outra facção.' }),
  g(3, 'Último Farol', { hue: 160, rating: 8.8, status: 'completed', is_favorite: true, completed_100: true, release_date: '2021-10-21', genres: ['Aventura', 'Narrativo'], hours_played: 14, finished_at: '2022-01-07' }),
  g(4, 'Corvo & Cinzas', { hue: 300, rating: 8.5, status: 'playing', release_date: '2024-02-15', genres: ['Soulslike', 'Ação'], hours_played: 41, started_at: '2025-01-03', comment: 'Difícil na medida certa. Ainda no terceiro chefe.' }),
  g(5, 'Neon Réquiem', { hue: 330, rating: 8.0, status: 'completed', release_date: '2020-11-12', genres: ['Ação'], hours_played: 19 }),
  g(6, 'Vale dos Ecos', { hue: 140, rating: 9.2, status: 'completed', is_favorite: true, completed_100: true, release_date: '2019-04-08', genres: ['Puzzle', 'Indie'], hours_played: 23, finished_at: '2021-03-30' }),
  g(7, 'Rota 9', { hue: 25, rating: 7.2, status: 'abandoned', release_date: '2018-09-20', genres: ['Corrida'], hours_played: 6 }),
  g(8, 'Sal e Vento', { hue: 80, status: 'playing', release_date: '2023-08-01', genres: ['Indie', 'Aventura'], hours_played: 3 }),
  g(9, 'Pico Sombrio', { hue: 0, rating: 6.5, status: 'abandoned', release_date: '2022-10-28', genres: ['Terror'] }),
  g(10, 'Oráculo', { hue: 260, status: 'backlog', release_date: '2024-09-05', genres: ['RPG'] }),
  g(11, 'Fábrica Doze', { hue: 120, rating: 8.3, status: 'completed', is_favorite: true, release_date: '2021-05-18', genres: ['Simulação', 'Estratégia'], hours_played: 120, started_at: '2022-02-01', finished_at: '2022-04-14' }),
  g(12, 'Luz Residual', { hue: 190, rating: 9.1, status: 'completed', is_favorite: true, completed_100: true, release_date: '2020-02-27', genres: ['Plataforma', 'Indie'], hours_played: 31, finished_at: '2020-05-02' }),
];
