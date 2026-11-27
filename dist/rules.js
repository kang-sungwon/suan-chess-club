'use strict';

const ChessRules = ((craftingRules, scpRules, captureRules) => {
  const files = 'abcdefgh';
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const diagonals = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const straights = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const kingSteps = [...diagonals, ...straights];
  const knightSteps = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  const opposite = color => color === 'w' ? 'b' : 'w';
  const colorOf = piece => piece === piece.toUpperCase() ? 'w' : 'b';
  const colored = (piece, color) => color === 'w' ? piece.toUpperCase() : piece;
  const row = index => Math.floor(index / 8);
  const file = index => index % 8;
  const name = index => files[file(index)] + (8 - row(index));
  const square = notation => (8 - Number(notation[1])) * 8 + files.indexOf(notation[0]);
  function wallsOf(position) {
    const { walls, craftWalls, scp } = position;
    if (position.chaos) return new Set([...walls ?? [], ...craftWalls ?? [], ...scp?.blocked ?? []]);
    return walls ?? craftWalls ?? scp?.blocked;
  }
  const craftHp = (position, index) => position.craftHealth?.get(index) ?? position.crafted?.get(index)?.hp;

  function offset(index, dy, dx) {
    const y = row(index) + dy;
    const x = file(index) + dx;
    return y >= 0 && y < 8 && x >= 0 && x < 8 ? y * 8 + x : -1;
  }

  function fromFen(fen = start) {
    const [placement, turn, rights, ep, halfmove] = fen.split(' ');
    const board = [...placement.replaceAll('/', '')].flatMap(letter =>
      /[1-8]/.test(letter) ? Array(Number(letter)).fill(null) : [letter]
    );
    return { board, turn, rights: rights === '-' ? '' : rights, ep: ep === '-' ? -1 : square(ep), halfmove: Number(halfmove) };
  }

  function attacked(board, index, by, walls, crafted, holes) {
    const matches = (target, piece) => board[target] === colored(piece, by);
    const pawnRow = by === 'w' ? 1 : -1;
    if (matches(offset(index, pawnRow, -1), 'p') || matches(offset(index, pawnRow, 1), 'p')) return true;
    if (knightSteps.some(([dy, dx]) => matches(offset(index, dy, dx), 'n'))) return true;

    for (const [dy, dx] of kingSteps) {
      let target = offset(index, dy, dx);
      if (matches(target, 'k')) return true;
      const slider = dy && dx ? 'b' : 'r';
      while (target !== -1 && !walls?.has(target) && !holes?.has(target)) {
        if (board[target]) {
          if (matches(target, slider) || matches(target, 'q')) return true;
          break;
        }
        target = offset(target, dy, dx);
      }
    }
    for (const [from, recipe] of crafted ?? []) {
      if (board[from] && colorOf(board[from]) === by && craftingRules.targets(board, from, recipe, by, walls).has(index)) return true;
    }
    return false;
  }

  function inCheck(position, color = position.turn) {
    return attacked(position.board, position.board.indexOf(colored('k', color)), opposite(color), wallsOf(position), position.crafted, position.holes);
  }

  function scpFrozen(position, index) {
    return position.scp?.frozen === index || position.scp?.paralyzed?.has(index);
  }

  function immobilized(position, index) {
    return position.stunned?.has(index) || scpFrozen(position, index);
  }

  function pawnMoves(position, from, push) {
    const { board, turn, ep, spiders } = position;
    const walls = wallsOf(position);
    const direction = turn === 'w' ? -1 : 1;
    const firstRow = turn === 'w' ? 6 : 1;
    const lastRow = turn === 'w' ? 0 : 7;
    function add(to, extra = {}) {
      if (row(to) === lastRow && !durableHit(position, { from, to, capturedAt: extra.capturedAt })) {
        for (const promotion of 'qrbn') push(to, { promotion });
      } else {
        push(to, extra);
      }
    }
    const one = offset(from, direction, 0);
    if (one !== -1 && !board[one] && !walls?.has(one)) {
      add(one);
      const two = offset(from, direction * 2, 0);
      if (row(from) === firstRow && !board[two] && !walls?.has(two)) add(two, { ep: one });
    }
    for (const dx of [-1, 1]) {
      const to = offset(from, direction, dx);
      if (to === -1 || walls?.has(to)) continue;
      if (to === ep) add(to, { capturedAt: offset(to, -direction, 0) });
      else if (board[to] ? colorOf(board[to]) !== turn : spiders?.includes(to)) add(to);
    }
  }

  function castleMoves(position, from, push) {
    const { board, turn, rights, stunned, crafted, holes } = position;
    const walls = wallsOf(position);
    const home = turn === 'w' ? 60 : 4;
    const enemy = opposite(turn);
    if (from !== home || attacked(board, home, enemy, walls, crafted, holes)) return;
    const blocked = index => board[index] || walls?.has(index);

    for (const side of [1, -1]) {
      const right = colored(side === 1 ? 'k' : 'q', turn);
      const rookFrom = home + (side === 1 ? 3 : -4);
      const middle = home + side;
      const to = home + side * 2;
      if (!rights.includes(right) || board[rookFrom] !== colored('r', turn) || stunned?.has(rookFrom) || scpFrozen(position, rookFrom)) continue;
      if (blocked(middle) || blocked(to) || (side === -1 && blocked(home - 3))) continue;
      const transit = board.slice();
      transit[middle] = transit[home];
      transit[home] = null;
      if (!attacked(transit, middle, enemy, walls, crafted, holes)) push(to, { rookFrom, rookTo: middle });
    }
  }

  function pseudoMoves(position, onlyFrom) {
    const { board, turn, stunned, crafted } = position;
    const walls = wallsOf(position);
    const moves = [];
    const pieces = onlyFrom === undefined ? board.keys() : [onlyFrom];
    for (const from of pieces) {
      const piece = board[from];
      if (!piece || colorOf(piece) !== turn || stunned?.has(from) || scpFrozen(position, from)) continue;
      const type = piece.toLowerCase();
      const push = (to, extra) => {
        if (board[to]?.toLowerCase() !== 'k') moves.push({ from, to, ...extra });
      };
      if (type === 'p') {
        pawnMoves(position, from, push);
        continue;
      }
      if (type === 'x') {
        const recipe = crafted?.get(from);
        if (recipe) for (const to of craftingRules.targets(board, from, recipe, turn, walls)) push(to);
        continue;
      }
      const steps = { n: knightSteps, k: kingSteps, b: diagonals, r: straights, q: kingSteps }[type];
      const slider = type === 'b' || type === 'r' || type === 'q';
      for (const [dy, dx] of steps) {
        let to = offset(from, dy, dx);
        while (to !== -1 && !walls?.has(to)) {
          const occupant = board[to];
          if (!occupant || colorOf(occupant) !== turn) push(to);
          if (occupant || !slider) break;
          to = offset(to, dy, dx);
        }
      }
      if (type === 'k') castleMoves(position, from, push);
    }
    return moves;
  }

  const cornerRights = { 0: 'q', 7: 'k', 56: 'Q', 63: 'K' };

  function moveRights(rights, piece, from, to) {
    if (piece === 'K') rights = rights.replace(/[KQ]/g, '');
    if (piece === 'k') rights = rights.replace(/[kq]/g, '');
    if (cornerRights[from]) rights = rights.replace(cornerRights[from], '');
    if (cornerRights[to]) rights = rights.replace(cornerRights[to], '');
    return rights;
  }

  function resolveRocks(position, next, capturedAt) {
    next.walls = position.falling ? new Set() : position.walls;
    next.stunned = new Map();
    for (const [index, remaining] of position.stunned ?? []) {
      if (index === capturedAt || !position.board[index] || !next.board[index]) continue;
      const ownerMoved = colorOf(position.board[index]) === position.turn;
      const turns = remaining - Number(ownerMoved);
      if (turns > 0) next.stunned.set(index, turns);
    }
    for (const index of position.falling ?? []) {
      if (next.board[index]) next.stunned.set(index, 2);
      else next.walls.add(index);
    }
  }

  function copyCraft(position) {
    return {
      crafted: new Map(position.crafted),
      craftHealth: new Map(position.craftHealth),
      craftUsed: new Set(position.craftUsed),
      craftWalls: new Set(),
    };
  }

  function removeCraft(position, index) {
    position.crafted.delete(index);
    position.craftHealth.delete(index);
    position.craftUsed.delete(index);
  }

  function transferCraft(before, next, from, to) {
    const recipe = before.crafted.get(from);
    const hp = craftHp(before, from);
    const used = before.craftUsed.has(from);
    removeCraft(next, from);
    if (!recipe) return;
    next.crafted.set(to, recipe);
    next.craftHealth.set(to, hp);
    if (used) next.craftUsed.add(to);
  }

  function craftTurn(position) {
    return { ...position, ...copyCraft(position), board: position.board.slice(), turn: opposite(position.turn), ep: -1, halfmove: 0 };
  }

  function durableHit(position, move) {
    const to = move.capturedAt ?? move.to;
    const hp = craftHp(position, to);
    const damage = position.crafted?.get(move.from)?.damage ?? 1;
    return hp > damage ? { to, hp: hp - damage, damage } : null;
  }

  function advance(position, move) {
    const { from, to, promotion, rookFrom, rookTo, capturedAt = to, ep = -1 } = move;
    const { turn } = position;
    const hit = durableHit(position, move);
    if (hit) {
      const next = craftTurn(position);
      next.craftHealth.set(hit.to, hit.hp);
      return next;
    }
    const board = position.board.slice();
    const piece = board[from];
    const captured = board[capturedAt];
    board[from] = null;
    board[capturedAt] = null;
    board[to] = promotion ? colored(promotion, turn) : piece;
    if (rookFrom !== undefined) {
      board[rookTo] = board[rookFrom];
      board[rookFrom] = null;
    }

    const rights = moveRights(position.rights, piece, from, to);
    const halfmove = captured || piece.toLowerCase() === 'p' ? 0 : position.halfmove + 1;
    const next = { board, turn: opposite(turn), rights, ep, halfmove };
    if (position.capture) next.capture = captureRules.advance(position.capture, turn, move.companion);
    if (position.chaos) next.chaos = true;
    if (position.holes) next.holes = position.holes;
    if (position.scp) {
      next.scp = scpRules.nextTurn(position.scp, position.board, position.turn);
      if (captured) next.scp.paralyzed?.delete(capturedAt);
    }
    if (position.walls) resolveRocks(position, next, capturedAt);
    if (position.crafted) {
      Object.assign(next, copyCraft(position));
      removeCraft(next, capturedAt);
      transferCraft(position, next, from, to);
    }
    return next;
  }

  function craftFamily(position, index) {
    const piece = position.board[index];
    if (!piece || colorOf(piece) !== position.turn) return null;
    const family = position.crafted?.get(index)?.family ?? piece.toLowerCase();
    return craftingRules.families[family] ? family : null;
  }

  function previewFusion(position, from, to) {
    if (!position.crafted || from === to) return null;
    const first = craftFamily(position, from);
    const second = craftFamily(position, to);
    if (!first || !second || (position.chaos && (immobilized(position, from) || immobilized(position, to)))) return null;
    const recipe = craftingRules.recipes.get(first + second);
    const next = craftTurn(position);
    next.board[from] = null;
    next.board[to] = colored('x', position.turn);
    removeCraft(next, from);
    removeCraft(next, to);
    next.crafted.set(to, recipe);
    next.craftHealth.set(to, recipe.hp);
    next.rights = moveRights(position.rights, position.board[from], from, to);
    return inCheck(next, position.turn) ? null : { from, to, recipe, position: next };
  }

  function legalFusions(position, from, limit = Infinity) {
    if (!position.crafted) return [];
    const owned = [...position.board.keys()].filter(index => craftFamily(position, index));
    const moves = [];
    for (const first of from === undefined ? owned : [from]) {
      for (const second of owned) {
        const result = previewFusion(position, first, second);
        if (result) moves.push(result);
        if (moves.length >= limit) return moves;
      }
    }
    return moves;
  }

  function previewPower(position, from, to) {
    const recipe = position.crafted?.get(from);
    const kind = recipe?.ability.power;
    const { board, turn, craftUsed, craftWalls } = position;
    if (!kind || craftUsed.has(from) || colorOf(board[from]) !== turn) return null;
    if (position.chaos && immobilized(position, from)) return null;
    const blocked = position.chaos ? wallsOf(position) : craftWalls;
    if (blocked.has(to)) return null;
    const dy = row(to) - row(from);
    const dx = file(to) - file(from);
    const distance = Math.max(Math.abs(dx), Math.abs(dy));
    const piece = board[to];
    const hp = craftHp(position, to);
    let destination = null;

    if (kind === 'rock') {
      if (distance !== 1 || piece) return null;
    } else if (kind === 'heal') {
      if (distance > 1 || !piece || colorOf(piece) !== turn || !(hp < position.crafted.get(to)?.hp)) return null;
    } else {
      const range = kind === 'wind' ? 2 : 3;
      if (!piece || piece.toLowerCase() === 'k' || colorOf(piece) === turn || distance > range) return null;
      if (dx && dy && Math.abs(dx) !== Math.abs(dy)) return null;
      const y = Math.sign(dy);
      const x = Math.sign(dx);
      for (let step = 1; step < distance; step++) {
        const between = offset(from, y * step, x * step);
        if (board[between] || blocked.has(between)) return null;
      }
      if (kind === 'wind') {
        destination = offset(to, y, x);
        if (destination === -1 || board[destination] || blocked.has(destination)) return null;
      }
    }

    const next = craftTurn(position);
    next.craftUsed.add(from);
    let captured = null;
    if (kind === 'rock') next.craftWalls.add(to);
    if (kind === 'heal') next.craftHealth.set(to, Math.min(hp + 2, position.crafted.get(to).hp));
    if (kind === 'wind') {
      const promoted = piece === 'P' && row(destination) === 0 ? 'Q'
        : piece === 'p' && row(destination) === 7 ? 'q' : piece;
      next.board[to] = null;
      next.board[destination] = promoted;
      transferCraft(position, next, to, destination);
      next.rights = moveRights(next.rights, piece, to, destination);
    }
    if (kind === 'bolt') {
      if (hp > 1) next.craftHealth.set(to, hp - 1);
      else {
        captured = piece;
        next.board[to] = null;
        removeCraft(next, to);
        next.rights = moveRights(next.rights, piece, to, to);
      }
    }
    if (inCheck(next, turn)) return null;
    return { from, to, kind, destination, captured, name: recipe.ability.name, position: next };
  }

  function legalPowers(position, from, limit = Infinity) {
    if (!position.crafted?.size) return [];
    const available = [];
    for (const index of from === undefined ? position.crafted.keys() : [from]) {
      if (!position.crafted.get(index)?.ability.power || position.craftUsed.has(index)
        || colorOf(position.board[index]) !== position.turn) continue;
      for (let to = 0; to < 64; to++) {
        const result = previewPower(position, index, to);
        if (result) available.push(result);
        if (available.length >= limit) return available;
      }
    }
    return available;
  }

  function legalMoves(position, from) {
    if (position.mineLoss || position.duelLoss || position.holeLoss || position.scpLoss) return [];
    const { turn, falling, walls } = position;
    const moves = pseudoMoves(position, from);
    if (position.capture) {
      moves.push(...captureRules.moves(position, from, {
        sideOf: colorOf, kindOf: piece => piece.toLowerCase(), offset,
        canLand: (piece, to) => !['P', 'p'].includes(piece) || row(to) !== (piece === 'P' ? 0 : 7),
      }));
    }
    return moves.filter(move => {
      const next = advance(position, move);
      if (inCheck(next, turn)) return false;
      return !falling || !inCheck({ ...next, walls }, turn);
    });
  }

  function chooseSquares(candidates, count, random) {
    const squares = new Set();
    for (let index = 0; index < count; index++) {
      const pick = Math.floor(random() * candidates.length);
      squares.add(candidates.splice(pick, 1)[0]);
    }
    return squares;
  }

  function warnOfRocks(position, random) {
    const walls = position.walls ?? new Set();
    const candidates = [...position.board.keys()].filter(index => !walls.has(index) && !position.scp?.blocked.has(index) && !position.holes?.has(index));
    const count = Math.min(candidates.length, 1 + Math.floor(random() * 5));
    const falling = chooseSquares(candidates, count, random);
    return { ...position, walls, falling, stunned: position.stunned ?? new Map() };
  }

  function detonateMines(position, next, move) {
    next.mines = new Set(position.mines);
    const blasts = [move.to, move.rookTo].filter(index => next.mines.delete(index));
    if (!blasts.length) return blasts;

    for (const index of blasts) discardPiece(next, index);
    if (blasts.includes(move.to)) next.ep = -1;
    next.halfmove = 0;
    const king = colored('k', position.turn);
    if (!next.board.includes(king) || inCheck(next, position.turn)) next.mineLoss = position.turn;
    return blasts;
  }

  function discardPiece(position, index) {
    position.board[index] = null;
    if (position.crafted) removeCraft(position, index);
    position.stunned?.delete(index);
    position.scp?.paralyzed?.delete(index);
    if (position.killer === index) position.killer = null;
  }

  function followPiece(position, from, to) {
    if (position.crafted) transferCraft(position, position, from, to);
    const stun = position.stunned?.get(from);
    if (stun) {
      position.stunned.delete(from);
      position.stunned.set(to, stun);
    }
    if (position.scp?.paralyzed?.delete(from)) position.scp.paralyzed.add(to);
    if (position.killer === from) position.killer = to;
  }

  function reserved(position, index) {
    return wallsOf(position)?.has(index) || position.holes?.has(index);
  }

  function pushWithBall(position, from, to, move) {
    if (to === -1 || position.board[to] || (position.chaos && reserved(position, to))) return false;
    const board = position.board.slice();
    const piece = board[from];
    const type = piece.toLowerCase();
    const owner = colorOf(piece);
    const promotionRank = owner === 'w' ? 0 : 7;
    board[from] = null;
    board[to] = type === 'p' && row(to) === promotionRank ? colored('q', owner) : piece;

    const displaced = { ...position, board };
    if (position.crafted) {
      displaced.crafted = new Map(position.crafted);
      if (displaced.crafted.delete(from)) displaced.crafted.set(to, position.crafted.get(from));
    }
    if (inCheck(displaced, opposite(position.turn)) || (type === 'k' && inCheck(displaced, owner))) {
      return false;
    }
    position.board = board;
    if (position.chaos) followPiece(position, from, to);
    position.rights = moveRights(position.rights, piece, from, to);
    if (position.ep === to || (move.ep !== undefined && move.to === from)) position.ep = -1;
    if (type === 'p') position.halfmove = 0;
    return true;
  }

  function rollBilliard(position, ballIndex, move) {
    const ball = position.balls[ballIndex];
    const { index: from } = ball;
    let { dy, dx } = ball;
    if (row(from) + dy < 0 || row(from) + dy > 7) dy = -dy;
    if (file(from) + dx < 0 || file(from) + dx > 7) dx = -dx;
    const target = offset(from, dy, dx);
    const hit = position.board[target];
    const destination = offset(target, dy, dx);
    const otherBallAt = index => position.balls.some((other, id) => id !== ballIndex && other.index === index);
    if ((position.chaos && reserved(position, target)) || otherBallAt(target) || (hit && (otherBallAt(destination) || !pushWithBall(position, target, destination, move)))) {
      position.balls[ballIndex] = { index: from, dy: -dy, dx: -dx };
      return { ball: ballIndex, from, to: from, pushed: null };
    }
    position.balls[ballIndex] = { index: target, dy, dx };
    return { ball: ballIndex, from, to: target, pushed: hit ? { from: target, to: destination } : null };
  }

  function rollBilliards(position, balls, move) {
    position.balls = balls.slice();
    const rolls = [];
    for (let step = 0; step < 2; step++) {
      for (const ballIndex of balls.keys()) rolls.push(rollBilliard(position, ballIndex, move));
    }
    return rolls;
  }

  const targetValue = { q: 9, r: 5, b: 3, n: 3, p: 1 };
  function movedKiller(before, move) {
    if (before.killer === move.from) return move.to;
    if (before.killer === move.rookFrom) return move.rookTo;
    if (before.killer === (move.capturedAt ?? move.to)) return null;
    return before.killer;
  }

  function resolveKiller(before, next, move) {
    let killer = next.chaos ? next.killer : movedKiller(before, move);
    next.killer = killer;
    if (killer === null || (!next.board[killer] || colorOf(next.board[killer]) !== before.turn)) return null;

    const opportunities = legalMoves({ ...next, turn: before.turn, ep: -1 }, killer);
    const targets = [...new Set(opportunities.map(option => option.to).filter(index => next.board[index]))];
    const value = index => targetValue[next.board[index].toLowerCase()];
    targets.sort((a, b) => value(b) - value(a) || a - b);
    for (const target of targets) {
      const board = next.board.slice();
      board[killer] = null;
      board[target] = null;
      if (inCheck({ ...next, board }, before.turn)) continue;

      let rights = moveRights(next.rights, next.board[killer], killer, killer);
      rights = moveRights(rights, next.board[target], target, target);
      next.rights = rights;
      next.board = board;
      discardPiece(next, killer);
      discardPiece(next, target);
      next.killer = null;
      next.halfmove = 0;
      if (killer === move.to) next.ep = -1;
      return { killer, target };
    }
    return null;
  }

  const spiderPrey = new Set(['p', 'n', 'b']);
  function roamSpiders(position, spiders, move, random) {
    const occupied = new Set(spiders);
    const turns = [];
    const choose = options => options[Math.floor(random() * options.length)];

    for (const from of spiders) {
      const neighbors = kingSteps.map(([dy, dx]) => offset(from, dy, dx))
        .filter(index => index !== -1 && !occupied.has(index) && (!position.chaos || !reserved(position, index)));
      const victims = neighbors.filter(index => {
        if (!spiderPrey.has(position.board[index]?.toLowerCase())) return false;
        const board = position.board.slice();
        board[index] = null;
        return !inCheck({ ...position, board }, opposite(position.turn));
      });
      if (victims.length) {
        const bitten = choose(victims);
        discardPiece(position, bitten);
        if (bitten === move.to) position.ep = -1;
        position.halfmove = 0;
        occupied.add(bitten);
        turns.push({ from, to: from, bitten });
      } else {
        const open = neighbors.filter(index => !position.board[index]);
        const to = open.length ? choose(open) : from;
        occupied.delete(from);
        occupied.add(to);
        turns.push({ from, to, bitten: null });
      }
    }

    position.spiders = [...occupied];
    return turns;
  }

  function usePortal(before, next, from) {
    next.portals = before.portals;
    if (!next.portals.includes(from) || !next.board[from]) return null;
    const to = next.portals.find(index => index !== from);
    if (next.board[to] || (next.chaos && reserved(next, to))) return null;

    const board = next.board.slice();
    board[to] = board[from];
    board[from] = null;
    const teleported = { ...next, board };
    if (next.crafted) {
      teleported.crafted = new Map(next.crafted);
      if (teleported.crafted.delete(from)) teleported.crafted.set(to, next.crafted.get(from));
    }
    if (inCheck(teleported, before.turn)) return null;
    next.board = board;
    if (next.chaos) {
      followPiece(next, from, to);
      next.rights = moveRights(next.rights, board[to], from, to);
    }
    next.ep = -1;
    return { from, to };
  }

  function deployReinforcement(before, next, move, captured) {
    const side = before.turn;
    next.reserves = { ...before.reserves };
    if (captured) next.reserves[side]++;
    if (!next.reserves[side]) return null;

    const start = side === 'w' ? 48 : 8;
    let to = -1;
    let nearest = 8;
    for (let column = 0; column < 8; column++) {
      const distance = Math.abs(file(move.to) - column);
      if (next.board[start + column] || (next.chaos && reserved(next, start + column)) || distance >= nearest) continue;
      to = start + column;
      nearest = distance;
    }
    if (to === -1) return null;

    next.board[to] = colored('p', side);
    next.reserves[side]--;
    next.halfmove = 0;
    return { to, side };
  }

  function loseDuel(before, from) {
    const { turn, board: original } = before;
    const attacker = original[from];
    const board = original.slice();
    board[from] = null;
    const next = { ...before, board, turn: opposite(turn), ep: -1, halfmove: 0 };
    if (before.chaos) {
      Object.assign(next, copyCraft(before));
      removeCraft(next, from);
    }
    next.rights = moveRights(before.rights, attacker, from, from);
    if (attacker.toLowerCase() === 'k' || inCheck(next, turn)) next.duelLoss = turn;
    return next;
  }

  function holeOnRoute(holes, from, to) {
    const dy = row(to) - row(from);
    const dx = file(to) - file(from);
    if (dx && dy && Math.abs(dx) !== Math.abs(dy)) return holes.has(to) ? to : null;
    const distance = Math.max(Math.abs(dx), Math.abs(dy));
    for (let step = 1; step <= distance; step++) {
      const index = offset(from, Math.sign(dy) * step, Math.sign(dx) * step);
      if (holes.has(index)) return index;
    }
    return null;
  }

  function holeFalls(position, move) {
    if (!position.holes?.size) return [];
    const transfers = [[move.from, move.to]];
    if (move.rookFrom !== undefined) transfers.push([move.rookFrom, move.rookTo]);
    return transfers.flatMap(([from, to]) => {
      const hole = holeOnRoute(position.holes, from, to);
      return hole === null ? [] : [{ from, hole, piece: position.board[from] }];
    });
  }

  function resolveHoles(before, move, falls) {
    const next = advance(before, move);
    if (!falls.length) return next;
    if (falls.some(fall => fall.from === move.from)) {
      const capturedAt = move.capturedAt ?? move.to;
      next.board[move.to] = before.board[move.to];
      next.board[capturedAt] = before.board[capturedAt];
      if (next.crafted) {
        removeCraft(next, move.to);
        if (before.crafted.has(capturedAt)) transferCraft(before, next, capturedAt, capturedAt);
      }
      next.ep = -1;
      next.rights = moveRights(before.rights, before.board[move.from], move.from, move.from);
    }
    if (falls.some(fall => fall.from === move.rookFrom)) next.board[move.rookTo] = null;
    next.halfmove = 0;
    const king = colored('k', before.turn);
    if (!next.board.includes(king) || inCheck(next, before.turn)) next.holeLoss = before.turn;
    return next;
  }

  function growHole(position, random) {
    const empty = position.board.flatMap((piece, index) => !piece && !reserved(position, index) && (!position.chaos || (!position.balls?.some(ball => ball.index === index) && !position.spiders?.includes(index) && !position.portals?.includes(index))) ? [index] : []);
    if (!empty.length) return null;
    const hole = empty[Math.floor(random() * empty.length)];
    position.holes = new Set(position.holes).add(hole);
    return hole;
  }

  function resolveScp(before, next, move, random, captured = before.board[move.capturedAt ?? move.to]) {
    const original = next.board.slice();
    const threats = new Map();
    function canAttack(from, target) {
      const turn = colorOf(original[from]);
      if (!threats.has(turn)) {
        const board = original.slice();
        board[target] = colored('p', opposite(turn));
        const obstacles = next.chaos ? new Set([...next.walls, ...next.craftWalls, ...next.holes]) : undefined;
        threats.set(turn, { board, turn, rights: '', ep: -1, walls: obstacles, crafted: next.crafted });
      }
      return pseudoMoves(threats.get(turn), from).some(option => option.to === target);
    }
    const capturedAt = move.capturedAt ?? move.to;
    const effect = scpRules.act(next, {
      mover: before.turn, captured, capturedAt, random, canAttack,
    });
    if (!effect) return null;
    for (const entry of effect.removed) discardPiece(next, entry.index);
    if (next.chaos) {
      for (const { from, to } of effect.moves) followPiece(next, from, to);
      if (effect.id === '049' && effect.cells.includes(next.killer)) next.killer = null;
    }

    for (const index of [0, 7, 56, 63]) {
      if (original[index]?.toLowerCase() === 'r' && next.board[index] !== original[index]) {
        next.rights = moveRights(next.rights, original[index], index, index);
      }
    }
    if (move.ep !== undefined && next.board[move.to] !== original[move.to]) next.ep = -1;
    if (next.scp.blocked.has(next.ep)) next.ep = -1;
    if (effect.removed.length || effect.moves.length || ['049', '500', '914'].includes(effect.id)) next.halfmove = 0;
    const white = next.board.includes('K');
    const black = next.board.includes('k');
    if (!white || !black) next.scpLoss = white ? 'b' : black ? 'w' : 'draw';
    else if (inCheck(next, before.turn)) next.scpLoss = before.turn;
    return effect;
  }

  function previewMove(position, move) {
    const hit = durableHit(position, move);
    const falls = hit ? [] : holeFalls(position, move);
    const next = position.holes && !hit ? resolveHoles(position, move, falls) : advance(position, move);
    if (position.chaos) {
      const arrived = !hit && !falls.some(fall => fall.from === move.from);
      const captured = arrived ? position.board[move.capturedAt ?? move.to] : null;
      variantEvents(position, next, move, { arrived, captured, random: () => .5, stationary: Boolean(hit) });
      return next;
    }
    if (position.portals) usePortal(position, next, move.to);
    if (position.balls) rollBilliards(next, position.balls, move);
    if (position.reserves) {
      deployReinforcement(position, next, move, position.board[move.capturedAt ?? move.to]);
    }
    if (position.spiders) {
      next.spiders = position.spiders.filter(index => index !== move.to && index !== move.rookTo);
    }
    if (position.scp) resolveScp(position, next, move, () => .5);
    return next;
  }

  function positionKey(position) {
    const hasEnPassant = position.ep !== -1 && legalMoves(position).some(move => move.capturedAt !== undefined);
    const chessKey = position.board.map(piece => piece ?? '.').join('') + position.turn + position.rights + (hasEnPassant ? position.ep : '-');
    const squaresKey = squares => [...squares].sort((a, b) => a - b).join(',');
    const keys = [chessKey];
    if (position.capture) keys.push(captureRules.key(position.capture));
    if (position.scp) {
      const { id, index, ply, blocked, frozen, paralyzed } = position.scp;
      keys.push(id, index, ply % scpRules.catalog[id].interval, squaresKey(blocked), frozen ?? '-', squaresKey(paralyzed ?? []));
    }
    if (position.holes) keys.push(squaresKey(position.holes));
    if (position.crafted) {
      const key = [...position.crafted].sort(([a], [b]) => a - b).map(([index, recipe]) =>
        [index, recipe.id, craftHp(position, index), Number(position.craftUsed.has(index))].join(':')
      );
      keys.push(key.join(','), squaresKey(position.craftWalls));
    }
    if (position.balls) keys.push(...position.balls.map(({ index, dy, dx }) => [index, dy, dx].join(',')));
    if (position.killer !== undefined) keys.push(position.killer ?? '-');
    if (position.spiders) keys.push(position.spiders.join(','));
    if (position.reserves) keys.push(position.reserves.w, position.reserves.b);
    if (position.mines) keys.push(squaresKey(position.mines));
    if (position.walls) {
      const stunnedKey = [...position.stunned].sort(([a], [b]) => a - b).map(([index, turns]) => index + ':' + turns);
      keys.push(squaresKey(position.walls), squaresKey(position.falling), stunnedKey.join(','));
    }
    return keys.join('|');
  }

  function insufficientMaterial(board) {
    const pieces = board.flatMap((piece, index) => {
      const type = piece?.toLowerCase();
      return type && type !== 'k' ? [{ type, index }] : [];
    });
    if (!pieces.length) return true;
    if (pieces.length === 1) return ['b', 'n'].includes(pieces[0].type);
    const squareColor = index => (row(index) + file(index)) % 2;
    return pieces.every(piece => piece.type === 'b' && squareColor(piece.index) === squareColor(pieces[0].index));
  }

  function notation(position, move, moves, captured) {
    if (move.rookFrom !== undefined) return move.to > move.from ? 'O-O' : 'O-O-O';
    const { from, to, promotion } = move;
    const piece = position.board[from];
    const type = piece.toUpperCase();
    let prefix = type === 'P' ? '' : type;
    if (type === 'P' && captured) prefix = files[file(from)];
    if (type !== 'P') {
      const alternatives = moves.filter(other => other.to === to && other.from !== from && position.board[other.from] === piece);
      if (alternatives.length) {
        if (alternatives.every(other => file(other.from) !== file(from))) prefix += files[file(from)];
        else if (alternatives.every(other => row(other.from) !== row(from))) prefix += 8 - row(from);
        else prefix += name(from);
      }
    }
    return prefix + (captured ? 'x' : '') + name(to) + (promotion ? '=' + promotion.toUpperCase() : '');
  }

  function variantEvents(before, next, move, { arrived, captured, random, stationary = false }) {
    const events = {};
    const { to } = move;
    if (before.chaos && stationary) {
      if (before.scp) next.scp = scpRules.nextTurn(before.scp, before.board, before.turn);
      resolveRocks(before, next);
      if (move.displaced !== undefined) {
        const stun = next.stunned.get(to);
        if (stun) {
          next.stunned.delete(to);
          next.stunned.set(move.displaced, stun);
        }
        if (next.scp?.paralyzed?.delete(to)) next.scp.paralyzed.add(move.displaced);
      }
    }
    if (before.chaos) {
      next.killer = arrived ? movedKiller(before, move) : before.killer;
      if (next.killer === to && move.displaced !== undefined) next.killer = move.displaced;
      if (next.killer != null && (!next.board[next.killer] || (move.fused && [move.from, to].includes(next.killer)))) next.killer = null;
      for (const index of next.crafted.keys()) {
        if (next.board[index]?.toLowerCase() !== 'x') removeCraft(next, index);
      }
    }
    if (before.mines) {
      const blasts = arrived ? detonateMines(before, next, move) : [];
      if (!arrived) next.mines = before.mines;
      if (blasts.length) events.blasts = blasts;
    }
    if (before.portals) {
      next.portals = before.portals;
      if (!before.chaos || (arrived && next.board[to])) events.portal = usePortal(before, next, to) ?? undefined;
    }
    if (before.balls) events.rolls = rollBilliards(next, before.balls, move);
    if (before.killer !== undefined) events.strike = resolveKiller(before, next, move) ?? undefined;
    if (before.spiders) {
      const caught = arrived ? before.spiders.filter(index => index === to || index === move.rookTo) : [];
      if (caught.length) {
        events.caughtSpiders = caught;
        next.halfmove = 0;
      }
      events.spiderTurns = roamSpiders(next, before.spiders.filter(index => !caught.includes(index)), move, random);
    }
    if (before.reserves) events.reinforcement = deployReinforcement(before, next, move, captured) ?? undefined;
    if (before.scp) events.scpEffect = resolveScp(before, next, move, random, captured) ?? undefined;
    if (before.holes) events.hole = growHole(next, random) ?? undefined;
    if (before.falling) Object.assign(next, warnOfRocks(next, random));
    return events;
  }

  class Chess {
    constructor(fen, {
      walls = false, mines = false, billiards = false, killer = false, spiders = false,
      portals = false, reinforcements = false, pvp = false, crafting = false, holes = false, scp = null, chaos = false,
      capture = false, random = Math.random,
    } = {}) {
      this.random = random;
      this.pvp = pvp || chaos;
      this.position = fromFen(fen);
      if (capture) this.position.capture = captureRules.create(random);
      if (chaos) this.position.chaos = true;
      if (scp || chaos) this.position.scp = scpRules.start(scp ?? '096', this.position.board);
      if (walls || chaos) this.position = warnOfRocks(this.position, random);
      if (mines || chaos) {
        const empty = this.position.board.flatMap((piece, index) =>
          piece || this.position.scp?.index === index ? [] : [index]);
        this.position.mines = chooseSquares(empty, Math.min(6, empty.length), random);
      }
      if (billiards || chaos) {
        this.position.balls = [
          { index: square('d3'), dy: -1, dx: 1 },
          { index: square('e6'), dy: 1, dx: -1 },
        ];
      }
      if (killer || chaos) {
        const candidates = this.position.board.flatMap((piece, index) =>
          piece && piece.toLowerCase() !== 'k' ? [index] : []
        );
        this.position.killer = candidates[Math.floor(random() * candidates.length)] ?? null;
      }
      if (spiders || chaos) this.position.spiders = chaos ? [square('c5'), square('e5')] : [square('d4'), square('e5')];
      if (portals || chaos) this.position.portals = chaos ? [square('c4'), square('f5')] : [square('d4'), square('e5')];
      if (reinforcements || chaos) this.position.reserves = { w: 0, b: 0 };
      if (crafting || chaos) Object.assign(this.position, copyCraft(this.position));
      if (holes || chaos) this.position.holes = new Set();
      this.history = [];
      this.keys = [positionKey(this.position)];
    }

    status(moves = legalMoves(this.position)) {
      if (this.position.mineLoss) return { type: 'mine', check: false, winner: opposite(this.position.mineLoss) };
      if (this.position.duelLoss) return { type: 'duel', check: false, winner: opposite(this.position.duelLoss) };
      if (this.position.holeLoss) return { type: 'hole', check: false, winner: opposite(this.position.holeLoss) };
      if (this.position.scpLoss === 'draw') return { type: 'scp-draw', check: false };
      if (this.position.scpLoss) return { type: 'scp', check: false, winner: opposite(this.position.scpLoss) };
      const check = inCheck(this.position);
      if (!moves.length && !legalFusions(this.position, undefined, 1).length && !legalPowers(this.position, undefined, 1).length) {
        return { type: check ? 'checkmate' : 'stalemate', check };
      }
      const { board, walls, crafted } = this.position;
      const materialDraw = walls || this.pvp || crafted || this.position.holes || this.position.scp || this.position.capture
        ? board.every(piece => !piece || piece.toLowerCase() === 'k')
        : insufficientMaterial(board);
      const reserves = this.position.reserves;
      if (materialDraw && !['096', '001'].includes(this.position.scp?.id) && !this.position.mines?.size && !reserves?.w && !reserves?.b) {
        return { type: 'material', check };
      }
      if (this.position.halfmove >= 100) return { type: 'fifty', check };
      if (this.keys.filter(key => key === this.keys.at(-1)).length >= 3) return { type: 'repetition', check };
      return { type: 'active', check };
    }

    play(from, to, promotion, duelWinner, companion) {
      if (this.position.capture?.pending) return null;
      const moves = legalMoves(this.position);
      if (this.status(moves).type !== 'active') return null;
      const move = moves.find(option => option.from === from && option.to === to && option.promotion === promotion && option.companion === companion);
      if (!move) return null;
      const before = this.position;
      const hit = durableHit(before, move);
      const falls = hit ? [] : holeFalls(before, move);
      const fellShort = falls.some(fall => fall.from === from);
      const target = before.board[move.capturedAt ?? to];
      const needsDuel = this.pvp && target && !fellShort;
      if (needsDuel && duelWinner !== 'attacker' && duelWinner !== 'defender') return null;
      const defenderWon = needsDuel && duelWinner === 'defender';
      const arrived = !defenderWon && !hit && !fellShort;
      const captured = arrived ? target : null;
      const caughtSpider = arrived && before.spiders?.includes(to);
      const san = notation(before, move, moves.filter(option => option.companion === companion), target || caughtSpider);
      this.position = defenderWon ? loseDuel(before, from)
        : before.holes && !hit ? resolveHoles(before, move, falls) : advance(before, move);
      const events = variantEvents(before, this.position, move, {
        arrived, captured, stationary: defenderWon || Boolean(hit), random: this.random,
      });
      if (this.position.capture) {
        const result = captureRules.follow(this.position, move, before.turn, () => legalMoves(this.position), 8, this.random);
        this.position.capture = result.state;
        if (result.animal) events.animal = result.animal;
      }
      this.keys.push(positionKey(this.position));
      const status = this.status();
      const suffix = status.type === 'checkmate' ? '#' : status.check ? '+' : '';
      const record = { ...move, before, captured, san: san + suffix, ...events };
      if (needsDuel) record.duel = duelWinner;
      if (hit && !defenderWon) record.hit = hit;
      if (falls.length) record.falls = falls;
      this.history.push(record);
      return record;
    }

    resolveCapture(outcome) {
      const state = captureRules.settle(this.position.capture, outcome);
      if (!state) return false;
      this.position = { ...this.position, capture: state };
      this.keys[this.keys.length - 1] = positionKey(this.position);
      return true;
    }

    fuse(from, to) {
      const before = this.position;
      const fusion = previewFusion(before, from, to);
      if (!fusion || this.status().type !== 'active') return null;
      this.position = fusion.position;
      const events = before.chaos ? variantEvents(before, this.position, { from, to, fused: true }, {
        arrived: false, captured: null, stationary: true, random: this.random,
      }) : {};
      this.keys.push(positionKey(this.position));
      const status = this.status();
      const suffix = status.type === 'checkmate' ? '#' : status.check ? '+' : '';
      const record = { from, to, before, captured: null, craft: fusion.recipe, ...events, san: '제작 ' + name(to) + suffix };
      this.history.push(record);
      return record;
    }

    power(from, to) {
      const before = this.position;
      const power = previewPower(before, from, to);
      if (!power || this.status().type !== 'active') return null;
      const { position, captured, kind, destination, name: ability } = power;
      this.position = position;
      const events = before.chaos ? variantEvents(before, this.position, { from, to, displaced: destination ?? undefined }, {
        arrived: false, captured: captured ?? null, stationary: true, random: this.random,
      }) : {};
      this.keys.push(positionKey(position));
      const record = { from, to, before, captured, ...events, power: { kind, destination, name: ability }, san: ability + ' ' + name(to) };
      this.history.push(record);
      return record;
    }

    undo() {
      const record = this.history.pop();
      if (!record) return false;
      this.keys.pop();
      this.position = record.before;
      return true;
    }
  }

  return { Chess, fromFen, legalMoves, legalFusions, legalPowers, advance, previewMove, craftHp, holeFalls, inCheck, name, square, colorOf, opposite };
})(
  typeof module === 'undefined' ? ChessCraft : require('./craft.js'),
  typeof module === 'undefined' ? ChessScp : require('./scp.js'),
  typeof module === 'undefined' ? ChessCapture : require('./capture.js'),
);

if (typeof module !== 'undefined') module.exports = ChessRules;
