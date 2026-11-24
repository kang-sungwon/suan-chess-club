const test = require('node:test');
const assert = require('node:assert/strict');
const { Chess, fromFen, legalMoves, advance, square } = require('../dist/rules.js');

function play(game, ...moves) {
  return moves.map(([from, to, promotion]) => {
    const result = game.play(square(from), square(to), promotion);
    assert.ok(result, from + to);
    return result;
  });
}

function perft(position, depth) {
  if (depth === 0) return 1;
  return legalMoves(position).reduce((count, move) => count + perft(advance(position, move), depth - 1), 0);
}

test('initial position and a castling position match reference move counts', () => {
  assert.equal(perft(fromFen(), 3), 8902);
  const kiwipete = fromFen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
  assert.equal(perft(kiwipete, 2), 2039);
});

test('en passant captures and undo restores the exact position', () => {
  const game = new Chess();
  play(game, ['e2', 'e4'], ['a7', 'a6'], ['e4', 'e5'], ['d7', 'd5']);
  const before = game.position;
  const [capture] = play(game, ['e5', 'd6']);
  assert.equal(capture.san, 'exd6');
  assert.equal(capture.captured, 'p');
  assert.equal(game.position.board[square('d5')], null);
  game.undo();
  assert.equal(game.position, before);
});

test('castling moves the rook and is forbidden through check', () => {
  const game = new Chess('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  assert.equal(play(game, ['e1', 'g1'])[0].san, 'O-O');
  assert.equal(game.position.board[square('f1')], 'R');
  const attacked = new Chess('r3kr1r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  assert.equal(attacked.play(square('e1'), square('g1')), null);
});

test('promotion requires a choice and permits underpromotion', () => {
  const game = new Chess('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
  assert.equal(game.play(square('a7'), square('a8')), null);
  assert.equal(play(game, ['a7', 'a8', 'n'])[0].san, 'a8=N');
  assert.equal(game.position.board[square('a8')], 'N');
});

test('checkmate, stalemate, and common draw conditions end the game', () => {
  const mate = new Chess();
  play(mate, ['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4']);
  assert.equal(mate.history.at(-1).san, 'Qh4#');
  assert.equal(mate.status().type, 'checkmate');
  assert.equal(mate.play(square('a2'), square('a3')), null);
  assert.equal(new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1').status().type, 'stalemate');
  assert.equal(new Chess('7k/8/8/8/8/8/8/KN6 w - - 0 1').status().type, 'material');
  assert.equal(new Chess('7k/8/8/8/8/8/8/KR6 w - - 100 51').status().type, 'fifty');
  const repetition = new Chess();
  for (let i = 0; i < 2; i++) play(repetition, ['g1', 'f3'], ['g8', 'f6'], ['f3', 'g1'], ['f6', 'g8']);
  assert.equal(repetition.status().type, 'repetition');
  repetition.undo();
  assert.equal(repetition.status().type, 'active');
});

test('en passant cannot expose the capturing side’s king', () => {
  const game = new Chess('8/8/8/4KPpr/8/8/8/7k w - g6 0 1');
  assert.equal(game.play(square('f5'), square('g6')), null);
});

test('wall mode warns about five to ten empty squares each turn, then lands rocks on those squares', () => {
  for (const [random, count] of [[() => 0, 5], [() => 0.99, 10]]) {
    const game = new Chess(undefined, { walls: true, random });
    const before = game.position;
    assert.equal(before.walls.size, 0);
    assert.equal(before.falling.size, count);
    assert.ok([...before.falling].every(index => before.board[index] === null));
    const move = legalMoves(before).find(move => !before.falling.has(move.to));
    assert.ok(game.play(move.from, move.to));
    assert.deepEqual(game.position.walls, before.falling);
    assert.equal(game.position.falling.size, count);
    assert.ok([...game.position.falling].every(index => !game.position.walls.has(index)));

    const next = legalMoves(game.position)[0];
    assert.ok(game.play(next.from, next.to));
    assert.ok([...game.position.walls].every(index => !before.falling.has(index)));
    game.undo();
    game.undo();
    assert.equal(game.position, before);
  }
});

test('pieces can enter warned squares and rocks become walls only on squares still empty', () => {
  const game = new Chess(undefined, { walls: true, random: () => 0.99 });
  const before = game.position;
  const target = square('e3');
  assert.ok(before.falling.has(target));
  play(game, ['e2', 'e3']);
  assert.equal(game.position.board[target], 'P');
  assert.deepEqual(game.position.walls, new Set([...before.falling].filter(index => index !== target)));
  game.undo();
  assert.equal(game.position, before);
});

test('castling into warnings keeps both the king and the rook on the board', () => {
  const king = square('g1');
  const rook = square('f1');
  const position = {
    ...fromFen('4k3/8/8/8/8/8/8/4K2R w K - 0 1'),
    walls: new Set(),
    falling: new Set([king, rook, square('a3')]),
  };
  const castle = legalMoves(position).find(move => move.to === king);
  assert.ok(castle);
  const next = advance(position, castle);
  assert.equal(next.board[king], 'K');
  assert.equal(next.board[rook], 'R');
  assert.deepEqual(next.walls, new Set([square('a3')]));
});

test('rocks stop sliding pieces, pawn pushes, castling and checks through the occupied squares', () => {
  const position = {
    ...fromFen('k3r3/8/8/8/8/8/3P4/R3K2R w KQ - 0 1'),
    walls: new Set(['a3', 'd3', 'e4', 'f1'].map(square)),
  };
  const moves = legalMoves(position);
  const destinations = from => moves.filter(move => move.from === square(from)).map(move => move.to);
  assert.deepEqual(destinations('d2'), []);
  assert.ok(destinations('a1').includes(square('a2')));
  assert.ok(!destinations('a1').includes(square('a3')));
  assert.ok(!destinations('a1').includes(square('a4')));
  assert.ok(destinations('e1').includes(square('c1')));
  assert.ok(!destinations('e1').includes(square('g1')));
});

test('the move cannot leave its own king in check after rocks shift', () => {
  const position = {
    ...fromFen('k3r3/8/8/8/8/8/8/R3K3 w - - 0 1'),
    walls: new Set([square('e4')]),
    falling: new Set([square('d4')]),
  };
  assert.ok(legalMoves(position).length > 0);
  assert.ok(legalMoves(position).every(move => move.from === square('e1')));
});
