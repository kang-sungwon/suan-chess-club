'use strict';

const ChessBosses = ((otter, machine, glitch, dimensions) => {
  const straight = [[-1, 0], [0, 1], [1, 0], [0, -1]];
  const diagonal = [[-1, -1], [-1, 1], [1, 1], [1, -1]];
  const adjacent = [...straight, ...diagonal];
  const damage = { p: 3, n: 5, b: 5, r: 6, q: 8, k: 4 };
  const profiles = {
    golem: {
      name: '바위 골렘', difficulty: '입문', hp: 24, skills: ['summon', 'guard', 'quake'],
      phaseTwo: ['shockwave', 'guard', 'summon', 'quake'],
    },
    scorpion: {
      name: '가시 전갈', difficulty: '쉬움', hp: 30, skills: ['spikes', 'venom', 'pounce'],
      phaseTwo: ['cage', 'pounce', 'venom', 'spikes'],
    },
    dragon: {
      name: '흑요석 용', difficulty: '보통', hp: 38, skills: ['breath', 'charge', 'summon'],
      phaseTwo: ['eruption', 'charge', 'breath', 'summon'],
    },
    hydra: {
      name: '서리 히드라', difficulty: '어려움', hp: 46, skills: ['lightning', 'frost', 'heal'],
      phaseTwo: ['overload', 'frost', 'heal', 'lightning'],
    },
    void: {
      name: '공허의 군주', difficulty: '극한', hp: 56, skills: ['summon', 'blink', 'lightning', 'rifts'],
      phaseTwo: ['eclipse', 'blink', 'lightning', 'rifts', 'summon'],
    },
    magnet: {
      name: '자석 거신', difficulty: '보통', hp: 41, skills: ['pull', 'guard', 'quake'],
      phaseTwo: ['reverse', 'pull', 'guard', 'shockwave'],
    },
    phoenix: {
      name: '폭풍 불사조', difficulty: '어려움', hp: 49, skills: ['gust', 'lightning', 'heal'],
      phaseTwo: ['rebirth', 'eruption', 'charge', 'lightning'],
    },
    warden: {
      name: '거울 수호자', difficulty: '극한', hp: 61, skills: ['mirror', 'guard', 'blink'],
      phaseTwo: ['reflection', 'cage', 'mirror', 'blink'],
    },
    otter: otter.profile,
    machine: machine.profile,
    glitch: glitch.profile,
  };
  const titles = {
    summon: '군사 소환', guard: '돌갑옷', quake: '십자 지진', spikes: '가시 솟기', venom: '독 마비',
    pounce: '전갈 도약', breath: '화염 숨결', charge: '화염 돌진', lightning: '벼락',
    frost: '빙결 파동', heal: '재생', blink: '공허 순간이동', rifts: '공허 균열',
    shockwave: '거석 충격파', cage: '가시 감옥', eruption: '용암 분출', overload: '서리 벼락',
    eclipse: '일식 도약', pull: '자기장 흡인', reverse: '극성 반전', gust: '돌풍',
    rebirth: '불사조 부활', mirror: '거울 방패', reflection: '거울 반격',
    ...machine.titles,
    ...glitch.titles,
    ...Object.fromEntries(Object.entries(otter.skills).map(([id, skill]) => [id, skill.title])),
  };
  const landingKinds = ['charge', 'blink', 'pounce', 'eclipse'];
  const shiftKinds = ['shockwave', 'pull', 'reverse', 'gust'];
  const isPlayer = unit => unit && unit.side !== 'boss';
  const distance = (game, from, to) => Math.abs(Math.floor(from / game.size) - Math.floor(to / game.size))
    + Math.abs(from % game.size - to % game.size);
  const neighbors = (game, from, directions = adjacent) => directions
    .map(([dy, dx]) => game.offset(from, dy, dx)).filter(index => index !== -1);

  function fighter(game, id, index, maxHp) {
    const cells = id === 'otter' || id === 'glitch' ? otter.footprint(game, index) : [index];
    return { id, key: id, index, cells, maxHp, hp: maxHp, shield: 0, mirror: false, phase: 1, phaseStart: 0, intent: null };
  }

  function start(game, id) {
    const center = game.cell(game.size / 2, game.size / 2 - 1);
    const terrain = { ply: 0, danger: new Set(), spikes: new Map(), frozen: new Map() };
    const giant = () => fighter(game, 'otter', center, otter.profile.hp);
    if (id === 'otter') return { ...giant(), ...terrain };
    if (id === 'machine') return { ...fighter(game, id, center, machine.profile.hp), ...terrain, gears: new Set() };
    if (id !== 'all' && id !== 'glitch') return { ...fighter(game, id, center, game.sides.length * profiles[id].hp), ...terrain };

    const hands = glitch.homes(game).map((index, order) => ({
      ...fighter(game, 'glitch', index, id === 'all' ? glitch.profile.siegeHp : glitch.profile.hp),
      number: order + 1, key: 'hand-' + (order + 1),
    }));
    const units = [];
    if (id === 'all') {
      const homes = adjacent.map(([dy, dx]) => game.offset(center, dy * 3, dx * 3));
      const small = Object.entries(profiles).filter(([key]) => !['otter', 'machine', 'glitch'].includes(key));
      for (const [index, [key, profile]] of small.entries()) {
        units.push(fighter(game, key, homes[index], Math.ceil(profile.hp * (.44 + .15 * game.sides.length))));
      }
      units.push(giant(), fighter(game, 'machine', game.offset(center, -4, 0), machine.profile.siegeHp));
    }
    units.push(...hands);
    const maxHp = units.reduce((total, unit) => total + unit.maxHp, 0);
    return { id, units, maxHp, hp: maxHp, cursor: 0, intents: [], ...terrain, gears: new Set(), apparition: null };
  }

  function unitsOnBoard(state) {
    if (!state) return [];
    const units = state.units ?? [state];
    return state.apparition ? [...units, state.apparition] : units;
  }

  function at(state, index) {
    return unitsOnBoard(state).find(unit => unit.hp > 0 && unit.cells.includes(index));
  }

  function bossLabel(unit) {
    if (unit.id === 'demon') return glitch.demonProfile.name;
    return profiles[unit.id].name + (unit.number ? ' ' + unit.number + '호' : '');
  }

  function interval(game, state) {
    return ['otter', 'glitch'].includes(state.id) ? Math.ceil(game.sides.length / 2) : game.sides.length;
  }

  function damageBoss(state, index, amount, from, roundLength) {
    const unit = at(state, index);
    const shield = Math.min(unit.shield, amount);
    const inflicted = Math.min(unit.hp, amount - shield);
    const fighter = { ...unit, hp: unit.hp - inflicted, shield: unit.shield - shield };
    const result = unit.key === state.apparition?.key ? { ...state, apparition: fighter.hp ? fighter : null }
      : state.units ? { ...state, hp: state.hp - inflicted, units: state.units.map(other => other.key === unit.key ? fighter : other) }
        : fighter;
    if (unit.mirror && shield) {
      result.frozen = new Map(state.frozen).set(from, state.ply + roundLength + 2);
    }
    return { state: result, shield, inflicted, defeated: fighter.hp === 0 ? unit.id : null };
  }

  function enterPhase(unit, cycle) {
    if (unit.hp > 0 && unit.phase === 1 && unit.hp * 2 <= unit.maxHp) return { ...unit, phase: 2, phaseStart: cycle };
    return unit;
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
          : [to, ...(['blink', 'eclipse'].includes(kind) && enraged ? neighbors(game, to, diagonal) : [])];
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

  function plan(game, boss, board, cycle = Math.floor(boss.ply / (interval(game, boss) * 2))) {
    if (boss.id === 'demon') return glitch.finalPlan(game, boss, board, cycle);
    const profile = profiles[boss.id];
    const enraged = boss.phase === 2;
    const skills = enraged ? profile.phaseTwo : profile.skills;
    const order = boss.number && !enraged ? (boss.number - 1) % skills.length : 0;
    const kind = skills[(cycle - boss.phaseStart + order) % skills.length];
    if (boss.id === 'glitch') return glitch.plan(game, boss, board, kind);
    if (boss.id === 'machine') return machine.plan(game, boss, board, kind);
    const math = otter.skills[kind];
    if (math) {
      const { cells, to } = otter.selectTargets(game, boss, board, cycle, kind);
      return { kind, label: (enraged ? '2페이즈 · ' : '') + math.title, enraged, cells, to,
        lethal: math.effects.includes('strike'), glyph: math.glyph };
    }
    let cells = [];
    let to;
    if (kind === 'summon') {
      cells = neighbors(game, boss.index).filter(index => !board[index] && !boss.spikes.has(index));
    } else if (['quake', 'breath', 'spikes', 'rifts', 'venom', 'cage', 'eruption'].includes(kind)) {
      const directions = ['spikes', 'cage'].includes(kind) ? diagonal
        : ['rifts', 'venom'].includes(kind) ? adjacent : straight;
      const range = kind === 'quake' ? 1 : kind === 'venom' ? 1 + Number(enraged) : 2 + Number(enraged);
      cells = rays(game, boss.index, directions, range);
    } else if (['lightning', 'frost', 'overload'].includes(kind)) {
      const targets = board.flatMap((unit, index) => isPlayer(unit) && unit.kind !== 'k' ? [index] : []);
      const ranks = target => ({ q: 4, r: 3, b: 2, n: 2, p: 1 })[board[target].kind];
      targets.sort((a, b) => ranks(b) - ranks(a) || distance(game, boss.index, a) - distance(game, boss.index, b) || a - b);
      cells = targets.slice(0, (kind === 'frost' ? 5 : 3) + (enraged ? 2 : 0));
    } else if (landingKinds.includes(kind)) {
      ({ cells, to } = landingPlan(game, boss, board, 2 + Number(enraged), kind, enraged));
    } else if (shiftKinds.includes(kind)) {
      cells = rays(game, boss.index, adjacent, kind === 'reverse' ? 3 : 2);
    } else if (kind === 'rebirth') {
      cells = neighbors(game, boss.index, straight);
    }
    const lethal = ['quake', 'breath', 'spikes', 'rifts', 'lightning', 'overload', 'eruption', ...landingKinds].includes(kind);
    return { kind, label: (enraged ? '2페이즈 · ' : '') + titles[kind], enraged, cells, to, lethal };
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
    const reserved = new Set(boss.ply % (interval(game, boss) * 2) === 0
      ? (boss.intents ?? [boss.intent]).flatMap(intent =>
        intent?.kind === 'coordinates' ? intent.cells : intent?.to === undefined ? [] : [intent.to]) : []);
    for (const from of soldiers) {
      const candidates = neighbors(game, from, straight)
        .filter(index => !reserved.has(index) && !boss.spikes.has(index) && board[index]?.side !== 'boss');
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

  function shiftPieces(game, boss, board, cells, direction) {
    const steps = [];
    const sign = direction === 'pull' ? -1 : 1;
    const ordered = [...cells].sort((a, b) => direction === 'slide' ? b % game.size - a % game.size
      : sign * (distance(game, boss.index, b) - distance(game, boss.index, a)));
    for (const from of ordered) {
      const unit = board[from];
      if (!isPlayer(unit)) continue;
      const dy = Math.sign(Math.floor(from / game.size) - Math.floor(boss.index / game.size)) * sign;
      const dx = Math.sign(from % game.size - boss.index % game.size) * sign;
      const to = direction === 'slide' ? game.offset(from, 0, 1) : game.offset(from, dy, dx);
      if (to === -1 || board[to] || boss.spikes.has(to)) continue;
      const kind = unit.kind === 'p' && game.pawnForward(to, unit.side) === -1 ? 'q' : unit.kind;
      board[to] = { kind, side: unit.side };
      board[from] = null;
      const frozen = boss.frozen.get(from);
      if (boss.frozen.delete(from)) boss.frozen.set(to, frozen);
      steps.push({ from, to });
    }
    return steps;
  }

  function swapPieces(game, boss, board, cells) {
    const targets = cells.filter(index => isPlayer(board[index]) && board[index].kind !== 'k');
    if (targets.length < 2) return [];
    const pieces = targets.map(index => board[index]);
    const freezes = targets.map(index => boss.frozen.get(index));
    const steps = [];
    for (const [i, from] of targets.entries()) {
      const to = targets[(i + 1) % targets.length];
      const unit = pieces[i];
      const kind = unit.kind === 'p' && game.pawnForward(to, unit.side) === -1 ? 'q' : unit.kind;
      board[to] = { kind, side: unit.side };
      if (freezes[i]) boss.frozen.set(to, freezes[i]);
      else boss.frozen.delete(to);
      steps.push({ from, to });
    }
    return steps;
  }

  function moveBoss(game, boss, board, to) {
    if (to === undefined) return null;
    const cells = boss.cells.length > 1 ? otter.footprint(game, to) : [to];
    const existing = new Set(boss.cells);
    if (cells.some(index => index === -1 || boss.spikes.has(index) || (!existing.has(index) && board[index]))) return null;
    const from = boss.index;
    const token = board[from];
    for (const index of boss.cells) board[index] = null;
    for (const index of cells) board[index] = token;
    boss.cells = cells;
    boss.index = to;
    return { from, to };
  }

  function controlPieces(game, boss, board, orders) {
    const displaced = [];
    for (const { from, to } of orders) {
      const unit = board[from];
      const target = board[to];
      if (!isPlayer(unit) || unit.kind === 'k' || target?.side === 'boss' || target?.kind === 'k' || boss.spikes.has(to)) continue;
      const kind = unit.kind === 'p' && game.pawnForward(to, unit.side) === -1 ? 'q' : unit.kind;
      board[from] = null;
      board[to] = { kind, side: unit.side };
      const frozen = boss.frozen.get(from);
      boss.frozen.delete(from);
      boss.frozen.delete(to);
      if (frozen) boss.frozen.set(to, frozen);
      displaced.push({ from, to, captured: target });
    }
    return displaced;
  }

  function resolve(game, boss, intent, board, lostKings) {
    const { kind, cells, to, enraged, lethal } = intent;
    const math = otter.skills[kind];
    const has = effect => math?.effects.includes(effect);
    const event = { title: intent.label, kind, bossId: boss.id, bossKey: boss.key, bossName: bossLabel(boss), origin: intent.origin ?? boss.index };
    if (kind === 'demonScp') event.scpCells = cells.slice(0, enraged ? 3 : 2);
    if (kind === 'demonShift') event.shiftRealm = true;
    if (intent.orders) event.displaced = controlPieces(game, boss, board, intent.orders);
    if (math) {
      event.glyph = math.glyph;
      event.mathCells = cells;
    }
    if (intent.gears) {
      event.gears = intent.gears;
      for (const index of intent.gears) boss.gears.delete(index);
    }
    if (kind === 'reverseGear') {
      const reversed = [...boss.gears].reverse();
      boss.gears.clear();
      for (const index of reversed) boss.gears.add(index);
    }
    if (lethal) {
      event.strike = new Set(cells);
      for (const index of cells) struck(board, index, lostKings);
    }
    if (kind === 'summon' || kind === 'demonSummon' || has('summon')) {
      const amount = math ? (enraged ? 4 : 2) : kind === 'demonSummon' ? (enraged ? 3 : 2) : boss.id === 'void' ? (enraged ? 3 : 2) : 2;
      const existing = board.filter(unit => unit?.kind === 'soldier').length;
      event.spawned = cells.filter(index => !board[index] && !boss.spikes.has(index)).slice(0, Math.max(0, Math.min(amount, 5 - existing)));
      for (const index of event.spawned) board[index] = { kind: 'soldier', side: 'boss' };
    }
    if (['guard', 'mirror', 'reflection', 'rebirth', 'demonGuard'].includes(kind) || has('shield') || has('mirror')) {
      boss.shield = math ? (enraged ? 24 : 14) : kind === 'demonGuard' ? (enraged ? 24 : 16) : 6 + game.sides.length * (kind === 'reflection' ? 5 : 3);
      boss.mirror = kind === 'mirror' || kind === 'reflection' || Boolean(has('mirror'));
      event.shield = boss.shield;
    }
    if (kind === 'heal' || kind === 'rebirth' || has('heal')) {
      const heal = Math.min(boss.maxHp - boss.hp, math ? (enraged ? 18 : 12) : game.sides.length * (kind === 'rebirth' ? 5 : enraged ? 4 : 3));
      boss.hp += heal;
      event.healed = heal;
    }
    if (['venom', 'frost', 'overload', 'clockStop', 'demonSeal'].includes(kind) || has('freeze') || has('chill')) {
      const duration = kind === 'clockStop' && enraged ? game.sides.length * 2 : game.sides.length;
      const expiry = boss.ply + duration + 1;
      const targets = kind === 'overload' || has('chill') ? new Set([...cells, ...cells.flatMap(index => neighbors(game, index, straight))]) : cells;
      event.frozen = [...targets].filter(index => isPlayer(board[index]) && board[index].kind !== 'k');
      for (const index of event.frozen) boss.frozen.set(index, expiry);
    }
    if (['spikes', 'rifts', 'cage', 'eruption', 'demonRift'].includes(kind) || has('wall')) {
      const expiry = boss.ply + game.sides.length * 2;
      event.spikes = cells.filter(index => !board[index]);
      for (const index of event.spikes) boss.spikes.set(index, expiry);
    }
    if (shiftKinds.includes(kind) || kind === 'rebirth' || kind === 'demonPull' || has('push') || has('pull') || has('slide')) {
      const direction = kind === 'pull' || kind === 'demonPull' || has('pull') ? 'pull' : has('slide') ? 'slide' : 'push';
      const source = kind === 'demonPull' ? { ...boss, index: event.origin } : boss;
      event.displaced = shiftPieces(game, source, board, cells, direction);
    }
    if (has('split')) {
      const middle = boss.index % game.size;
      event.displaced = [
        ...shiftPieces(game, boss, board, cells.filter(index => index % game.size < middle), 'pull'),
        ...shiftPieces(game, boss, board, cells.filter(index => index % game.size > middle), 'push'),
      ];
    }
    if (has('swap')) event.displaced = swapPieces(game, boss, board, cells);
    const movement = moveBoss(game, boss, board, to);
    if (movement) event.movement = movement;
    return event;
  }

  function advance(game, previous, board) {
    const ply = previous.ply + 1;
    let boss = {
      ...previous, ply,
      spikes: new Map([...previous.spikes].filter(([, expires]) => expires > ply)),
      frozen: new Map([...previous.frozen].filter(([index, expires]) => expires > ply && isPlayer(board[index]))),
    };
    if (previous.gears) boss.gears = new Set(previous.gears);
    if (boss.units) return advanceAll(game, boss, board);
    const lostKings = new Set();
    let event;
    const beat = interval(game, boss);
    boss = enterPhase(boss, Math.floor((ply + beat - 1) / (beat * 2)));
    const machineMove = boss.hp && boss.id === 'machine' ? machine.travel(game, boss, boss, board) : null;
    if (!boss.hp) {
      boss.intent = null;
      boss.danger = new Set();
    } else if (ply % beat === 0) {
      const soldiers = patrol(game, boss, board, lostKings);
      if (ply % (beat * 2) === 0) {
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
    if (machineMove) event = { ...event, machineMove };
    return { boss, event, lostKings };
  }

  function awakenDemon(game, state, board) {
    if (!state.units.some(unit => unit.id === 'glitch') || state.units.some(unit =>
      (unit.id === 'glitch' && unit.hp) || unit.key === 'final-demon')) return null;
    const home = glitch.finalHome(game, board, state.spikes);
    if (!home) return null;
    const { index, cells, occupied } = home;
    const footprint = new Set(cells);
    const displaced = [];
    const destinations = board.flatMap((unit, cell) => !unit && !footprint.has(cell)
      && game.cell(Math.floor(cell / game.size), cell % game.size) !== -1 ? [cell] : []);
    if (destinations.length < occupied.length) return null;
    for (const from of occupied) {
      destinations.sort((a, b) => Number(state.spikes.has(a)) - Number(state.spikes.has(b))
        || distance(game, from, a) - distance(game, from, b) || a - b);
      const to = destinations.shift();
      state.spikes.delete(to);
      displaced.push({ from, to });
      const unit = board[from];
      const kind = unit.kind === 'p' && game.pawnForward(to, unit.side) === -1 ? 'q' : unit.kind;
      board[to] = { ...unit, kind };
      board[from] = null;
      const expires = state.frozen.get(from);
      if (state.frozen.delete(from)) state.frozen.set(to, expires);
    }

    const demon = { ...fighter(game, 'demon', index, glitch.demonProfile.finalHp), key: 'final-demon', cells };
    for (const square of cells) {
      state.spikes.delete(square);
      state.gears?.delete(square);
      board[square] = { side: 'boss', kind: 'boss', id: demon.id, key: demon.key };
    }
    state.units.push(demon);
    state.hp += demon.hp;
    state.maxHp += demon.maxHp;
    return { demonAwakened: true, displaced };
  }

  function updateDimension(game, state, board, actions, awakening) {
    const demonAlive = state.units.some(unit => unit.key === 'final-demon' && unit.hp > 0);
    const result = {};
    const changing = demonAlive && (awakening || actions.some(action => action.shiftRealm)
      || (state.realm && state.ply - state.realm.began >= Math.max(4, game.sides.length)));
    if (changing || !demonAlive && state.realm) {
      const visitors = state.units.filter(unit => unit.realmVisitor);
      for (const unit of visitors) {
        for (const cell of unit.cells) if (board[cell]?.key === unit.key) board[cell] = null;
        state.maxHp -= unit.maxHp;
      }
      state.units = state.units.filter(unit => !unit.realmVisitor);
      const removedKeys = new Set(visitors.map(unit => unit.key));
      state.intents = state.intents.filter(intent => !removedKeys.has(intent.key));

      if (changing) {
        state.realm = dimensions.next(game, state, board, state.ply);
        result.shifted = state.realm.id;
        const visitors = state.realm.id === 'boss' ? ['golem'] : state.realm.id === 'siege' ? ['golem', 'scorpion'] : [];
        const demon = state.units.find(unit => unit.key === 'final-demon');
        for (const [i, id] of visitors.entries()) {
          const index = [...board.keys()].filter(cell => !board[cell] && !state.spikes.has(cell)
            && game.cell(Math.floor(cell / game.size), cell % game.size) !== -1)
            .sort((a, b) => Math.abs(distance(game, demon.index, a) - 5) - Math.abs(distance(game, demon.index, b) - 5) || a - b)[0];
          if (index === undefined) continue;
          const unit = { ...fighter(game, id, index, 12), realmVisitor: true, key: 'realm-' + state.ply + '-' + i };
          state.units.push(unit);
          state.maxHp += unit.maxHp;
          board[index] = { side: 'boss', kind: 'boss', id, key: unit.key };
        }
      } else {
        state.realm = null;
        for (const [index, unit] of board.entries()) if (unit?.kind === 'realm-spider') board[index] = null;
      }
    }
    if (state.realm && !changing) Object.assign(result, dimensions.tick(game, state, board));
    return result;
  }

  function advanceAll(game, state, board) {
    const lostKings = new Set();
    const round = interval(game, state);
    const charge = state.ply % (round * 2);
    let machineMove;
    let demonMove;
    state.units = state.units.map(unit => {
      const next = enterPhase(unit, unit.casts ?? 0);
      if (!next.hp) return next;
      if (next.key === 'final-demon') {
        const obstacles = state.realm ? new Map([...state.spikes, ...[...state.realm.rocks, ...state.realm.holes].map(index => [index, Infinity])]) : state.spikes;
        const choice = glitch.finalDestination(game, next, board, obstacles);
        if (!choice) return next;
        const demon = { ...next, spikes: obstacles, heading: choice.heading, lastSquare: next.index };
        demonMove = moveBoss(game, demon, board, choice.index);
        delete demon.spikes;
        if (demonMove) for (const cell of demon.cells) state.gears?.delete(cell);
        return demon;
      }
      if (next.id !== 'machine') return next;
      const fighter = { ...next };
      machineMove = machine.travel(game, fighter, state, board);
      return fighter;
    });
    const handsRemain = state.units.some(unit => unit.id === 'glitch' && unit.hp);
    if (!handsRemain && state.apparition) {
      board[state.apparition.index] = null;
      state.apparition = null;
    }
    const awakening = awakenDemon(game, state, board);
    const livingKeys = new Set(unitsOnBoard(state).filter(unit => unit.hp).map(unit => unit.key));
    state.intents = state.intents.filter(intent => livingKeys.has(intent.key));
    let event;
    if (state.hp > 0 && state.ply % round === 0) {
      const soldiers = patrol(game, state, board, lostKings);
      if (charge === 0) {
        const actions = [];
        state.units = state.units.map(unit => {
          const intent = state.intents.find(pending => pending.key === unit.key);
          if (!intent) return unit;
          const fighter = { ...unit, ply: state.ply, spikes: state.spikes, frozen: state.frozen, gears: state.gears };
          actions.push(resolve(game, fighter, intent, board, lostKings));
          const { ply, spikes, frozen, gears, ...updated } = fighter;
          return updated;
        });
        if (state.apparition) {
          const beam = state.intents.find(intent => intent.key === state.apparition.key);
          if (beam) actions.push(resolve(game, state.apparition, beam, board, lostKings));
          board[state.apparition.index] = null;
          state.apparition = null;
        }
        if (actions.length) event = { actions, strike: new Set(actions.flatMap(action => [...(action.strike ?? [])])) };
        state.intents = [];
      } else {
        const selected = new Set();
        for (let i = 0; i < state.units.length && selected.size < 2; i++) {
          const index = state.cursor % state.units.length;
          state.cursor = (state.cursor + 1) % state.units.length;
          if (state.units[index].hp && !(awakening && state.units[index].key === 'final-demon')) selected.add(index);
        }
        state.intents = [];
        state.units = state.units.map((unit, index) => {
          if (!selected.has(index)) return unit;
          const casts = unit.casts ?? 0;
          const intent = plan(game, { ...unit, ply: state.ply, spikes: state.spikes, gears: state.gears }, board, casts);
          state.intents.push({ ...intent, id: unit.id, key: unit.key, bossName: bossLabel(unit) });
          return { ...unit, casts: casts + 1 };
        });
        const wave = Math.floor(state.ply / (round * 2));
        if (handsRemain && wave % 3 === 2) {
          const beam = glitch.apparitionPlan(game, board, state.spikes);
          if (beam) {
            const demon = fighter(game, 'demon', beam.index, glitch.demonProfile.hp);
            state.apparition = demon;
            board[demon.index] = { side: 'boss', kind: 'boss', id: demon.id, key: demon.key };
            state.intents.push({
              id: demon.id, key: demon.key, bossName: bossLabel(demon), kind: 'demonLaser',
              label: titles.demonLaser, cells: beam.cells, lethal: true,
            });
          }
        }
      }
      if (soldiers.length) event = { ...event, soldiers };
    }
    const actions = event?.actions ?? [];
    const realmEffect = updateDimension(game, state, board, actions, awakening);
    for (const action of actions) {
      if (action.scpCells) action.scps = dimensions.summon(state, board, action.scpCells);
    }
    if (state.ply % Math.max(3, game.sides.length) === 0 && !actions.some(action => action.scps?.length)) {
      const minionEffects = dimensions.minions(game, state, board);
      if (minionEffects.length) event = { ...event, minionEffects };
    }
    if (Object.keys(realmEffect).length) event = { ...event, realmEffect };
    state.hp = state.units.reduce((total, unit) => total + unit.hp, 0);
    state.danger = new Set(state.intents.flatMap(intent => intent.lethal ? intent.cells : []));
    for (const index of state.frozen.keys()) if (!isPlayer(board[index])) state.frozen.delete(index);
    if (machineMove) event = { ...event, machineMove };
    if (demonMove) event = { ...event, demonMove };
    if (awakening) event = { ...event, ...awakening };
    return { boss: state, event, lostKings };
  }

  return { profiles, damage, titles, start, at, unitsOnBoard, bossLabel, interval, gearExit: machine.exitFor, damageBoss, plan, advance };
})(
  typeof module === 'undefined' ? ChessOtter : require('./otter.js'),
  typeof module === 'undefined' ? ChessMachine : require('./machine.js'),
  typeof module === 'undefined' ? ChessGlitch : require('./glitch.js'),
  typeof module === 'undefined' ? ChessDimensions : require('./dimensions.js'),
);

if (typeof module !== 'undefined') module.exports = ChessBosses;
