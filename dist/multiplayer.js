'use strict';

const ChessMultiplayer = ((bossRules, dimensions, captureRules) => {
  const sides = ['w', 'b', 'r', 'u', 'g', 'y', 'v'];
  const armies = 'rnbqkbnr';
  const straight = [[-1, 0], [0, 1], [1, 0], [0, -1]];
  const diagonal = [[-1, -1], [-1, 1], [1, 1], [1, -1]];
  const adjacent = [...straight, ...diagonal];
  const knight = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  const north = [-1, 0];
  const south = [1, 0];
  const east = [0, 1];
  const west = [0, -1];
  const directions = { w: north, b: south, r: east, u: west, g: north, y: south, v: east };
  const boardSizes = { 2: 8, 3: 12, 4: 14, 7: 22 };
  const steps = { r: straight, b: diagonal, q: adjacent, k: adjacent, n: knight };
  const sliding = new Set(['r', 'b', 'q']);
  const value = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
  const { profiles: bosses, damage: bossDamage } = bossRules;

  class MultiChess {
    constructor(count, { boss = null, mode = 'classic', scp = '096', random = Math.random } = {}) {
      const wide = count === 7;
      const corrupted = boss === 'glitch' || boss === 'all';
      const bossSize = boss === 'otter' ? 8 + count * 2 : 0;
      this.size = corrupted ? 26 : Math.max(boardSizes[count], bossSize);
      const homeStart = (this.size - (wide ? 16 : 8)) / 2;
      this.corner = corrupted ? 2 : homeStart;
      this.sides = sides.slice(0, count);
      this.history = [];
      this.random = random;
      const edge = this.size - 1;
      const homes = {
        w: (at, depth) => [edge - depth, at],
        b: (at, depth) => [depth, count === 2 ? at : edge - at],
        r: (at, depth) => [at, depth],
        u: (at, depth) => [edge - at - (wide ? 4 : 0), edge - depth],
        g: (at, depth) => [edge - depth, at + 8],
        y: (at, depth) => [depth, edge - at - 8],
        v: (at, depth) => [at + 8, depth],
      };
      const board = Array(this.size ** 2).fill(null);
      this.pawnHomes = Object.fromEntries(this.sides.map(side => [side, []]));
      for (const side of this.sides) {
        for (const [column, kind] of [...armies].entries()) {
          const [backRow, backFile] = homes[side](homeStart + column, 0);
          const [pawnRow, pawnFile] = homes[side](homeStart + column, 1);
          board[backRow * this.size + backFile] = { side, kind };
          this.pawnHomes[side].push(pawnRow * this.size + pawnFile);
          board[pawnRow * this.size + pawnFile] = { side, kind: 'p', first: true };
        }
      }
      this.position = { board, turn: 'w', alive: this.sides };
      if (mode === 'capture') this.position.capture = captureRules.create(random);
      if (!boss && mode !== 'classic' && mode !== 'capture') {
        const arena = { competitive: true, ply: 0, frozen: new Map(), spikes: new Map() };
        arena.realm = dimensions.create(this, arena, board, 0, mode, scp);
        this.position.arena = arena;
      }
      if (boss) {
        this.position.boss = bossRules.start(this, boss);
        for (const unit of bossRules.unitsOnBoard(this.position.boss)) {
          for (const index of unit.cells) board[index] = { side: 'boss', kind: 'boss', id: unit.id, key: unit.key };
        }
      }
    }

    cell(y, x) {
      const edge = this.size - this.corner;
      if (y < 0 || x < 0 || y >= this.size || x >= this.size) return -1;
      if ((y < this.corner || y >= edge) && (x < this.corner || x >= edge)) return -1;
      return y * this.size + x;
    }

    offset(index, dy, dx) {
      return this.cell(Math.floor(index / this.size) + dy, index % this.size + dx);
    }

    pawnForward(index, side) {
      return this.offset(index, ...directions[side]);
    }

    relative(index, side, dy, dx) {
      const [y, x] = directions[side];
      return this.offset(index, -dy * y + dx * x, -dy * x - dx * y);
    }

    name(index) {
      return String.fromCharCode(97 + index % this.size) + (this.size - Math.floor(index / this.size));
    }

    moves(onlyFrom, position = this.position) {
      const { board, turn, boss, arena } = position;
      const field = boss ?? arena;
      const canAttack = occupant => occupant && (boss ? occupant.side === 'boss' : occupant.side !== turn);
      const blocked = index => field?.spikes.has(index) || field?.realm?.rocks.has(index) || field?.realm?.scp?.blocked.has(index);
      const options = [];
      for (const from of onlyFrom === undefined ? board.keys() : [onlyFrom]) {
        const piece = board[from];
        if (piece?.side !== turn || field?.frozen.has(from)) continue;
        const { kind } = piece;
        if (piece.recipe) {
          for (const to of dimensions.craftTargets(this, position, from, blocked, canAttack)) options.push({ from, to });
          continue;
        }
        if (kind === 'p') {
          const [dy, dx] = directions[turn];
          const add = to => {
            if (this.pawnForward(to, turn) === -1) {
              for (const promotion of 'qrbn') options.push({ from, to, promotion });
            } else {
              options.push({ from, to });
            }
          };
          const one = this.pawnForward(from, turn);
          if (one !== -1 && !board[one] && !blocked(one)) {
            add(one);
            const two = this.pawnForward(one, turn);
            if (piece.first && two !== -1 && !board[two] && !blocked(two)) add(two);
          }
          for (const side of [-1, 1]) {
            const to = this.offset(from, dy + dx * side, dx + dy * side);
            if (canAttack(board[to]) && !blocked(to)) add(to);
          }
          continue;
        }
        for (const [dy, dx] of steps[kind]) {
          let to = this.offset(from, dy, dx);
          while (to !== -1 && !blocked(to)) {
            const occupant = board[to];
            if (!occupant || canAttack(occupant)) options.push({ from, to });
            if (occupant || !sliding.has(kind)) break;
            to = this.offset(to, dy, dx);
          }
        }
      }
      if (position.capture) {
        options.push(...captureRules.moves(position, onlyFrom, {
          sideOf: unit => unit.side, kindOf: unit => unit.kind,
          offset: (from, dy, dx) => this.offset(from, dy, dx),
          canLand: (unit, to) => unit.kind !== 'p' || this.pawnForward(to, unit.side) !== -1,
        }));
      }
      return options;
    }

    status() {
      const { alive, boss } = this.position;
      if (boss) {
        if (!boss.hp) return { type: 'boss-win' };
        if (!alive.length) return { type: 'boss-loss' };
        return { type: 'active' };
      }
      return alive.length === 1 ? { type: 'winner', winner: alive[0] } : { type: alive.length ? 'active' : 'draw' };
    }

    requiresDuel(from, to) {
      return dimensions.duel(this.position.boss ?? this.position.arena, this.position.board, from, to)
        && dimensions.hole(this, this.position.boss ?? this.position.arena, from, to) === -1
        && this.moves(from).some(move => move.to === to);
    }

    fusion(from, to) {
      if (from == null) return null;
      const { boss, arena, board, turn } = this.position;
      return dimensions.recipeFor(boss ?? arena, from, to, turn, board);
    }

    powerOptions(from, position = this.position) {
      if (from == null || !position.board[from]?.recipe?.ability.power) return [];
      const { boss, arena, board, turn } = position;
      return board.flatMap((piece, to) => dimensions.powerFor(this, boss ?? arena, board, from, to, turn) ? [to] : []);
    }

    craftAction(position = this.position) {
      const { boss, arena, board, turn } = position;
      const field = boss ?? arena;
      if (!field) return null;
      const candidates = board.flatMap((unit, index) => unit?.side === turn && !field.frozen.has(index) ? [index] : []);
      for (const from of candidates) {
        const [to] = this.powerOptions(from, position);
        if (to !== undefined) return { from, to, power: true };
      }
      if (!dimensions.active(field.realm, 'crafting')) return null;
      const [from, to] = candidates.filter(index => board[index].kind !== 'k');
      return to === undefined ? null : { from, to, fuse: true };
    }

    power(from, to) {
      const { boss, arena, board, turn } = this.position;
      const power = dimensions.powerFor(this, boss ?? arena, board, from, to, turn);
      return power ? this.play(from, to, undefined, undefined, power) : null;
    }

    play(from, to, promotion, duelWinner, power, companion) {
      if (this.position.capture?.pending) return null;
      const fusion = !power && this.fusion(from, to);
      if (this.status().type !== 'active' || (!power && !fusion && !this.moves(from).some(move =>
        move.to === to && move.promotion === promotion && move.companion === companion
      ))) return null;
      const before = this.position;
      const board = before.board.slice();
      const moving = board[from];
      const capture = before.capture && captureRules.advance(before.capture, before.turn, companion);
      let arena = before.arena;
      const field = before.boss ?? arena;
      const hole = fusion || power ? -1 : dimensions.hole(this, field, from, to);
      const needsDuel = !power && hole === -1 && dimensions.duel(field, board, from, to);
      if (needsDuel && !['attacker', 'defender'].includes(duelWinner)) return null;
      const lost = needsDuel && duelWinner === 'defender';
      const target = hole === -1 && !lost && !fusion && !power ? board[to] : null;
      const hitBoss = target?.kind === 'boss';
      const victim = hitBoss && bossRules.at(before.boss, to);
      const hit = hitBoss ? bossRules.damageBoss(before.boss, to, bossDamage[moving.kind] + (moving.recipe?.damage ?? 0), from, this.sides.length) : null;
      let boss = hit?.state ?? before.boss;
      const damage = moving.recipe?.damage ?? 1;
      const chipped = target?.craftHp > damage;
      const remainingHp = chipped ? target.craftHp - damage : null;
      const stayed = (hitBoss && !hit.defeated) || chipped || power;
      let captured = stayed ? null : target;
      if (chipped) board[to] = { ...target, craftHp: remainingHp };
      if (power) {
        const result = dimensions.usePower(this, field, board, from, to, power);
        captured = result.captured;
        if (boss) boss = result.state; else arena = result.state;
      }
      const eliminated = [];
      let alive = [...before.alive];
      const remove = side => {
        eliminated.push(side);
        alive = alive.filter(player => player !== side);
        for (let i = 0; i < board.length; i++) {
          if (board[i]?.side === side) board[i] = null;
        }
      };

      if (hit?.defeated) {
        for (const index of victim.cells) board[index] = null;
      }
      const landed = !stayed && !lost && hole === -1;
      if (!stayed) board[from] = null;
      if (landed) {
        board[to] = { ...moving, first: false, kind: promotion ?? moving.kind };
        if (fusion) Object.assign(board[to], { recipe: fusion, craftHp: fusion.hp, usedPower: false });
      }
      if ((lost || hole !== -1) && moving.kind === 'k') remove(moving.side);
      const gearExit = landed && !fusion ? bossRules.gearExit(boss, board, to) : -1;
      const gearWarp = gearExit === -1 ? null : { from: to, to: gearExit };
      if (gearWarp) {
        const unit = board[to];
        const kind = unit.kind === 'p' && this.pawnForward(gearExit, unit.side) === -1 ? 'q' : unit.kind;
        board[gearExit] = { ...unit, kind };
        board[to] = null;
      }
      if (captured?.kind === 'k') remove(captured.side);

      let realmMove;
      if (field?.realm) {
        const result = dimensions.onMove(this, boss ?? arena, board, { from, landing: landed && !fusion ? gearWarp?.to ?? to : -1,
          side: moving.side, captured: captured || hit?.defeated });
        if (boss) boss = result.state; else arena = result.state;
        realmMove = result.event;
        for (const side of result.lostKings) remove(side);
      }

      let bossAction;
      if (boss) {
        const result = bossRules.advance(this, boss, board);
        boss = result.boss;
        bossAction = result.event;
        for (const side of result.lostKings) remove(side);
      } else if (arena) {
        const result = dimensions.advance(this, arena, board, { from, to, side: moving.side, captured });
        arena = result.state;
        bossAction = { realmEffect: result.effect };
        for (const side of result.lostKings) remove(side);
      }

      let turn = before.turn;
      if (!boss || boss.hp) {
        const minimum = boss ? 0 : 1;
        for (let i = 1; alive.length > minimum && i <= this.sides.length; i++) {
          turn = this.sides[(this.sides.indexOf(before.turn) + i) % this.sides.length];
          if (!alive.includes(turn)) continue;
          const position = { board, turn, boss, arena, capture };
          if (this.moves(undefined, position).length || this.craftAction(position)) break;
          remove(turn);
        }
      }
      this.position = { board, turn: alive.length === 1 ? alive[0] : turn, alive };
      if (boss) this.position.boss = boss;
      if (arena) this.position.arena = arena;
      const san = power ? power.name + ' · ' + this.name(to)
        : chipped ? this.name(to) + ' 타격 · 남은 HP ' + remainingHp
        : fusion ? fusion.name + ' 제작 · ' + this.name(to) : hole !== -1 ? this.name(hole) + ' 구멍에 추락'
        : lost ? this.name(from) + ' 결투 패배' : hitBoss ? this.name(from) + ' → ' + bossRules.bossLabel(victim) + ' · 피해 ' + hit.inflicted + (hit.shield ? ' · 방어 ' + hit.shield : '')
        : this.name(from) + (captured ? '×' : '–') + this.name(to) + (promotion ? '=' + promotion.toUpperCase() : '');
      const record = { from, to, before, san, captured, eliminated };
      if (capture) {
        this.position.capture = capture;
        const result = captureRules.follow(this.position, record, before.turn, () => this.moves(), this.size, this.random);
        this.position.capture = result.state;
        if (result.animal) record.animal = result.animal;
        if (companion) record.companion = companion;
      }
      if (power) record.power = power;
      if (realmMove && Object.keys(realmMove).length) record.realmMove = realmMove;
      if (hole !== -1) record.realmFall = hole;
      if (needsDuel) record.realmDuel = duelWinner;
      if (gearWarp) record.gearWarp = gearWarp;
      if (hitBoss) record.bossDamage = hit.inflicted;
      if (hit?.defeated) record.bossDefeated = hit.defeated;
      if (bossAction) record.bossAction = bossAction;
      if (bossAction?.strike) record.bossStrike = bossAction.strike;
      this.history.push(record);
      return record;
    }

    resolveCapture(outcome) {
      const state = captureRules.settle(this.position.capture, outcome);
      if (!state) return false;
      this.position = { ...this.position, capture: state };
      return true;
    }

    choose() {
      if (this.position.boss) return this.chooseAgainstBoss();
      const { board, turn, alive, arena } = this.position;
      let best;
      let bestScore = -Infinity;
      const moves = this.moves();
      for (const move of moves) {
        if (move.promotion && move.promotion !== 'q' || dimensions.hole(this, arena, move.from, move.to) !== -1) continue;
        const captured = board[move.to];
        const piece = board[move.from];
        const after = board.slice();
        after[move.from] = null;
        after[move.to] = { ...piece, kind: move.promotion ?? piece.kind };
        const king = after.findIndex(unit => unit?.side === turn && unit.kind === 'k');
        let risk = 0;
        for (const side of alive) {
          if (side === turn || (captured?.kind === 'k' && captured.side === side)) continue;
          const attacks = this.moves(undefined, { board: after, turn: side, arena });
          if (attacks.some(option => option.to === king)) risk = Math.max(risk, 30);
          else if (attacks.some(option => option.to === move.to)) risk = Math.max(risk, value[piece.kind] * .65);
        }
        const center = (this.size - 1) / 2;
        const distance = Math.abs(Math.floor(move.to / this.size) - center) + Math.abs(move.to % this.size - center);
        const score = (captured ? value[captured.kind] ?? 4 : 0) + (move.promotion ? 7 : 0) - risk - distance * .04 + Math.random() * .08;
        if (score > bestScore) {
          best = move;
          bestScore = score;
        }
      }
      if (arena && (!best || (bestScore < 1 && arena.ply % 13 === 0))) {
        return this.craftAction() ?? best ?? moves[0];
      }
      return best ?? moves[0];
    }

    chooseAgainstBoss() {
      const { board, turn, boss } = this.position;
      const targets = bossRules.unitsOnBoard(boss).filter(unit => unit.hp > 0);
      const targetSquares = new Map(targets.flatMap(unit => unit.cells.map(index => [index, unit])));
      const distance = index => Math.min(...targets.map(unit => Math.max(0, Math.max(
        Math.abs(Math.floor(index / this.size) - Math.floor(unit.index / this.size)),
        Math.abs(index % this.size - unit.index % this.size),
      ) - (unit.cells.length > 1 ? 2 : 0))));
      const king = board.findIndex(unit => unit?.side === turn && unit.kind === 'k');
      const royalDanger = new Set(boss.danger);
      const beat = bossRules.interval(this, boss);
      if ((boss.ply + 1) % beat === 0) {
        for (const [index, unit] of board.entries()) {
          if (unit?.kind !== 'soldier') continue;
          for (const [dy, dx] of straight) royalDanger.add(this.offset(index, dy, dx));
        }
      }
      const strikingNext = (boss.ply + 1) % (beat * 2) === 0;
      let best;
      let forcedFall;
      let bestScore = -Infinity;
      for (const move of this.moves()) {
        if (move.promotion && move.promotion !== 'q') continue;
        const { from, to } = move;
        const unit = board[from];
        if (dimensions.hole(this, boss, from, to) !== -1) {
          if (!forcedFall || unit.kind !== 'k') forcedFall = move;
          continue;
        }
        const target = targetSquares.get(to);
        const damage = target ? bossDamage[unit.kind] + (unit.recipe?.damage ?? 0) : 0;
        if (target && damage >= target.hp + target.shield) return move;
        const exit = target ? -1 : bossRules.gearExit(boss, board, to, from);
        const destination = damage ? from : exit === -1 ? to : exit;
        const kingAfter = from === king ? destination : king;
        const soldier = board[to]?.side === 'boss' && !target;
        const threatenedBySoldier = kingAfter >= 0 && !soldier && royalDanger.has(kingAfter);
        const risk = (boss.danger.has(kingAfter) || threatenedBySoldier ? 90 : 0)
          + (boss.danger.has(destination) ? value[unit.kind] * (strikingNext ? 2.5 : .9) : 0);
        let score = damage * 5 + Number(soldier) * 23 + (distance(from) - distance(destination)) * 1.6 - risk;
        if (!damage && unit.kind !== 'k') {
          const after = board.slice();
          after[from] = null;
          after[to] = null;
          after[destination] = { side: turn, kind: move.promotion ?? unit.kind };
          if (this.moves(destination, { ...this.position, board: after }).some(option => targetSquares.has(option.to))) score += 12;
          if (move.promotion) score += 4;
        }
        score += Math.random() * .65;
        if (score > bestScore) {
          best = move;
          bestScore = score;
        }
      }
      return best ?? this.craftAction() ?? forcedFall;
    }

    undo() {
      const move = this.history.pop();
      if (!move) return false;
      this.position = move.before;
      return true;
    }
  }

  return { MultiChess, bosses, bossDamage };
})(
  typeof module === 'undefined' ? ChessBosses : require('./bosses.js'),
  typeof module === 'undefined' ? ChessDimensions : require('./dimensions.js'),
  typeof module === 'undefined' ? ChessCapture : require('./capture.js'),
);

if (typeof module !== 'undefined') module.exports = ChessMultiplayer;
