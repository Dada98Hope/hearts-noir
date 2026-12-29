// Every release, newest first. The first entry is the version shown in the lobby.
// When releasing, add an entry here, with the Czech text under `cs`, and set the same version in package.json (a test checks they match).
export const CHANGELOG = [
  {
    version: '1.0.0', date: '2026-12-29', title: 'Hearts Noir',
    changes: [
      'The regulars, the career, the tournaments and the looks of Poker Noir, now for a game of Hearts.',
      'Four players, thirteen cards each. Pass three cards left, right, across, and every fourth hand not at all.',
      'Every heart costs its taker one point and the queen of spades thirteen. Points are paid into the pot, and whoever has the fewest wins it.',
      'Take all 26 points and you shoot the moon: everyone else pays for them instead.',
      'Opponents count cards, hide the queen, go for the moon, stop yours, and remember who gave them the queen.'
    ],
    cs: {
      title: 'Hearts Noir',
      changes: [
        'Štamgasti, kariéra, turnaje i vzhled z Poker Noir, teď pro karetní hru srdce.',
        'Čtyři hráči, každý třináct karet. Posílají se tři karty doleva, doprava, naproti a každou čtvrtou hru se neposílá.',
        'Každé srdce stojí toho, kdo ho vezme, jeden bod a piková dáma třináct. Body se platí do banku a ten bere hráč s nejmenším počtem bodů.',
        'Vezmi všech 26 bodů a máš měsíc: zaplatí je všichni ostatní.',
        'Soupeři počítají karty, schovávají dámu, jdou na měsíc, zastaví ten tvůj a pamatují si, kdo jim dal dámu.'
      ]
    }
  }
];

export const VERSION = CHANGELOG[0].version;
