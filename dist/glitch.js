'use strict';

const ChessGlitch = (() => {
  const profile = {
    name: '악마손', difficulty: '글리치 보스', hp: 18, siegeHp: 14,
    skills: ['puppetThread', 'handBurst'], phaseTwo: ['threadStorm', 'glitchBurst'],
  };
  const demonProfile = { name: '어둠의 악마', hp: 8 };
  const titles = {
    puppetThread: '꼭두각시 실',
    handBurst: '악마손 폭발',
    threadStorm: '폭주 실 발사',
    glitchBurst: '글리치 대폭발',
    demonLaser: '어둠의 레이저',
  };
  const directions = [[-1, 0], [0, 1], [1, 0], [0, -1], [-1, -1], [-1, 1], [1, 1], [1, -1]];
  const isPlayer = unit => unit && unit.side !== 'boss';

  function homes(game) {
    return [
      [5, 4], [5, 10], [5, 16], [5, 21],
      [12, 4], [12, 21],
      [19, 4], [19, 10], [19, 16], [19, 21],
    ].map(([y, x]) => game.cell(y, x));
  }

  function radius(game, from, to) {
    return Math.max(Math.abs(Math.floor(from / game.size) - Math.floor(to / game.size)),
      Math.abs(from % game.size - to % game.size));
  }

  function threadPlan(game, hand, board, limit, reach) {
    const targets = board.flatMap((unit, index) =>
      isPlayer(unit) && unit.kind !== 'k' && radius(game, hand.index, index) <= reach ? [index] : []
    );
    targets.sort((a, b) => radius(game, hand.index, a) - radius(game, hand.index, b) || a - b);
    const reserved = new Set();
    const orders = [];
    for (const from of targets) {
      const choices = directions.map(([dy, dx]) => game.offset(from, dy, dx))
        .filter(to => to !== -1 && !reserved.has(to) && !hand.spikes.has(to) && board[to]?.kind !== 'k'
          && (isPlayer(board[to]) || (!board[to] && radius(game, hand.index, to) < radius(game, hand.index, from))));
      choices.sort((a, b) => Number(Boolean(board[b])) - Number(Boolean(board[a]))
        || radius(game, hand.index, a) - radius(game, hand.index, b) || a - b);
      const to = choices[0];
      if (to === undefined || reserved.has(from)) continue;
      reserved.add(from);
      reserved.add(to);
      orders.push({ from, to });
      if (orders.length === limit) break;
    }
    return orders;
  }

  function plan(game, hand, board, kind) {
    const enraged = hand.phase === 2;
    const label = (enraged ? '2페이즈 · ' : '') + titles[kind];
    if (kind === 'puppetThread' || kind === 'threadStorm') {
      const orders = threadPlan(game, hand, board, enraged ? 4 : 2, enraged ? 7 : 5);
      return { kind, label, enraged, orders, cells: orders.flatMap(({ from, to }) => [from, to]), lethal: false };
    }
    const targets = board.flatMap((unit, index) => {
      const y = Math.floor(index / game.size);
      const x = index % game.size;
      const gap = radius(game, hand.index, index);
      return gap >= 3 && gap <= (enraged ? 4 : 3) && game.cell(y, x) !== -1
        && unit?.side !== 'boss' && unit?.kind !== 'k' ? [index] : [];
    });
    targets.sort((a, b) => Number(Boolean(board[b])) - Number(Boolean(board[a]))
      || radius(game, hand.index, a) - radius(game, hand.index, b) || a - b);
    return { kind, label, enraged, cells: targets.slice(0, enraged ? 14 : 9), lethal: true };
  }

  function apparitionPlan(game, board, spikes) {
    const choices = [[9, 6], [9, 19], [16, 6], [16, 19], [12, 7], [12, 18]]
      .map(([y, x]) => game.cell(y, x)).filter(index => index !== -1 && !board[index] && !spikes.has(index));
    const routes = [];
    for (const index of choices) {
      for (const [dy, dx] of [[0, 1], [1, 0]]) {
        const cells = [];
        for (const direction of [-1, 1]) {
          for (let step = 1; step <= 9; step++) {
            const square = game.offset(index, dy * direction * step, dx * direction * step);
            if (square === -1 || board[square]?.side === 'boss') break;
            cells.push(square);
          }
        }
        const score = cells.filter(square => isPlayer(board[square]) && board[square].kind !== 'k').length;
        if (cells.length) routes.push({ index, cells, score });
      }
    }
    return routes.sort((a, b) => b.score - a.score || b.cells.length - a.cells.length || a.index - b.index)[0];
  }

  return { profile, demonProfile, titles, homes, plan, apparitionPlan };
})();

if (typeof module !== 'undefined') module.exports = ChessGlitch;
