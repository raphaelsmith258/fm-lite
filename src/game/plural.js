// 3.0.1: "1 goal", not "1 goals". pl(n, 'goals') → 'goal' when n is 1 (or '1'), the word as given otherwise.
const SINGULAR = { games: 'game', goals: 'goal', wins: 'win', draws: 'draw', matches: 'match', points: 'point', players: 'player', days: 'day', weeks: 'week', seasons: 'season', assists: 'assist', apps: 'app', deals: 'deal' };
export const pl = (n, word) => (Number(n) === 1 ? SINGULAR[word] || word : word);
