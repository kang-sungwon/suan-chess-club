'use strict';

const ChessGlitch = (() => {
  const profile = {
    name: '악마손', difficulty: '글리치 보스', hp: 18, siegeHp: 14,
    skills: ['puppetThread', 'handBurst'], phaseTwo: ['threadStorm', 'glitchBurst'],
  };
  const demonProfile = { name: '어둠의 악마', hp: 8, finalHp: 200 };
  const titles = {
    puppetThread: '꼭두각시 실',
    handBurst: '악마손 폭발',
    threadStorm: '폭주 실 발사',
    glitchBurst: '글리치 대폭발',
    demonLaser: '어둠의 레이저',
    demonCross: '교차 레이저',
    demonPull: '그림자 손아귀',
    demonGuard: '암흑 방패',
    demonSummon: '그림자 군단',
    demonSeal: '이동 봉인',
    demonRift: '균열 포효',
    demonScp: 'SCP 미니언 소환',
    demonShift: '차원 전환',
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

  function laserLines(game, board, index, body = []) {
    return [[0, 1], [1, 0]].map(([dy, dx]) => {
      const cells = [];
      for (const direction of [-1, 1]) {
        for (let step = 1; step <= 9; step++) {
          const square = game.offset(index, dy * direction * step, dx * direction * step);
          if (body.includes(square)) continue;
          if (square === -1 || board[square]?.side === 'boss') break;
          cells.push(square);
        }
      }
      return cells;
    });
  }

  const laserScore = (board, cells) => cells.filter(square => isPlayer(board[square]) && board[square].kind !== 'k').length;

  function apparitionPlan(game, board, spikes) {
    const choices = [[9, 6], [9, 19], [16, 6], [16, 19], [12, 7], [12, 18]]
      .map(([y, x]) => game.cell(y, x)).filter(index => index !== -1 && !board[index] && !spikes.has(index));
    return choices.flatMap(index => laserLines(game, board, index).filter(cells => cells.length)
      .map(cells => ({ index, cells, score: laserScore(board, cells) })))
      .sort((a, b) => b.score - a.score || b.cells.length - a.cells.length || a.index - b.index)[0];
  }

  function fieldAt(game, center) {
    return Array.from({ length: 25 }, (_, cell) => game.offset(center, Math.floor(cell / 5) - 2, cell % 5 - 2));
  }

  function finalHome(game, board, spikes) {
    const center = game.cell(game.size / 2, game.size / 2 - 1);
    const choices = [];
    for (const index of board.keys()) {
      const cells = fieldAt(game, index);
      if (cells.some(cell => cell === -1 || board[cell]?.side === 'boss')) continue;
      const occupied = cells.filter(cell => board[cell]);
      const score = occupied.length * 100 + cells.filter(cell => spikes.has(cell)).length * 3 + radius(game, center, index);
      choices.push({ index, cells, occupied, score });
    }
    return choices.sort((a, b) => a.score - b.score || a.index - b.index)[0];
  }

  function finalDestination(game, demon, board, spikes) {
    const [dy0, dx0] = [Math.floor(demon.index / game.size), demon.index % game.size];
    const center = game.cell(game.size / 2, game.size / 2 - 1);
    const candidates = directions.slice(0, demon.phase === 2 ? 8 : 4).flatMap(([dy, dx], heading) => {
      const index = game.cell(dy0 + dy, dx0 + dx);
      if (index === -1 || fieldAt(game, index).some(cell =>
        cell === -1 || spikes.has(cell) || (board[cell] && !demon.cells.includes(cell)))) return [];
      const turn = (heading - (demon.heading ?? 0) + directions.length) % directions.length;
      const score = Number(index === demon.lastSquare) * 12 + radius(game, center, index) * .35 + turn * .25;
      return [{ index, heading, score }];
    });
    return candidates.sort((a, b) => a.score - b.score)[0];
  }

  function finalPlan(game, demon, board, cycle) {
    const enraged = demon.phase === 2;
    const skills = enraged ? ['demonCross', 'demonScp', 'demonShift', 'demonRift', 'demonPull', 'demonSeal', 'demonSummon', 'demonGuard']
      : ['demonLaser', 'demonScp', 'demonShift', 'demonPull', 'demonGuard', 'demonSummon', 'demonSeal'];
    const kind = skills[(cycle - demon.phaseStart) % skills.length];
    let cells = [];
    if (kind === 'demonLaser' || kind === 'demonCross') {
      const lines = laserLines(game, board, demon.index, demon.cells);
      const choice = laserScore(board, lines[0]) === laserScore(board, lines[1])
        ? cycle % lines.length : Number(laserScore(board, lines[1]) > laserScore(board, lines[0]));
      cells = kind === 'demonCross' ? lines.flat() : lines[choice];
    } else if (kind !== 'demonGuard' && kind !== 'demonShift') {
      const ring = board.flatMap((unit, index) => {
        const gap = radius(game, demon.index, index);
        if (gap < 3 || gap > (enraged ? 6 : 5) || game.cell(Math.floor(index / game.size), index % game.size) === -1 ||
          unit?.side === 'boss' || unit?.kind === 'k') return [];
        return [{ index, gap }];
      });
      ring.sort((a, b) => (['demonSummon', 'demonScp'].includes(kind) ? Number(Boolean(board[a.index])) - Number(Boolean(board[b.index]))
        : Number(Boolean(board[b.index])) - Number(Boolean(board[a.index]))) || a.gap - b.gap || a.index - b.index);
      cells = ring.slice(0, ({ demonPull: 6, demonSummon: 8, demonScp: 12, demonSeal: 7, demonRift: 10 })[kind]).map(entry => entry.index);
    }
    return {
      kind, label: titles[kind], cells, enraged, origin: demon.index,
      lethal: ['demonLaser', 'demonCross', 'demonRift'].includes(kind),
    };
  }

  return { profile, demonProfile, titles, homes, plan, apparitionPlan, finalHome, finalDestination, finalPlan };
})();

if (typeof module !== 'undefined') module.exports = ChessGlitch;
