'use strict';

const ChessComputer = (({ colorOf, inCheck, legalMoves, legalFusions, legalPowers, previewMove, craftHp }) => {
  const material = { p: 100, n: 320, b: 335, r: 510, q: 940, k: 0 };
  const craftBase = { ...material, p: 145, l: 310, s: 315, m: 475, g: 485, c: 690 };

  function evaluate(position, side) {
    if (position.scpLoss) return position.scpLoss === 'draw' ? 0 : position.scpLoss === side ? -50000 : 50000;
    if (position.holeLoss) return position.holeLoss === side ? -50000 : 50000;
    return position.board.reduce((score, piece, index) => {
      if (!piece) return score;
      const type = piece.toLowerCase();
      const color = colorOf(piece);
      const recipe = position.crafted?.get(index);
      const base = recipe ? craftBase[recipe.first] + 115 + craftHp(position, index) * 18 : material[type];
      const row = Math.floor(index / 8);
      const file = index % 8;
      const center = 7 - Math.abs(row - 3.5) - Math.abs(file - 3.5);
      const activity = type === 'p' ? (color === 'w' ? 6 - row : row - 1) * 4 + center * 2
        : type === 'k' ? 0 : center * (type === 'n' || type === 'b' ? 5 : 2);
      const stunPenalty = position.stunned?.has(index) ? base * .12 : 0;
      const value = base + activity - stunPenalty;
      return score + (color === side ? value : -value);
    }, 0);
  }

  function chooseMove(position) {
    const side = position.turn;
    let best = null;
    let rating = -Infinity;
    const candidates = legalMoves(position).map(move => ({ move, next: previewMove(position, move) }));
    if (position.crafted) {
      const fusions = legalFusions(position).map(({ from, to, position: next }) => ({
        move: { from, to, fuse: true }, next, score: evaluate(next, side),
      }));
      fusions.sort((a, b) => b.score - a.score);
      candidates.push(...fusions.slice(0, 4));
      const powers = legalPowers(position).map(({ from, to, position: next }) => ({
        move: { from, to, power: true }, next, score: evaluate(next, side),
      }));
      powers.sort((a, b) => b.score - a.score);
      candidates.push(...powers.slice(0, 4));
    }
    for (const { move, next } of candidates) {
      const replies = legalMoves(next);
      if (!next.holeLoss && !next.scpLoss && !replies.length && inCheck(next)
        && !legalFusions(next, undefined, 1).length && !legalPowers(next, undefined, 1).length) return move;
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

  function controlsSide(opponent, side) {
    return opponent === 'spectate' || (opponent === 'ai' && side !== 'w');
  }

  return { chooseMove, controlsSide };
})(typeof module === 'undefined' ? ChessRules : require('./rules.js'));

if (typeof module !== 'undefined') module.exports = ChessComputer;
