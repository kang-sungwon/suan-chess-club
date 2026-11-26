'use strict';

const ChessBosses = (() => {
  const straight = [[-1, 0], [0, 1], [1, 0], [0, -1]];
  const diagonal = [[-1, -1], [-1, 1], [1, 1], [1, -1]];
  const adjacent = [...straight, ...diagonal];
  const damage = { p: 3, n: 5, b: 5, r: 6, q: 8, k: 4 };
  const profiles = {
    golem: {
      name: '바위 골렘', difficulty: '입문', hp: 24, skills: ['summon', 'guard', 'quake'],
      description: '돌 군사를 소환하고, 돌갑옷으로 피해를 막은 뒤 십자 방향에 지진을 일으켜요.',
    },
    scorpion: {
      name: '가시 전갈', difficulty: '쉬움', hp: 30, skills: ['spikes', 'venom', 'pounce'],
      description: '길을 막는 가시를 뽑고, 독으로 기물을 마비시키며, 예고된 칸으로 뛰어들어요.',
    },
    dragon: {
      name: '흑요석 용', difficulty: '보통', hp: 38, skills: ['breath', 'charge', 'summon'],
      description: '불꽃을 뿜고 경로를 쓸며 돌진하거나 군사를 소환해요. 체력이 절반이 되면 돌진이 길어져요.',
    },
    hydra: {
      name: '서리 히드라', difficulty: '어려움', hp: 46, skills: ['lightning', 'frost', 'heal'],
      description: '여러 칸에 벼락을 떨어뜨리고, 서리로 기물을 얼리며, 자기 체력을 회복해요.',
    },
    void: {
      name: '공허의 군주', difficulty: '극한', hp: 56, skills: ['summon', 'blink', 'lightning', 'rifts'],
      rageSkills: ['blink', 'lightning', 'rifts', 'summon'],
      description: '그림자 군사와 균열을 만들어요. 체력이 절반이 되면 더 멀리 순간이동하고 더 많은 칸에 벼락을 떨어뜨려요.',
    },
  };
  const titles = {
    summon: '군사 소환', guard: '돌갑옷', quake: '십자 지진', spikes: '가시 솟기', venom: '독 마비',
    pounce: '전갈 도약', breath: '화염 숨결', charge: '화염 돌진', lightning: '벼락',
    frost: '빙결 파동', heal: '재생', blink: '공허 순간이동', rifts: '공허 균열',
  };
  const isPlayer = unit => unit && unit.side !== 'boss';
  const distance = (game, from, to) => Math.abs(Math.floor(from / game.size) - Math.floor(to / game.size))
    + Math.abs(from % game.size - to % game.size);
  const neighbors = (game, from, directions = adjacent) => directions
    .map(([dy, dx]) => game.offset(from, dy, dx)).filter(index => index !== -1);

  function start(game, id) {
    const index = game.cell(game.size / 2, game.size / 2 - 1);
    const maxHp = game.sides.length * profiles[id].hp;
    return { id, index, maxHp, hp: maxHp, shield: 0, ply: 0, intent: null, danger: new Set(), spikes: new Map(), frozen: new Map() };
  }

  function rays(game, index, directions, range) {
    return directions.flatMap(([dy, dx]) => Array.from({ length: range }, (_, step) =>
      game.offset(index, dy * (step + 1), dx * (step + 1))
    )).filter(cell => cell !== -1);
  }

  function landingPlan(game, boss, board, range, kind, enraged) {
    const limit = game.size - 1;
    const central = index => {
      const y = Math.floor(index / game.size);
      const x = index % game.size;
      return y > 0 && x > 0 && y < limit && x < limit && !boss.spikes.has(index) && board[index]?.side !== 'boss';
    };
    const hits = board.flatMap((unit, index) => isPlayer(unit) && unit.kind !== 'k' ? [index] : []);
    const pressure = index => hits.reduce((sum, target) => sum + Number(distance(game, index, target) <= 2), 0);
    const routes = (kind === 'charge' ? straight : adjacent).flatMap(([dy, dx]) => {
      for (let step = range; step >= 1; step--) {
        const to = game.offset(boss.index, dy * step, dx * step);
        if (to === -1 || !central(to)) continue;
        const path = kind === 'charge' ? rays(game, boss.index, [[dy, dx]], step)
          : [to, ...(kind === 'blink' && enraged ? neighbors(game, to, diagonal) : [])];
        if (kind === 'charge' && path.some(index => boss.spikes.has(index))) continue;
        const score = path.reduce((score, index) => score + (isPlayer(board[index]) ? 2 : 0), step / 3)
          + pressure(to) * .28;
        return [{ to, path, score }];
      }
      return [];
    });
    routes.sort((a, b) => b.score - a.score || a.to - b.to);
    const route = routes[0];
    return route ? { to: route.to, cells: route.path.filter(index => index !== boss.index) }
      : { cells: neighbors(game, boss.index, straight) };
  }

  function plan(game, boss, board) {
    const profile = profiles[boss.id];
    const enraged = boss.id !== 'golem' && boss.hp * 2 <= boss.maxHp;
    const skills = (enraged && profile.rageSkills) || profile.skills;
    const cycle = Math.floor(boss.ply / (game.sides.length * 2));
    const kind = skills[cycle % skills.length];
    let cells = [];
    let to;
    if (kind === 'summon') {
      cells = neighbors(game, boss.index).filter(index => !board[index] && !boss.spikes.has(index));
    } else if (kind === 'quake' || kind === 'breath' || kind === 'spikes' || kind === 'rifts' || kind === 'venom') {
      const directions = kind === 'spikes' ? diagonal : kind === 'rifts' || kind === 'venom' ? adjacent : straight;
      const range = kind === 'quake' ? 1 : kind === 'venom' ? 1 + Number(enraged) : 2 + Number(enraged);
      cells = rays(game, boss.index, directions, range);
    } else if (kind === 'lightning' || kind === 'frost') {
      const targets = board.flatMap((unit, index) => isPlayer(unit) && unit.kind !== 'k' ? [index] : []);
      const ranks = target => ({ q: 4, r: 3, b: 2, n: 2, p: 1 })[board[target].kind];
      targets.sort((a, b) => ranks(b) - ranks(a) || distance(game, boss.index, a) - distance(game, boss.index, b) || a - b);
      cells = targets.slice(0, (kind === 'lightning' ? 3 : 5) + (enraged ? 2 : 0));
    } else if (kind === 'charge' || kind === 'blink' || kind === 'pounce') {
      ({ cells, to } = landingPlan(game, boss, board, 2 + Number(enraged), kind, enraged));
    }
    const lethal = !['summon', 'guard', 'heal', 'frost', 'venom'].includes(kind);
    return { kind, label: (enraged ? '폭주 · ' : '') + titles[kind], enraged, cells, to, lethal };
  }

  function struck(board, index, lostKings) {
    const unit = board[index];
    if (!isPlayer(unit)) return;
    if (unit.kind === 'k') lostKings.add(unit.side);
    board[index] = null;
  }

  function patrol(game, boss, board, lostKings) {
    const soldiers = board.flatMap((unit, index) => unit?.kind === 'soldier' ? [index] : []);
    const steps = [];
    for (const from of soldiers) {
      const reserved = boss.ply % (game.sides.length * 2) === 0 ? boss.intent?.to : undefined;
      const candidates = neighbors(game, from, straight)
        .filter(index => index !== reserved && !boss.spikes.has(index) && board[index]?.side !== 'boss');
      const target = candidates.find(index => board[index]?.kind === 'k') ?? candidates.find(index => isPlayer(board[index]));
      const foes = board.flatMap((unit, index) => isPlayer(unit) ? [index] : []);
      if (!foes.length) break;
      const distanceToFoe = index => Math.min(...foes.map(foe => distance(game, index, foe)));
      const to = target ?? candidates.sort((a, b) => distanceToFoe(a) - distanceToFoe(b) || a - b)[0];
      if (to === undefined || (target === undefined && distanceToFoe(to) >= distanceToFoe(from))) continue;
      const captured = board[to];
      struck(board, to, lostKings);
      board[to] = board[from];
      board[from] = null;
      steps.push({ from, to, captured });
    }
    return steps;
  }

  function resolve(game, boss, intent, board, lostKings) {
    const { kind, cells, to, enraged, lethal } = intent;
    const event = { title: intent.label, kind };
    if (lethal) {
      event.strike = new Set(cells);
      for (const index of cells) struck(board, index, lostKings);
    }
    if (kind === 'summon') {
      const amount = boss.id === 'void' ? (enraged ? 3 : 2) : 2;
      const existing = board.filter(unit => unit?.kind === 'soldier').length;
      event.spawned = cells.filter(index => !board[index] && !boss.spikes.has(index)).slice(0, Math.max(0, Math.min(amount, 5 - existing)));
      for (const index of event.spawned) board[index] = { kind: 'soldier', side: 'boss' };
    }
    if (kind === 'guard') {
      boss.shield = 6 + game.sides.length * 3;
      event.shield = boss.shield;
    }
    if (kind === 'heal') {
      const heal = Math.min(boss.maxHp - boss.hp, game.sides.length * (enraged ? 4 : 3));
      boss.hp += heal;
      event.healed = heal;
    }
    if (kind === 'venom' || kind === 'frost') {
      const expiry = boss.ply + game.sides.length + 1;
      event.frozen = cells.filter(index => isPlayer(board[index]) && board[index].kind !== 'k');
      for (const index of event.frozen) boss.frozen.set(index, expiry);
    }
    if (kind === 'spikes' || kind === 'rifts') {
      const expiry = boss.ply + game.sides.length * 2;
      event.spikes = cells.filter(index => !board[index]);
      for (const index of event.spikes) boss.spikes.set(index, expiry);
    }
    if (to !== undefined && !board[to]) {
      board[to] = board[boss.index];
      board[boss.index] = null;
      event.movement = { from: boss.index, to };
      boss.index = to;
    }
    return event;
  }

  function advance(game, previous, board) {
    const ply = previous.ply + 1;
    const boss = {
      ...previous, ply,
      spikes: new Map([...previous.spikes].filter(([, expires]) => expires > ply)),
      frozen: new Map([...previous.frozen].filter(([index, expires]) => expires > ply && isPlayer(board[index]))),
    };
    const lostKings = new Set();
    let event;
    const interval = game.sides.length;
    if (!boss.hp) {
      boss.intent = null;
      boss.danger = new Set();
    } else if (ply % interval === 0) {
      const soldiers = patrol(game, boss, board, lostKings);
      if (ply % (interval * 2) === 0) {
        if (boss.intent) event = resolve(game, boss, boss.intent, board, lostKings);
        boss.intent = null;
        boss.danger = new Set();
      } else {
        boss.intent = plan(game, boss, board);
        boss.danger = new Set(boss.intent.lethal ? boss.intent.cells : []);
      }
      if (soldiers.length) event = { ...event, soldiers };
    }
    for (const index of boss.frozen.keys()) if (!isPlayer(board[index])) boss.frozen.delete(index);
    return { boss, event, lostKings };
  }

  return { profiles, damage, start, plan, advance };
})();

if (typeof module !== 'undefined') module.exports = ChessBosses;
