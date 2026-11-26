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

  class MultiChess {
    constructor(count) {
      this.size = count === 3 ? 12 : 14;
      this.corner = (this.size - 8) / 2;
      this.sides = sides.slice(0, count);
      this.history = [];
      const edge = this.size - 1;
      const homes = {
        w: (at, depth) => [edge - depth, at],
        b: (at, depth) => [depth, edge - at],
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
      const { board, turn } = position;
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
            if (board[to] && board[to].side !== turn) add(to);
          }
          continue;
        }
        for (const [dy, dx] of steps[kind]) {
          let to = this.offset(from, dy, dx);
          while (to !== -1) {
            const occupant = board[to];
            if (occupant?.side !== turn) options.push({ from, to });
            if (occupant || !sliding.has(kind)) break;
            to = this.offset(to, dy, dx);
          }
        }
      }
      return options;
    }

    status() {
      return this.position.alive.length === 1 ? { type: 'winner', winner: this.position.alive[0] } : { type: 'active' };
    }

    play(from, to, promotion) {
      if (this.status().type !== 'active' || !this.moves(from).some(move => move.to === to && move.promotion === promotion)) return null;
      const before = this.position;
      const board = before.board.slice();
      const moving = board[from];
      const captured = board[to];
      const eliminated = [];
      let alive = [...before.alive];
      const remove = side => {
        eliminated.push(side);
        alive = alive.filter(player => player !== side);
        for (let i = 0; i < board.length; i++) {
          if (board[i]?.side === side) board[i] = null;
        }
      };

      board[from] = null;
      board[to] = { side: moving.side, kind: promotion ?? moving.kind };
      if (captured?.kind === 'k') remove(captured.side);

      let turn = before.turn;
      for (let i = 1; alive.length > 1 && i <= this.sides.length; i++) {
        turn = this.sides[(this.sides.indexOf(before.turn) + i) % this.sides.length];
        if (!alive.includes(turn)) continue;
        if (this.moves(undefined, { board, turn }).length) break;
        remove(turn);
      }
      this.position = { board, turn: alive.length === 1 ? alive[0] : turn, alive };
      const san = this.name(from) + (captured ? '×' : '–') + this.name(to) + (promotion ? '=' + promotion.toUpperCase() : '');
      const record = { from, to, before, san, captured, eliminated };
      this.history.push(record);
      return record;
    }

    choose() {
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

    undo() {
      const move = this.history.pop();
      if (!move) return false;
      this.position = move.before;
      return true;
    }
  }

  return { MultiChess };
})();

if (typeof module !== 'undefined') module.exports = ChessMultiplayer;
