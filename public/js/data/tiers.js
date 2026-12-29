// Cash and tournament stakes. `point` is what one point costs.
export const CASH_TIERS = [
  { id: 'micro', name: 'Micro Cash',  point: 5,   min: 200,  max: 2000 },
  { id: 'low',   name: 'Club Cash',   point: 10,  min: 400,  max: 4000 },
  { id: 'mid',   name: 'High Stakes', point: 25,  min: 1000, max: 10000 },
  { id: 'vip',   name: 'Noir VIP',    point: 100, min: 4000, max: 40000 }
];

/*
 * Tournaments with many tables. Everyone starts with 100 points' worth of chips, like a game of
 * Hearts to 100. `field` counts you, `hands` is how long a level lasts, `stake` who tends to enter.
 */
const LEVELS = [100, 150, 200, 300, 400, 600, 800, 1000, 1500, 2000, 3000, 4000, 6000, 8000, 10000, 15000, 20000, 30000, 40000, 60000, 80000, 100000];
export const EVENTS = [
  { id: 'owl', name: 'Night Owl', buyin: 50, field: 20, stack: 10000, hands: 2, stake: 0, levels: LEVELS },
  { id: 'club', name: 'City Club Open', buyin: 200, field: 48, stack: 10000, hands: 2, stake: 1, levels: LEVELS },
  { id: 'national', name: 'National Championship', buyin: 500, field: 88, stack: 10000, hands: 2, stake: 1, levels: LEVELS },
  { id: 'tour', name: 'European Tour', buyin: 1500, field: 180, stack: 10000, hands: 2, stake: 2, levels: LEVELS },

  /* A `-final` closes the season; a satellite (`seats`) pays the last four with entry to `win`. */
  { id: 'high', name: 'Super High Roller', buyin: 5000, field: 60, stack: 10000, hands: 3, stake: 3, levels: LEVELS },
  { id: 'owl-final', name: 'Night Owl Final', buyin: 100, field: 32, stack: 10000, hands: 2, stake: 0, levels: LEVELS },
  { id: 'club-final', name: 'City Club Final', buyin: 400, field: 60, stack: 10000, hands: 2, stake: 1, levels: LEVELS },
  { id: 'national-final', name: 'National Final', buyin: 1000, field: 120, stack: 10000, hands: 2, stake: 1, levels: LEVELS },
  { id: 'tour-final', name: 'European Tour Final', buyin: 3000, field: 240, stack: 10000, hands: 2, stake: 2, levels: LEVELS },
  { id: 'high-final', name: 'High Roller Final', buyin: 10000, field: 88, stack: 10000, hands: 3, stake: 3, levels: LEVELS },
  { id: 'sat-club', name: 'City Club Satellite', buyin: 25, field: 32, stack: 10000, hands: 2, stake: 0, levels: LEVELS, seats: 4, win: 'club' },
  { id: 'sat-national', name: 'National Satellite', buyin: 50, field: 40, stack: 10000, hands: 2, stake: 1, levels: LEVELS, seats: 4, win: 'national' },
  { id: 'sat-tour', name: 'European Tour Satellite', buyin: 150, field: 40, stack: 10000, hands: 2, stake: 1, levels: LEVELS, seats: 4, win: 'tour' },
  { id: 'sat-high', name: 'High Roller Satellite', buyin: 500, field: 40, stack: 10000, hands: 2, stake: 2, levels: LEVELS, seats: 4, win: 'high' },

  /* Once a season, in the last week. `first` is the promised top prize, `day` how many hands are played before everyone goes to bed. */
  { id: 'wson', name: 'World Series of Noir', buyin: 100000, field: 120, stack: 10000, hands: 3, stake: 3, levels: LEVELS, first: 5000000, day: 8 },
  { id: 'sat-wson', name: 'World Series Satellite', buyin: 4000, field: 100, stack: 10000, hands: 2, stake: 2, levels: LEVELS, seats: 4, win: 'wson' }
];
