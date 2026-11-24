'use strict';

const ChessRules = (() => {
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

  function attacked(board, index, by) {
    const matches = (target, piece) => board[target] === colored(piece, by);
    const pawnRow = by === 'w' ? 1 : -1;
    if (matches(offset(index, pawnRow, -1), 'p') || matches(offset(index, pawnRow, 1), 'p')) return true;
    if (knightSteps.some(([dy, dx]) => matches(offset(index, dy, dx), 'n'))) return true;

    for (const [dy, dx] of kingSteps) {
      let target = offset(index, dy, dx);
      if (matches(target, 'k')) return true;
      const slider = dy && dx ? 'b' : 'r';
      while (target !== -1) {
        if (board[target]) {
          if (matches(target, slider) || matches(target, 'q')) return true;
          break;
        }
        target = offset(target, dy, dx);
      }
    }
    return false;
  }

  function inCheck(position, color = position.turn) {
    return attacked(position.board, position.board.indexOf(colored('k', color)), opposite(color));
  }

  function pawnMoves(position, from, push) {
    const { board, turn, ep } = position;
    const direction = turn === 'w' ? -1 : 1;
    const firstRow = turn === 'w' ? 6 : 1;
    const lastRow = turn === 'w' ? 0 : 7;
    function add(to, extra = {}) {
      if (row(to) === lastRow) {
        for (const promotion of 'qrbn') push(to, { promotion });
      } else {
        push(to, extra);
      }
    }
    const one = offset(from, direction, 0);
    if (one !== -1 && !board[one]) {
      add(one);
      const two = offset(from, direction * 2, 0);
      if (row(from) === firstRow && !board[two]) add(two, { ep: one });
    }
    for (const dx of [-1, 1]) {
      const to = offset(from, direction, dx);
      if (to === -1) continue;
      if (board[to] && colorOf(board[to]) !== turn) add(to);
      if (to === ep) add(to, { capturedAt: offset(to, -direction, 0) });
    }
  }

  function castleMoves(position, from, push) {
    const { board, turn, rights } = position;
    const home = turn === 'w' ? 60 : 4;
    const enemy = opposite(turn);
    if (from !== home || attacked(board, home, enemy)) return;

    for (const side of [1, -1]) {
      const right = colored(side === 1 ? 'k' : 'q', turn);
      const rookFrom = home + (side === 1 ? 3 : -4);
      const middle = home + side;
      const to = home + side * 2;
      if (!rights.includes(right) || board[rookFrom] !== colored('r', turn)) continue;
      if (board[middle] || board[to] || (side === -1 && board[home - 3])) continue;
      const transit = board.slice();
      transit[middle] = transit[home];
      transit[home] = null;
      if (!attacked(transit, middle, enemy)) push(to, { rookFrom, rookTo: middle });
    }
  }

  function pseudoMoves(position, onlyFrom) {
    const { board, turn } = position;
    const moves = [];
    const pieces = onlyFrom === undefined ? board.keys() : [onlyFrom];
    for (const from of pieces) {
      const piece = board[from];
      if (!piece || colorOf(piece) !== turn) continue;
      const type = piece.toLowerCase();
      const push = (to, extra) => {
        if (board[to]?.toLowerCase() !== 'k') moves.push({ from, to, ...extra });
      };
      if (type === 'p') {
        pawnMoves(position, from, push);
        continue;
      }
      const steps = { n: knightSteps, k: kingSteps, b: diagonals, r: straights, q: kingSteps }[type];
      const slider = type === 'b' || type === 'r' || type === 'q';
      for (const [dy, dx] of steps) {
        let to = offset(from, dy, dx);
        while (to !== -1) {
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
  function advance(position, move) {
    const { from, to, promotion, rookFrom, rookTo, capturedAt = to, ep = -1 } = move;
    const { turn } = position;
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

    let rights = position.rights;
    if (piece === 'K') rights = rights.replace(/[KQ]/g, '');
    if (piece === 'k') rights = rights.replace(/[kq]/g, '');
    if (cornerRights[from]) rights = rights.replace(cornerRights[from], '');
    if (cornerRights[to]) rights = rights.replace(cornerRights[to], '');
    const halfmove = captured || piece.toLowerCase() === 'p' ? 0 : position.halfmove + 1;
    return { board, turn: opposite(turn), rights, ep, halfmove };
  }

  function legalMoves(position, from) {
    return pseudoMoves(position, from).filter(move => !inCheck(advance(position, move), position.turn));
  }

  function positionKey(position) {
    const hasEnPassant = position.ep !== -1 && legalMoves(position).some(move => move.capturedAt !== undefined);
    return position.board.map(piece => piece ?? '.').join('') + position.turn + position.rights + (hasEnPassant ? position.ep : '-');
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

  class Chess {
    constructor(fen) {
      this.position = fromFen(fen);
      this.history = [];
      this.keys = [positionKey(this.position)];
    }

    status(moves = legalMoves(this.position)) {
      const check = inCheck(this.position);
      if (!moves.length) return { type: check ? 'checkmate' : 'stalemate', check };
      if (insufficientMaterial(this.position.board)) return { type: 'material', check };
      if (this.position.halfmove >= 100) return { type: 'fifty', check };
      if (this.keys.filter(key => key === this.keys.at(-1)).length >= 3) return { type: 'repetition', check };
      return { type: 'active', check };
    }

    play(from, to, promotion) {
      const moves = legalMoves(this.position);
      if (this.status(moves).type !== 'active') return null;
      const move = moves.find(option => option.from === from && option.to === to && option.promotion === promotion);
      if (!move) return null;
      const before = this.position;
      const captured = before.board[move.capturedAt ?? to];
      const san = notation(before, move, moves, captured);
      this.position = advance(before, move);
      this.keys.push(positionKey(this.position));
      const status = this.status();
      const suffix = status.type === 'checkmate' ? '#' : status.check ? '+' : '';
      const record = { ...move, before, captured, san: san + suffix };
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

  return { Chess, fromFen, legalMoves, advance, name, square, colorOf, opposite };
})();

if (typeof module !== 'undefined') module.exports = ChessRules;
