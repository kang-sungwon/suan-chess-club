'use strict';

const ChessMultiplayer = (() => {
  const sides = ['w', 'b', 'r', 'u'];
  const armies = 'rnbqkbnr';
  const straight = [[-1, 0], [0, 1], [1, 0], [0, -1]];
  const diagonal = [[-1, -1], [-1, 1], [1, 1], [1, -1]];
  const adjacent = [...straight, ...diagonal];
  const knight = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  const directions = { w: [-1, 0], b: [1, 0], r: [0, 1], u: [0, -1] };
  const steps = { r: straight, b: diagonal, q: adjacent, k: adjacent, n: knight };
  const sliding = new Set(['r', 'b', 'q']);
  const value = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
  const bossDamage = { p: 3, n: 5, b: 5, r: 6, q: 8, k: 4 };
  const bosses = {
    golem: { name: '바위 골렘', difficulty: '입문', hp: 9, range: 1, patterns: ['cross'] },
    scorpion: { name: '가시 전갈', difficulty: '쉬움', hp: 12, range: 2, patterns: ['diagonal', 'cross'] },
    dragon: { name: '흑요석 용', difficulty: '보통', hp: 15, range: 2, patterns: ['cross', 'diagonal'], rage: true },
    hydra: { name: '서리 히드라', difficulty: '어려움', hp: 18, range: 2, patterns: ['ring', 'diagonal'], rage: true },
    void: { name: '공허의 군주', difficulty: '극한', hp: 22, range: 3, patterns: ['all', 'ring'], rage: true },
  };
  const patternNames = { cross: '십자 공격', diagonal: '대각선 공격', ring: '고리 공격', all: '여덟 방향 공격' };

  class MultiChess {
    constructor(count, { boss = null } = {}) {
      this.size = count === 2 ? 8 : count === 3 ? 12 : 14;
      this.corner = (this.size - 8) / 2;
      this.sides = sides.slice(0, count);
      this.history = [];
      const edge = this.size - 1;
      const homes = {
        w: (at, depth) => [edge - depth, at],
        b: (at, depth) => [depth, count === 2 ? at : edge - at],
        r: (at, depth) => [at, depth],
        u: (at, depth) => [edge - at, edge - depth],
      };
      const board = Array(this.size ** 2).fill(null);
      for (const side of this.sides) {
        for (const [column, kind] of [...armies].entries()) {
          const [backRow, backFile] = homes[side](this.corner + column, 0);
          const [pawnRow, pawnFile] = homes[side](this.corner + column, 1);
          board[backRow * this.size + backFile] = { side, kind };
          board[pawnRow * this.size + pawnFile] = { side, kind: 'p', first: true };
        }
      }
      this.position = { board, turn: 'w', alive: this.sides };
      if (boss) {
        const index = this.cell(this.size / 2, this.size / 2 - 1);
        const maxHp = count * bosses[boss].hp;
        this.position.boss = { id: boss, index, maxHp, hp: maxHp, ply: 0, danger: new Set(), pattern: null };
        board[index] = { side: 'boss', kind: 'boss' };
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

    name(index) {
      return String.fromCharCode(97 + index % this.size) + (this.size - Math.floor(index / this.size));
    }

    moves(onlyFrom, position = this.position) {
      const { board, turn, boss } = position;
      const canAttack = occupant => occupant && (boss ? occupant.kind === 'boss' : occupant.side !== turn);
      const options = [];
      for (const from of onlyFrom === undefined ? board.keys() : [onlyFrom]) {
        const piece = board[from];
        if (piece?.side !== turn) continue;
        const { kind } = piece;
        if (kind === 'p') {
          const [dy, dx] = directions[turn];
          const add = to => {
            if (this.offset(to, dy, dx) === -1) {
              for (const promotion of 'qrbn') options.push({ from, to, promotion });
            } else {
              options.push({ from, to });
            }
          };
          const one = this.offset(from, dy, dx);
          if (one !== -1 && !board[one]) {
            add(one);
            const two = this.offset(one, dy, dx);
            if (piece.first && two !== -1 && !board[two]) add(two);
          }
          for (const side of [-1, 1]) {
            const to = this.offset(from, dy + dx * side, dx + dy * side);
            if (canAttack(board[to])) add(to);
          }
          continue;
        }
        for (const [dy, dx] of steps[kind]) {
          let to = this.offset(from, dy, dx);
          while (to !== -1) {
            const occupant = board[to];
            if (!occupant || canAttack(occupant)) options.push({ from, to });
            if (occupant || !sliding.has(kind)) break;
            to = this.offset(to, dy, dx);
          }
        }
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
      return alive.length === 1 ? { type: 'winner', winner: alive[0] } : { type: 'active' };
    }

    warnBoss(boss) {
      const profile = bosses[boss.id];
      const enraged = profile.rage && boss.hp * 2 <= boss.maxHp;
      const attacks = Math.floor(boss.ply / (this.sides.length * 2));
      const pattern = profile.patterns[attacks % profile.patterns.length];
      const range = profile.range + Number(Boolean(enraged));
      const danger = new Set();
      const add = (dy, dx) => {
        const index = this.offset(boss.index, dy, dx);
        if (index !== -1) danger.add(index);
      };
      if (pattern === 'ring') {
        for (let side = -range; side <= range; side++) {
          add(-range, side);
          add(range, side);
          add(side, -range);
          add(side, range);
        }
      } else {
        const rays = pattern === 'cross' ? straight : pattern === 'diagonal' ? diagonal : adjacent;
        for (const [dy, dx] of rays) {
          for (let distance = 1; distance <= range; distance++) add(dy * distance, dx * distance);
        }
      }
      if (enraged) for (const [dy, dx] of adjacent) add(dy, dx);
      boss.danger = danger;
      boss.pattern = (enraged ? '격노 · ' : '') + patternNames[pattern];
    }

    play(from, to, promotion) {
      if (this.status().type !== 'active' || !this.moves(from).some(move => move.to === to && move.promotion === promotion)) return null;
      const before = this.position;
      const board = before.board.slice();
      const moving = board[from];
      const target = board[to];
      const boss = before.boss && { ...before.boss, ply: before.boss.ply + 1 };
      const damage = target?.kind === 'boss' ? Math.min(boss.hp, bossDamage[moving.kind]) : 0;
      if (damage) boss.hp -= damage;
      const stayed = damage > 0 && boss.hp > 0;
      const captured = stayed ? null : target;
      const eliminated = [];
      let alive = [...before.alive];
      const remove = side => {
        eliminated.push(side);
        alive = alive.filter(player => player !== side);
        for (let i = 0; i < board.length; i++) {
          if (board[i]?.side === side) board[i] = null;
        }
      };

      if (!stayed) {
        board[from] = null;
        board[to] = { side: moving.side, kind: promotion ?? moving.kind };
      }
      if (captured?.kind === 'k') remove(captured.side);

      let bossStrike;
      if (boss?.hp) {
        const charge = boss.ply % (this.sides.length * 2);
        if (charge === 0) {
          bossStrike = boss.danger;
          const lostKings = new Set();
          for (const index of bossStrike) {
            if (board[index]?.kind === 'k') lostKings.add(board[index].side);
            board[index] = null;
          }
          for (const side of lostKings) remove(side);
          boss.danger = new Set();
          boss.pattern = null;
        } else if (charge === this.sides.length) this.warnBoss(boss);
      } else if (boss) {
        boss.danger = new Set();
        boss.pattern = null;
      }

      let turn = before.turn;
      if (!boss || boss.hp) {
        const minimum = boss ? 0 : 1;
        for (let i = 1; alive.length > minimum && i <= this.sides.length; i++) {
          turn = this.sides[(this.sides.indexOf(before.turn) + i) % this.sides.length];
          if (!alive.includes(turn)) continue;
          if (this.moves(undefined, { board, turn, boss }).length) break;
          remove(turn);
        }
      }
      this.position = { board, turn: alive.length === 1 ? alive[0] : turn, alive };
      if (boss) this.position.boss = boss;
      const san = damage ? this.name(from) + ' → 보스 · 피해 ' + damage
        : this.name(from) + (captured ? '×' : '–') + this.name(to) + (promotion ? '=' + promotion.toUpperCase() : '');
      const record = { from, to, before, san, captured, eliminated };
      if (damage) record.bossDamage = damage;
      if (bossStrike) record.bossStrike = bossStrike;
      this.history.push(record);
      return record;
    }

    choose() {
      if (this.position.boss) return this.chooseAgainstBoss();
      const { board, turn, alive } = this.position;
      let best;
      let bestScore = -Infinity;
      for (const move of this.moves()) {
        if (move.promotion && move.promotion !== 'q') continue;
        const captured = board[move.to];
        const piece = board[move.from];
        const after = board.slice();
        after[move.from] = null;
        after[move.to] = { side: turn, kind: move.promotion ?? piece.kind };
        const king = after.findIndex(unit => unit?.side === turn && unit.kind === 'k');
        let risk = 0;
        for (const side of alive) {
          if (side === turn || (captured?.kind === 'k' && captured.side === side)) continue;
          const attacks = this.moves(undefined, { board: after, turn: side });
          if (attacks.some(option => option.to === king)) risk = Math.max(risk, 30);
          else if (attacks.some(option => option.to === move.to)) risk = Math.max(risk, value[piece.kind] * .65);
        }
        const center = (this.size - 1) / 2;
        const distance = Math.abs(Math.floor(move.to / this.size) - center) + Math.abs(move.to % this.size - center);
        const score = (captured ? value[captured.kind] : 0) + (move.promotion ? 7 : 0) - risk - distance * .04 + Math.random() * .08;
        if (score > bestScore) {
          best = move;
          bestScore = score;
        }
      }
      return best;
    }

    chooseAgainstBoss() {
      const { board, turn, boss } = this.position;
      const distance = index => Math.max(
        Math.abs(Math.floor(index / this.size) - Math.floor(boss.index / this.size)),
        Math.abs(index % this.size - boss.index % this.size),
      );
      const king = board.findIndex(unit => unit?.side === turn && unit.kind === 'k');
      const strikingNext = (boss.ply + 1) % (this.sides.length * 2) === 0;
      let best;
      let bestScore = -Infinity;
      for (const move of this.moves()) {
        if (move.promotion && move.promotion !== 'q') continue;
        const { from, to } = move;
        const unit = board[from];
        const damage = to === boss.index ? bossDamage[unit.kind] : 0;
        if (damage >= boss.hp) return move;
        const destination = damage ? from : to;
        const kingAfter = from === king ? destination : king;
        const risk = Number(boss.danger.has(kingAfter)) * 90
          + (boss.danger.has(destination) ? value[unit.kind] * (strikingNext ? 2.5 : .9) : 0);
        let score = damage * 5 + (distance(from) - distance(destination)) * 1.6 - risk;
        if (!damage && unit.kind !== 'k') {
          const after = board.slice();
          after[from] = null;
          after[to] = { side: turn, kind: move.promotion ?? unit.kind };
          if (this.moves(to, { ...this.position, board: after }).some(option => option.to === boss.index)) score += 12;
          if (move.promotion) score += 4;
        }
        score += Math.random() * .65;
        if (score > bestScore) {
          best = move;
          bestScore = score;
        }
      }
      return best;
    }

    undo() {
      const move = this.history.pop();
      if (!move) return false;
      this.position = move.before;
      return true;
    }
  }

  return { MultiChess, bosses, bossDamage };
})();

if (typeof module !== 'undefined') module.exports = ChessMultiplayer;
