'use strict';

const ChessComputer = (({ colorOf, inCheck, legalMoves, previewMove }) => {
  const material = { p: 100, n: 320, b: 335, r: 510, q: 940, k: 0 };

  function evaluate(position, side) {
    return position.board.reduce((score, piece, index) => {
      if (!piece) return score;
      const type = piece.toLowerCase();
      const color = colorOf(piece);
      const row = Math.floor(index / 8);
      const file = index % 8;
      const center = 7 - Math.abs(row - 3.5) - Math.abs(file - 3.5);
      const activity = type === 'p' ? (color === 'w' ? 6 - row : row - 1) * 4 + center * 2
        : type === 'k' ? 0 : center * (type === 'n' || type === 'b' ? 5 : 2);
      const stunPenalty = position.stunned?.has(index) ? material[type] * .12 : 0;
      const value = material[type] + activity - stunPenalty;
      return score + (color === side ? value : -value);
    }, 0);
  }

  function chooseMove(position) {
    const side = position.turn;
    let best = null;
    let rating = -Infinity;
    for (const move of legalMoves(position)) {
      const next = previewMove(position, move);
      const replies = legalMoves(next);
      if (!replies.length && inCheck(next)) return move;
      const after = evaluate(next, side);
      const replyScore = replies.length
        ? replies.reduce((lowest, reply) => Math.min(lowest, evaluate(previewMove(next, reply), side)), Infinity)
        : 0;
      const score = replyScore + after * .12;
      if (score > rating) {
        best = move;
        rating = score;
      }
    }
    return best;
  }

  return { chooseMove };
})(typeof module === 'undefined' ? ChessRules : require('./rules.js'));

if (typeof module !== 'undefined') module.exports = ChessComputer;
