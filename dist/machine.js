'use strict';

const ChessMachine = (() => {
  const directions = [[-1, 0], [0, 1], [1, 0], [0, -1], [-1, -1], [-1, 1], [1, 1], [1, -1]];
  const profile = {
    name: '기계괴수', difficulty: '어나더 레벨', hp: 300, siegeHp: 130,
    skills: ['gearBlast', 'clockStop'],
    phaseTwo: ['chainBlast', 'clockStop', 'reverseGear'],
  };
  const titles = {
    gearBlast: '기어 대폭발', clockStop: '정각 스톱', chainBlast: '기어 연쇄 대폭발', reverseGear: '기어 역회전',
  };
  const range = (game, from, to) => Math.abs(Math.floor(from / game.size) - Math.floor(to / game.size))
    + Math.abs(from % game.size - to % game.size);
  const isPlayer = unit => unit && unit.side !== 'boss';

  function exitFor(state, board, from, vacated = -1) {
    if (!state?.gears?.has(from) || state.gears.size < 2) return -1;
    const route = [...state.gears];
    const start = route.indexOf(from);
    for (let offset = 1; offset < route.length; offset++) {
      const to = route[(start + offset) % route.length];
      if ((!board[to] || to === vacated) && !state.spikes?.has(to)) return to;
    }
    return -1;
  }

  function travel(game, fighter, state, board) {
    const from = fighter.index;
    const pending = state.intents ?? (state.intent ? [state.intent] : []);
    const reserved = new Set(pending.flatMap(intent => intent.gears ?? []));
    const options = directions.slice(0, fighter.phase === 2 ? 8 : 4).flatMap(([dy, dx], heading) => {
      const to = game.offset(from, dy, dx);
      if (to === -1 || board[to] || state.spikes.has(to) || reserved.has(to)) return [];
      const pivot = game.cell(game.size / 2, game.size / 2 - 1);
      const turn = (heading - (fighter.heading ?? 0) + directions.length) % directions.length;
      const score = Number(state.gears.has(to)) * 8 + Number(to === fighter.lastSquare) * 15
        + range(game, pivot, to) * .34 + turn * .17;
      return [{ to, heading, score }];
    });
    options.sort((a, b) => a.score - b.score || a.to - b.to);
    const choice = options[0];
    if (!choice) return null;

    const { to, heading } = choice;
    board[to] = board[from];
    board[from] = null;
    fighter.index = to;
    fighter.cells = [to];
    fighter.lastSquare = from;
    fighter.heading = heading;
    state.gears.delete(to);
    state.gears.delete(from);
    state.gears.add(from);
    const oldest = [...state.gears].find(index => !reserved.has(index));
    if (state.gears.size > 12) state.gears.delete(oldest);
    return { from, to };
  }

  function plan(game, fighter, board, kind) {
    const enraged = fighter.phase === 2;
    const warning = { kind, label: (enraged ? '2페이즈 · ' : '') + titles[kind], enraged, cells: [], lethal: false };
    if (kind === 'clockStop') {
      const pieces = board.flatMap((unit, index) => isPlayer(unit) && unit.kind !== 'k' ? [index] : []);
      pieces.sort((a, b) => range(game, a, fighter.index) - range(game, b, fighter.index) || a - b);
      warning.cells = pieces.slice(0, enraged ? 8 : 5);
    } else if (kind === 'reverseGear') {
      warning.cells = [...fighter.gears];
    } else {
      const count = kind === 'chainBlast' ? 6 : 3;
      const gears = [...fighter.gears].slice(-count);
      const danger = new Set(gears);
      for (const gear of gears) {
        for (const [dy, dx] of directions.slice(0, kind === 'chainBlast' ? 8 : 4)) {
          const square = game.offset(gear, dy, dx);
          if (square !== -1) danger.add(square);
        }
      }
      warning.gears = gears;
      warning.lethal = true;
      warning.cells = [...danger].filter(index => board[index]?.side !== 'boss');
    }
    return warning;
  }

  return { profile, titles, exitFor, travel, plan };
})();

if (typeof module !== 'undefined') module.exports = ChessMachine;
