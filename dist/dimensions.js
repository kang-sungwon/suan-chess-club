'use strict';

const ChessDimensions = (craft => {
  const catalog = {
    fog: ['암흑 모드', '가운데 두 줄의 기물이 안개에 가려져요.'],
    mines: ['지뢰 모드', '숨은 지뢰를 밟으면 기물이 사라져요.'],
    portals: ['포털 모드', '두 포털 사이를 순간이동할 수 있어요.'],
    walls: ['벽 모드', '예고된 낙석에 맞으면 기절하고, 빈칸에는 돌벽이 생겨요.'],
    billiards: ['당구 모드', '두 당구공이 움직이며 기물을 밀어요.'],
    killer: ['비밀 킬러 모드', '비밀 킬러가 손이 닿는 미니언과 함께 사라져요.'],
    spiders: ['거미 모드', '거미가 폰·나이트·비숍을 물어 거미로 바꿔요.'],
    reinforcements: ['지원군 모드', '적을 제거하면 빈 시작 칸에 폰이 나타나요.'],
    pvp: ['PvP 모드', '미니언을 잡으려면 결투에서 이겨야 해요.'],
    crafting: ['제작 모드', '킹을 제외한 같은 편 기물 두 개를 합쳐 강한 기물을 만들어요.'],
    holes: ['죽음 구멍 모드', '구멍을 밟거나 지나가면 기물이 떨어져요.'],
    scp: ['SCP 모드', '판에 SCP 미니언이 등장해 능력을 써요.'],
    chaos: ['막장 모드', '안개·낙석·지뢰·당구공·킬러·거미·포털·지원군·결투·제작·구멍·SCP가 함께 작동해요.'],
    boss: ['보스 대결', '악마를 돕는 바위 골렘이 등장해요.'],
    siege: ['보스 총공세', '두 보스가 더 나타나 함께 싸워요.'],
    classic: ['기본 모드', '판에서 생기는 특수 효과가 잠시 멈춰요.'],
  };
  const ids = Object.keys(catalog);
  const chaos = new Set(ids.slice(0, ids.indexOf('chaos')));
  const active = (realm, id) => realm?.id === id || (realm?.id === 'chaos' && chaos.has(id));
  const scps = ['096', '173', '106'];
  const scpNotes = { '096': '위협 제거', '173': '주변 기물 정지', '106': '기물 끌어당기기' };
  const directions = [[-1, 0], [0, 1], [1, 0], [0, -1], [-1, -1], [-1, 1], [1, 1], [1, -1]];
  const player = unit => unit && unit.side !== 'boss';
  const distance = (size, a, b) => Math.max(Math.abs(Math.floor(a / size) - Math.floor(b / size)), Math.abs(a % size - b % size));
  const row = (game, index) => Math.floor(index / game.size);
  const playable = (game, index) => game.cell(row(game, index), index % game.size) !== -1;
  const blocked = (state, index) => state.spikes.has(index) || state.realm?.rocks.has(index);
  const near = (game, from) => directions.map(([dy, dx]) => game.offset(from, dy, dx)).filter(index => index !== -1);
  const free = (game, state, board, index) => Number.isInteger(index) && index !== -1 && playable(game, index) && !board[index] && !blocked(state, index)
    && !state.realm?.holes.has(index);
  const fog = (game, realm, index) => active(realm, 'fog') && Math.abs(row(game, index) - (game.size - 1) / 2) < 1;

  function sample(values, count, seed) {
    return [...values].sort((a, b) => ((Math.imul(a + 17, 2654435761) ^ Math.imul(seed + 13, 1597334677)) >>> 0)
      - ((Math.imul(b + 17, 2654435761) ^ Math.imul(seed + 13, 1597334677)) >>> 0) || a - b).slice(0, count);
  }

  function summon(state, board, cells) {
    const result = [];
    let slots = 4 - board.filter(unit => unit?.kind === 'scp-minion').length;
    let seq = state.scpSeq ?? 0;
    for (const index of cells) {
      if (!slots) break;
      if (board[index] || blocked(state, index)) continue;
      const scp = scps[seq++ % scps.length];
      board[index] = { side: 'boss', kind: 'scp-minion', scp };
      result.push({ index, scp });
      slots--;
    }
    state.scpSeq = seq;
    return result;
  }

  function minions(game, state, board) {
    const effects = [];
    for (const [index, unit] of board.entries()) {
      if (unit?.kind !== 'scp-minion') continue;
      const reach = unit.scp === '106' ? 5 : unit.scp === '173' ? 3 : 8;
      const prey = board.flatMap((piece, square) =>
        player(piece) && piece.kind !== 'k' && distance(game.size, index, square) <= reach ? [square] : []
      ).sort((a, b) => distance(game.size, index, a) - distance(game.size, index, b) || a - b);
      if (unit.scp === '096') {
        const target = prey.find(from => game.moves(from, { board, boss: state, turn: board[from].side }).some(move => move.to === index));
        if (target !== undefined) {
          board[target] = null;
          state.frozen.delete(target);
          effects.push({ index, scp: unit.scp, target });
        }
      } else if (unit.scp === '173' && prey.length) {
        state.frozen.set(prey[0], state.ply + game.sides.length + 1);
        effects.push({ index, scp: unit.scp, target: prey[0] });
      } else if (unit.scp === '106') {
        for (const from of prey) {
          const to = game.offset(from, Math.sign(row(game, index) - row(game, from)), Math.sign(index % game.size - from % game.size));
          if (!free(game, state, board, to)) continue;
          relocate(game, state, board, from, to);
          effects.push({ index, scp: unit.scp, target: to, movement: { from, to } });
          break;
        }
      }
    }
    return effects;
  }

  function next(game, state, board, ply) {
    const previous = state.realm;
    const order = ((previous?.order ?? -1) + 1) % ids.length;
    const id = ids[order];
    const realm = { id, order, began: ply, mines: new Set(), holes: new Set(), rocks: new Set(), warning: new Set(),
      portals: [], balls: [], killer: null };
    for (const [index, unit] of board.entries()) {
      if (unit?.kind === 'realm-spider') board[index] = null;
    }
    const empties = [...board.keys()].filter(index => free(game, { ...state, realm }, board, index));
    const fronts = empties.filter(index => board.some((unit, at) => player(unit) && distance(game.size, at, index) <= 2));
    const picks = sample(fronts.length > 12 ? fronts : empties, 14, ply);
    if (active(realm, 'mines')) realm.mines = new Set(picks.slice(0, 7));
    if (active(realm, 'portals')) realm.portals = picks.slice(7, 9);
    if (active(realm, 'billiards')) realm.balls = picks.slice(9, 11).map((index, i) => ({ index, dy: 1, dx: i ? 1 : -1 }));
    if (active(realm, 'spiders')) {
      for (const index of picks.slice(11, 13)) board[index] = { side: 'boss', kind: 'realm-spider' };
    }
    if (active(realm, 'killer')) {
      const candidates = board.flatMap((unit, index) => player(unit) && unit.kind !== 'k' ? [index] : []);
      const index = sample(candidates, 1, ply)[0];
      if (index !== undefined) realm.killer = { index, side: board[index].side };
    }
    if (active(realm, 'scp')) summon(state, board, picks.slice(2, 4).filter(index => !realm.mines.has(index)));
    return realm;
  }

  function hole(game, state, from, to) {
    const holes = state?.realm?.holes;
    if (!holes?.size) return -1;
    const dy = row(game, to) - row(game, from);
    const dx = to % game.size - from % game.size;
    if (dy && dx && Math.abs(dy) !== Math.abs(dx)) return holes.has(to) ? to : -1;
    for (let i = 1; i <= Math.max(Math.abs(dx), Math.abs(dy)); i++) {
      const index = game.offset(from, Math.sign(dy) * i, Math.sign(dx) * i);
      if (holes.has(index)) return index;
    }
    return -1;
  }

  function recipeFor(state, from, to, turn, board) {
    if (!active(state?.realm, 'crafting') || from === to || state.frozen.has(from) || state.frozen.has(to)) return null;
    const a = board[from], b = board[to];
    if (a?.side !== turn || b?.side !== turn || a.kind === 'k' || b.kind === 'k') return null;
    return craft.recipes.get((a.recipe?.family ?? a.kind) + (b.recipe?.family ?? b.kind));
  }

  function duel(state, board, from, to) {
    return active(state?.realm, 'pvp') && player(board[from]) && ['soldier', 'realm-spider', 'scp-minion'].includes(board[to]?.kind);
  }

  function relocate(game, state, board, from, to) {
    const unit = board[from];
    const kind = unit.kind === 'p' && game.pawnForward(to, unit.side) === -1 ? 'q' : unit.kind;
    board[to] = { ...unit, kind, first: false };
    board[from] = null;
    const expiry = state.frozen.get(from);
    if (state.frozen.delete(from)) state.frozen.set(to, expiry);
  }

  function onMove(game, state, board, move) {
    const previous = state.realm;
    const realm = { ...previous, mines: new Set(previous.mines) };
    const next = { ...state, realm, frozen: new Map(state.frozen) };
    const event = {};
    const lostKings = new Set();
    let landing = move.landing;
    if (landing !== -1 && realm.portals.includes(landing)) {
      const exit = realm.portals.find(index => index !== landing);
      if (free(game, next, board, exit)) {
        relocate(game, next, board, landing, exit);
        event.portal = { from: landing, to: exit };
        landing = exit;
      }
    }
    if (landing !== -1 && realm.mines.delete(landing)) {
      if (board[landing]?.kind === 'k') lostKings.add(board[landing].side);
      board[landing] = null;
      event.mine = landing;
    }
    if (realm.killer && move.from === realm.killer.index && move.landing !== -1) {
      realm.killer = { ...realm.killer, index: landing };
    }
    if (realm.killer && board[realm.killer.index]?.side !== realm.killer.side) realm.killer = null;
    if (realm.killer?.side === move.side) {
      const from = realm.killer.index;
      const target = game.moves(from, { board, boss: next, turn: move.side }).map(option => option.to)
        .find(index => board[index]?.side === 'boss' && board[index].kind !== 'boss');
      if (target !== undefined) {
        board[from] = board[target] = null;
        realm.killer = null;
        event.killer = { from, to: target };
      }
    }
    if (move.captured && active(realm, 'reinforcements')) {
      const index = (game.pawnHomes[move.side] ?? []).find(index => free(game, next, board, index));
      if (index !== undefined) {
        board[index] = { kind: 'p', side: move.side, first: true };
        event.reinforced = index;
      }
    }
    return { state: next, event, lostKings };
  }

  function tick(game, state, board) {
    const before = state.realm;
    const realm = { ...before, holes: new Set(before.holes), rocks: new Set(), warning: new Set() };
    state.realm = realm;
    const event = {};
    if (active(realm, 'walls')) {
      for (const index of before.warning) {
        const unit = board[index];
        if (player(unit)) state.frozen.set(index, state.ply + game.sides.length * 2 + 1);
        else if (!unit) realm.rocks.add(index);
      }
      event.rocks = before.warning;
      const zone = board.flatMap((unit, index) => playable(game, index) && (player(unit) || (!unit && board.some((piece, at) =>
        player(piece) && distance(game.size, at, index) <= 1))) ? [index] : []);
      realm.warning = new Set(sample(zone, 1 + state.ply % 5, state.ply));
    }
    if (active(realm, 'billiards')) {
      realm.balls = before.balls.map(ball => {
        let { index, dy, dx } = ball;
        for (let step = 0; step < 2; step++) {
          let to = game.offset(index, dy, dx);
          if (to === -1) {
            dy = -dy; dx = -dx;
            to = game.offset(index, dy, dx);
          }
          if (to === -1 || blocked(state, to) || board[to]?.side === 'boss') break;
          if (player(board[to])) {
            const exit = game.offset(to, dy, dx);
            if (!free(game, state, board, exit)) break;
            relocate(game, state, board, to, exit);
          }
          index = to;
        }
        return { index, dy, dx };
      });
    }
    if (active(realm, 'spiders')) {
      const spiders = board.flatMap((unit, index) => unit?.kind === 'realm-spider' ? [index] : []);
      for (const from of spiders) {
        const candidates = near(game, from).filter(to => !blocked(state, to) && !realm.holes.has(to));
        const bite = candidates.find(to => player(board[to]) && ['p', 'n', 'b'].includes(board[to].kind));
        if (bite !== undefined) {
          board[bite] = { side: 'boss', kind: 'realm-spider' };
          state.frozen.delete(bite);
        } else {
          const to = sample(candidates.filter(index => !board[index]), 1, state.ply + from)[0];
          if (to !== undefined) {
            board[to] = board[from];
            board[from] = null;
          }
        }
      }
    }
    if (active(realm, 'holes')) {
      const candidates = [...board.keys()].filter(index => free(game, state, board, index) && !realm.portals.includes(index));
      const index = sample(candidates, 1, state.ply)[0];
      if (index !== undefined) {
        realm.holes.add(index);
        event.hole = index;
      }
    }
    return event;
  }

  return { catalog, ids, active, fog, next, tick, summon, minions, scpNotes, hole, recipeFor, duel, onMove };
})(typeof module === 'undefined' ? ChessCraft : require('./craft.js'));

if (typeof module !== 'undefined') module.exports = ChessDimensions;
