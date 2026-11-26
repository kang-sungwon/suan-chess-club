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

test('wall mode drops one to five rocks, targets occupied squares, and restores warnings on undo', () => {
  for (const [random, count] of [[() => 0, 1], [() => 0.99, 5]]) {
    const game = new Chess(undefined, { walls: true, random });
    const before = game.position;
    assert.equal(before.walls.size, 0);
    assert.equal(before.falling.size, count);
    assert.ok([...before.falling].some(index => before.board[index]));
    const move = legalMoves(before).find(move => !before.falling.has(move.to));
    assert.ok(game.play(move.from, move.to));
    assert.deepEqual(game.position.walls, new Set([...before.falling].filter(index => !game.position.board[index])));
    assert.deepEqual([...game.position.stunned.keys()], [...before.falling].filter(index => game.position.board[index]));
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

test('a piece that enters a warned square is stunned instead of becoming a wall', () => {
  const game = new Chess(undefined, { walls: true, random: () => 0.69 });
  const before = game.position;
  const target = square('e3');
  assert.ok(before.falling.has(target));
  play(game, ['e2', 'e3']);
  assert.equal(game.position.board[target], 'P');
  assert.equal(game.position.stunned.get(target), 2);
  assert.deepEqual(game.position.walls, new Set([...before.falling].filter(index => !game.position.board[index])));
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
  assert.deepEqual(next.stunned, new Map([[king, 2], [rook, 2]]));
  const rookStunned = { ...position, stunned: new Map([[square('h1'), 1]]) };
  assert.ok(!legalMoves(rookStunned).some(move => move.to === king));
});

test('a rock hit prevents movement for two turns of the affected side', () => {
  const target = square('e2');
  let position = {
    ...fromFen('r3k3/8/8/8/8/8/4P3/R3K3 w - - 0 1'),
    walls: new Set(),
    falling: new Set([target]),
  };
  function step(from, to) {
    const move = legalMoves(position, square(from)).find(option => option.to === square(to));
    assert.ok(move, from + to);
    position = advance(position, move);
  }

  step('a1', 'a2');
  assert.equal(position.stunned.get(target), 2);
  step('a8', 'a7');
  assert.equal(position.stunned.get(target), 2);
  assert.deepEqual(legalMoves(position, target), []);
  step('a2', 'a3');
  assert.equal(position.stunned.get(target), 1);
  step('a7', 'a8');
  assert.deepEqual(legalMoves(position, target), []);
  step('a3', 'a4');
  assert.equal(position.stunned.has(target), false);
  step('a8', 'a7');
  assert.ok(legalMoves(position, target).some(move => move.to === square('e3')));
});

test('a second hit refreshes a stun, and a capture does not transfer it', () => {
  const target = square('d5');
  const position = {
    ...fromFen('k7/8/8/3p4/4P3/8/8/7K w - - 0 1'),
    walls: new Set(),
    stunned: new Map([[target, 1]]),
  };
  const capture = legalMoves(position, square('e4')).find(move => move.to === target);
  assert.equal(advance(position, capture).stunned.has(target), false);
  const kingMove = legalMoves(position, square('h1'))[0];
  const hitAgain = advance({ ...position, falling: new Set([target]) }, kingMove);
  assert.equal(hitAgain.stunned.get(target), 2);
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

test('mine mode places six mines on empty squares and a landing piece clears its mine', () => {
  const game = new Chess(undefined, { mines: true, random: () => 0.99 });
  const before = game.position;
  const target = square('h3');
  assert.equal(before.mines.size, 6);
  assert.ok([...before.mines].every(index => before.board[index] === null));
  assert.ok(before.mines.has(target));
  const [move] = play(game, ['h2', 'h3']);
  assert.deepEqual(move.blasts, [target]);
  assert.equal(game.position.board[target], null);
  assert.equal(game.position.mines.size, 5);
  assert.equal(game.position.mines.has(target), false);
  game.undo();
  assert.equal(game.position, before);
});

test('a mine destroys a king and awards the game to the opposing side', () => {
  const game = new Chess('k7/8/8/8/8/8/8/4K3 w - - 0 1', { mines: true, random: () => 0.99 });
  const target = square('f1');
  assert.ok(game.position.mines.has(target));
  assert.equal(game.status().type, 'active');
  play(game, ['e1', 'f1']);
  assert.deepEqual(game.status(), { type: 'mine', check: false, winner: 'b' });
  assert.equal(game.play(square('a8'), square('b8')), null);
});

test('a mined double-step leaves no en passant target', () => {
  const game = new Chess(undefined, { mines: true, random: () => 0.73 });
  const target = square('h4');
  assert.ok(game.position.mines.has(target));
  play(game, ['h2', 'h4']);
  assert.equal(game.position.ep, -1);
});

test('a mine that removes a shield and exposes its own king loses the game', () => {
  const game = new Chess('k3r3/8/8/8/8/8/4P3/4K3 w - - 0 1', { mines: true, random: () => 0.71 });
  const target = square('e3');
  assert.ok(game.position.mines.has(target));
  play(game, ['e2', 'e3']);
  assert.deepEqual(game.status(), { type: 'mine', check: false, winner: 'b' });
});

test('two billiard balls take two steps each and can push the same piece twice', () => {
  const game = new Chess(undefined, { billiards: true });
  const before = game.position;
  assert.deepEqual(before.balls.map(ball => ball.index), ['d3', 'e6'].map(square));
  const [move] = play(game, ['e2', 'e4']);
  assert.deepEqual(move.rolls.map(step => [step.ball, step.to]), [
    [0, square('e4')], [1, square('d5')], [0, square('f5')], [1, square('c4')],
  ]);
  assert.deepEqual(move.rolls.filter(step => step.pushed).map(step => step.pushed.to), ['f5', 'g6'].map(square));
  assert.equal(game.position.board[square('e4')], null);
  assert.equal(game.position.board[square('f5')], null);
  assert.equal(game.position.board[square('g6')], 'P');
  assert.equal(game.position.ep, -1);
  game.undo();
  assert.equal(game.position, before);
});

test('the ball bounces from a blocked push or a push that exposes the moving side’s king', () => {
  for (const fen of [
    'k7/8/8/5p2/4P3/8/8/R6K w - - 0 1',
    '7k/8/8/8/r3P2K/8/8/R7 w - - 0 1',
  ]) {
    const game = new Chess(fen, { billiards: true });
    const [move] = play(game, ['a1', 'a2']);
    assert.equal(move.rolls[0].pushed, null);
    assert.equal(move.rolls[0].to, square('d3'));
    assert.deepEqual(game.position.balls[0], { index: square('c2'), dy: 1, dx: -1 });
    assert.equal(game.position.board[square('e4')], 'P');
  }
});

test('the ball changes direction at the edge of the board', () => {
  const game = new Chess('k7/8/8/8/8/8/8/1R5K w - - 0 1', { billiards: true });
  const moves = play(game, ['b1', 'b2'], ['a8', 'a7'], ['b2', 'b1']);
  const firstBall = moves.flatMap(move => move.rolls.filter(step => step.ball === 0));
  assert.deepEqual(firstBall.map(step => step.to), ['e4', 'f5', 'g6', 'h7', 'g8', 'f7'].map(square));
  assert.deepEqual(game.position.balls[0], { index: square('f7'), dy: 1, dx: -1 });
});

test('billiard balls bounce rather than sharing a square', () => {
  const game = new Chess(undefined, { billiards: true });
  game.position.balls = [
    { index: square('d3'), dy: -1, dx: 1 },
    { index: square('e4'), dy: 1, dx: -1 },
  ];
  const [move] = play(game, ['a2', 'a3']);
  assert.deepEqual(move.rolls.slice(0, 2).map(step => step.to), ['d3', 'e4'].map(square));
  assert.notEqual(game.position.balls[0].index, game.position.balls[1].index);
});

test('the secret killer automatically removes the highest-value legal target and itself', () => {
  const game = new Chess('7k/8/8/8/1p1R1q2/8/8/K7 w - - 0 1', { killer: true, random: () => 0.5 });
  const before = game.position;
  assert.equal(before.killer, square('d4'));
  const [move] = play(game, ['a1', 'a2']);
  assert.deepEqual(move.strike, { killer: square('d4'), target: square('f4') });
  assert.equal(game.position.board[square('d4')], null);
  assert.equal(game.position.board[square('f4')], null);
  assert.equal(game.position.board[square('b4')], 'p');
  assert.equal(game.position.killer, null);
  game.undo();
  assert.equal(game.position, before);
});

test('the killer follows its piece and does not activate on the opponent’s move', () => {
  const game = new Chess('7k/3p4/8/8/3R4/8/8/K7 w - - 0 1', { killer: true, random: () => 0.9 });
  const [white, black, strike] = play(game, ['d4', 'e4'], ['d7', 'd5'], ['e4', 'e5']);
  assert.equal(white.strike, undefined);
  assert.equal(black.strike, undefined);
  assert.deepEqual(strike.strike, { killer: square('e5'), target: square('d5') });
});

test('the killer cannot sacrifice itself when the resulting position exposes its own king', () => {
  const game = new Chess('7k/8/8/8/r1p1R2K/8/8/R7 w - - 0 1', { killer: true, random: () => 0.55 });
  const [move] = play(game, ['a1', 'a2']);
  assert.equal(move.strike, undefined);
  assert.equal(game.position.killer, square('e4'));
  assert.equal(game.position.board[square('c4')], 'p');
});

test('a killer captured by a player is removed without activating', () => {
  const game = new Chess('7k/8/8/8/3rP3/8/8/K7 b - - 0 1', { killer: true, random: () => 0.99 });
  assert.equal(game.position.killer, square('e4'));
  const [move] = play(game, ['d4', 'e4']);
  assert.equal(move.strike, undefined);
  assert.equal(game.position.killer, null);
  assert.equal(game.position.board[square('e4')], 'r');
});

test('spiders move to neighboring cells and a bitten pawn becomes a new spider', () => {
  const game = new Chess(undefined, { spiders: true, random: () => 0 });
  const before = game.position;
  assert.deepEqual(before.spiders, ['d4', 'e5'].map(square));
  const [move] = play(game, ['e2', 'e4']);
  assert.deepEqual(move.spiderTurns, [
    { from: square('d4'), to: square('d4'), bitten: square('e4') },
    { from: square('e5'), to: square('d6'), bitten: null },
  ]);
  assert.equal(game.position.board[square('e4')], null);
  assert.equal(game.position.ep, -1);
  assert.deepEqual(new Set(game.position.spiders), new Set(['d4', 'd6', 'e4'].map(square)));
  const [next] = play(game, ['a7', 'a6']);
  assert.equal(next.spiderTurns.length, 3);
  game.undo();
  game.undo();
  assert.equal(game.position, before);
});

test('spiders convert bishops and knights but leave kings, queens and rooks alone', () => {
  const game = new Chess('7k/8/8/5b2/2n5/8/8/R6K w - - 0 1', { spiders: true, random: () => 0 });
  const [move] = play(game, ['a1', 'a2']);
  assert.deepEqual(move.spiderTurns.map(step => step.bitten), ['c4', 'f5'].map(square));
  assert.equal(game.position.spiders.length, 4);

  const protectedGame = new Chess('8/8/8/2k2q2/2r5/8/8/R6K w - - 0 1', { spiders: true, random: () => 0 });
  const [protectedMove] = play(protectedGame, ['a1', 'a2']);
  assert.ok(protectedMove.spiderTurns.every(step => step.bitten === null));
  assert.equal(protectedGame.position.board[square('c5')], 'k');
  assert.equal(protectedGame.position.board[square('f5')], 'q');
  assert.equal(protectedGame.position.board[square('c4')], 'r');
});

test('spiders do not remove a piece shielding the moving side’s king', () => {
  const game = new Chess('7k/8/8/8/r3P2K/8/8/R7 w - - 0 1', { spiders: true, random: () => 0 });
  const [move] = play(game, ['a1', 'a2']);
  assert.ok(move.spiderTurns.every(step => step.bitten === null));
  assert.equal(game.position.board[square('e4')], 'P');
});

test('landing on a spider captures it before it can roam and undo restores it', () => {
  const game = new Chess('7k/8/8/8/8/8/8/K2R4 w - - 10 1', { spiders: true, random: () => 0 });
  const before = game.position;
  const [move] = play(game, ['d1', 'd4']);
  assert.deepEqual(move.caughtSpiders, [square('d4')]);
  assert.equal(move.san, 'Rxd4');
  assert.equal(move.spiderTurns.length, 1);
  assert.equal(game.position.spiders.length, 1);
  assert.equal(game.position.board[square('d4')], 'R');
  assert.equal(game.position.halfmove, 0);
  game.undo();
  assert.equal(game.position, before);
});

test('pawns can capture a spider diagonally and capturing the last spider ends their activity', () => {
  const game = new Chess('7k/8/8/8/8/4P3/8/KR6 w - - 0 1', { spiders: true });
  game.position.spiders = [square('d4')];
  const [move] = play(game, ['e3', 'd4']);
  assert.deepEqual(move.caughtSpiders, [square('d4')]);
  assert.equal(move.san, 'exd4');
  assert.equal(game.position.board[square('d4')], 'P');
  assert.deepEqual(game.position.spiders, []);
  play(game, ['h8', 'g8']);
  assert.deepEqual(game.position.spiders, []);
});

test('a piece landing on a portal emerges at the other end and undo restores it', () => {
  const game = new Chess(undefined, { portals: true });
  const before = game.position;
  const [move] = play(game, ['d2', 'd4']);
  assert.deepEqual(move.portal, { from: square('d4'), to: square('e5') });
  assert.equal(game.position.board[square('d4')], null);
  assert.equal(game.position.board[square('e5')], 'P');
  assert.equal(game.position.ep, -1);
  game.undo();
  assert.equal(game.position, before);
});

test('a portal stays inactive if the exit is occupied or teleporting would expose the king', () => {
  const occupied = new Chess('7k/8/8/4p3/8/8/3P4/K7 w - - 0 1', { portals: true });
  assert.equal(play(occupied, ['d2', 'd4'])[0].portal, undefined);
  assert.equal(occupied.position.board[square('d4')], 'P');
  assert.equal(occupied.position.board[square('e5')], 'p');

  const shield = new Chess('7k/8/8/8/K6r/8/3R4/8 w - - 0 1', { portals: true });
  assert.equal(play(shield, ['d2', 'd4'])[0].portal, undefined);
  assert.equal(shield.position.board[square('d4')], 'R');
});

test('capturing an enemy piece deploys a reserve pawn and undo removes it', () => {
  const game = new Chess(undefined, { reinforcements: true });
  play(game, ['e2', 'e4'], ['d7', 'd5']);
  const before = game.position;
  const [move] = play(game, ['e4', 'd5']);
  assert.deepEqual(move.reinforcement, { to: square('e2'), side: 'w' });
  assert.equal(game.position.board[square('e2')], 'P');
  assert.equal(game.position.board[square('d5')], 'P');
  assert.deepEqual(game.position.reserves, { w: 0, b: 0 });
  game.undo();
  assert.equal(game.position, before);
});

test('reinforcements wait until their own pawn starting rank has space', () => {
  const game = new Chess('7k/8/8/8/3p4/3R4/PPPPPPPP/K7 w - - 0 1', { reinforcements: true });
  assert.equal(play(game, ['d3', 'd4'])[0].reinforcement, undefined);
  assert.deepEqual(game.position.reserves, { w: 1, b: 0 });
  play(game, ['h8', 'h7']);
  assert.deepEqual(game.position.reserves, { w: 1, b: 0 });
  assert.deepEqual(play(game, ['b2', 'b3'])[0].reinforcement, { to: square('b2'), side: 'w' });
  assert.equal(game.position.board[square('b2')], 'P');
  assert.equal(game.position.reserves.w, 0);
});

test('PvP captures wait for the duel and the attacking winner takes the square', () => {
  const game = new Chess('7k/8/8/8/3pP3/3R4/8/K7 w - - 0 1', { pvp: true });
  const before = game.position;
  assert.equal(game.play(square('d3'), square('d4')), null);
  assert.equal(game.position, before);
  assert.equal(game.history.length, 0);
  const move = game.play(square('d3'), square('d4'), undefined, 'attacker');
  assert.equal(move.duel, 'attacker');
  assert.equal(game.position.board[square('d4')], 'R');
  assert.equal(game.position.board[square('d3')], null);
  assert.equal(game.position.turn, 'b');
  game.undo();
  assert.equal(game.position, before);
});

test('a winning PvP defender stays on the board and the attacker disappears', () => {
  const game = new Chess('7k/8/8/8/3pP3/3R4/8/K7 w - - 0 1', { pvp: true });
  const move = game.play(square('d3'), square('d4'), undefined, 'defender');
  assert.equal(move.duel, 'defender');
  assert.equal(move.captured, null);
  assert.equal(game.position.board[square('d4')], 'p');
  assert.equal(game.position.board[square('d3')], null);
  assert.equal(game.position.turn, 'b');
});

test('when an attacking king loses the PvP duel the opposing side wins', () => {
  const game = new Chess('7k/8/8/8/8/8/4p3/4K3 w - - 0 1', { pvp: true });
  assert.ok(game.play(square('e1'), square('e2'), undefined, 'defender'));
  assert.deepEqual(game.status(), { type: 'duel', check: false, winner: 'b' });
  assert.equal(game.position.board[square('e2')], 'p');
});

test('arena controls map Korean and physical keys to both fighters', () => {
  const { commandFor } = require('../dist/duel.js');
  assert.equal(commandFor({ code: 'KeyW', key: 'ㅈ' }), 'wJump');
  assert.equal(commandFor({ code: 'KeyR', key: 'Process' }), 'wAttack');
  assert.equal(commandFor({ key: 'ㄱ' }), 'wAttack');
  assert.equal(commandFor({ code: 'ArrowLeft' }), 'bLeft');
  assert.equal(commandFor({ code: 'Enter' }), 'bAttack');
});

test('fighters run, land on a platform, then drop through it', () => {
  const { Duel, arena } = require('../dist/duel.js');
  const duel = new Duel('P', 'p');
  const fighter = duel.fighters[0];
  const initialX = fighter.x;
  duel.step(.02, [{ right: true }, {}]);
  assert.ok(fighter.x > initialX);
  duel.step(.02, [{ jump: true }, {}]);
  assert.ok(fighter.y < arena.floor);
  for (let i = 0; i < 40; i++) duel.step(.02, [{}, {}]);
  assert.equal(fighter.y, arena.platforms[0].y);
  duel.step(.02, [{ down: true }, {}]);
  assert.ok(fighter.y > arena.platforms[0].y);
  for (let i = 0; i < 30; i++) duel.step(.02, [{}, {}]);
  assert.equal(fighter.y, arena.floor);
});

test('arena weapons have range and cooldown, and health decides the result', () => {
  const { Duel } = require('../dist/duel.js');
  const duel = new Duel('K', 'p');
  assert.equal(duel.fighters[0].weapon.name, '신의 레이저');
  assert.equal(duel.fighters[1].weapon.name, '칼');
  duel.step(.02, [{ attack: true }, { attack: true }]);
  assert.equal(duel.fighters[0].health, 100);
  assert.equal(duel.fighters[1].health, 84);
  duel.step(.02, [{ attack: true }, {}]);
  assert.equal(duel.fighters[1].health, 84);
  for (let shot = 0; shot < 6; shot++) {
    for (let i = 0; i < 55; i++) duel.step(.02, [{}, {}]);
    duel.step(.02, [{ attack: true }, {}]);
    assert.equal(duel.fighters[1].health, Math.max(0, 84 - (shot + 1) * 16));
  }
  assert.equal(duel.winner, 'attacker');
});

test('rifle shots travel before hitting and tied timeouts still favor the defender', () => {
  const { Duel } = require('../dist/duel.js');
  const duel = new Duel('N', 'p');
  duel.step(.02, [{ attack: true }, {}]);
  assert.equal(duel.fighters[1].health, 100);
  assert.equal(duel.shots.length, 1);
  for (let i = 0; i < 40; i++) duel.step(.02, [{}, {}]);
  assert.equal(duel.fighters[1].health, 91);
  const timed = new Duel('P', 'p');
  timed.step(timed.time, [{}, {}]);
  assert.equal(timed.winner, 'defender');
});

test('the computer finds a valuable capture and selects a legal reply in every mode', () => {
  const { chooseMove } = require('../dist/computer.js');
  const freeQueen = fromFen('r6k/8/8/8/8/8/Q7/7K b - - 0 1');
  const chosen = chooseMove(freeQueen);
  assert.equal(chosen.from, square('a8'));
  assert.equal(chosen.to, square('a2'));
  for (const mode of ['classic', 'fog', 'walls', 'mines', 'billiards', 'killer', 'spiders', 'portals', 'reinforcements', 'pvp', 'holes']) {
    const game = new Chess(undefined, { [mode]: true, random: () => 0.5 });
    play(game, ['a2', 'a3']);
    const reply = chooseMove(game.position);
    assert.ok(reply, mode);
    assert.ok(game.play(reply.from, reply.to, reply.promotion, 'attacker'), mode);
    assert.equal(game.position.turn, 'w');
  }
});

test('the PvP computer closes distance and attacks without keyboard input', () => {
  const { Duel, computerInput } = require('../dist/duel.js');
  const duel = new Duel('P', 'p');
  const initial = duel.fighters[1].x;
  for (let step = 0; step < 150 && !duel.winner; step++) {
    duel.step(.02, [{}, computerInput(duel, 1)]);
  }
  assert.ok(duel.fighters[1].x < initial);
  assert.ok(duel.fighters[0].health < 100);
});

test('crafting offers one hundred distinct ordered recipes and makes crafted families reusable', () => {
  const { recipes } = require('../dist/craft.js');
  assert.equal(recipes.size, 100);
  assert.equal(new Set([...recipes.values()].map(recipe => recipe.name)).size, 100);
  assert.notDeepEqual(recipes.get('pn'), recipes.get('np'));
  const game = new Chess(undefined, { crafting: true });
  const first = game.fuse(square('b1'), square('b2'));
  assert.equal(first.craft.id, 'np');
  assert.equal(game.position.board[square('b1')], null);
  assert.equal(game.position.board[square('b2')], 'X');
  assert.equal(game.position.crafted.get(square('b2')).family, 's');
  play(game, ['a7', 'a6']);
  const next = game.fuse(square('b2'), square('c2'));
  assert.equal(next.craft.id, 'sp');
  game.undo();
  assert.equal(game.position.crafted.get(square('b2')).id, 'np');
  assert.equal(game.position.board[square('c2')], 'P');
});

test('a crafted piece can use its added movement, and its recipe stays with it', () => {
  const game = new Chess(undefined, { crafting: true });
  game.fuse(square('b1'), square('b2'));
  play(game, ['a7', 'a6'], ['b2', 'b4']);
  assert.equal(game.position.board[square('b4')], 'X');
  assert.equal(game.position.crafted.get(square('b4')).id, 'np');
  assert.equal(game.position.crafted.has(square('b2')), false);
});

test('crafting protects kings and an added attack can put an opposing king in check', () => {
  const { recipes } = require('../dist/craft.js');
  const blocked = new Chess('7k/8/8/8/r2R3K/8/1P6/8 w - - 0 1', { crafting: true });
  assert.equal(blocked.fuse(square('d4'), square('b2')), null);
  assert.equal(blocked.fuse(square('h4'), square('b2')), null);
  const game = new Chess('8/7k/8/5p2/4X3/8/8/K7 b - - 0 1', { crafting: true });
  game.position.crafted.set(square('e4'), recipes.get('nm'));
  assert.equal(game.status().check, true);
});

test('the computer can make a valid move or fusion in crafting mode', () => {
  const { chooseMove } = require('../dist/computer.js');
  const game = new Chess(undefined, { crafting: true });
  assert.ok(game.fuse(square('b1'), square('b2')));
  const reply = chooseMove(game.position);
  assert.ok(reply);
  const acted = reply.fuse ? game.fuse(reply.from, reply.to) : game.play(reply.from, reply.to, reply.promotion);
  assert.ok(acted);
  assert.equal(game.position.turn, 'w');
});

test('crafted pieces survive attacks, retain health after moving, and are captured at zero HP', () => {
  const { recipes } = require('../dist/craft.js');
  const game = new Chess('k7/8/8/8/3x4/8/8/K2R4 w - - 0 1', { crafting: true });
  const target = square('d4');
  game.position.crafted.set(target, recipes.get('gg'));
  game.position.craftHealth.set(target, 2);
  const [hit] = play(game, ['d1', 'd4']);
  assert.equal(hit.hit.hp, 1);
  assert.equal(game.position.board[square('d1')], 'R');
  assert.equal(game.position.board[target], 'x');
  play(game, ['d4', 'd5']);
  assert.equal(game.position.craftHealth.get(square('d5')), 1);
  const [capture] = play(game, ['d1', 'd5']);
  assert.equal(capture.captured, 'x');
  assert.equal(game.position.craftHealth.has(square('d5')), false);
  game.undo();
  assert.equal(game.position.craftHealth.get(square('d5')), 1);
});

test('a summoned craft rock blocks movement until the opponent has made a move', () => {
  const game = new Chess(undefined, { crafting: true });
  game.fuse(square('b1'), square('a1'));
  play(game, ['a7', 'a6']);
  const before = game.position;
  const power = game.power(square('a1'), square('b1'));
  assert.equal(power.power.kind, 'rock');
  assert.ok(game.position.craftWalls.has(square('b1')));
  assert.ok(game.position.craftUsed.has(square('a1')));
  play(game, ['a6', 'a5']);
  assert.equal(game.position.craftWalls.size, 0);
  assert.equal(game.power(square('a1'), square('b1')), null);
  game.undo();
  game.undo();
  assert.equal(game.position, before);
});

test('wind pushes an enemy one square and healing restores a wounded crafted piece', () => {
  const { recipes } = require('../dist/craft.js');
  const wind = new Chess('7k/8/8/4p3/4X3/8/8/K7 w - - 0 1', { crafting: true });
  wind.position.crafted.set(square('e4'), recipes.get('rb'));
  const gust = wind.power(square('e4'), square('e5'));
  assert.equal(gust.power.destination, square('e6'));
  assert.equal(wind.position.board[square('e6')], 'p');
  const heal = new Chess('7k/8/8/8/4X3/8/8/K7 w - - 0 1', { crafting: true });
  heal.position.crafted.set(square('e4'), recipes.get('rm'));
  heal.position.craftHealth.set(square('e4'), 1);
  assert.equal(heal.power(square('e4'), square('e4')).power.kind, 'heal');
  assert.equal(heal.position.craftHealth.get(square('e4')), 3);
});

test('a crafted shockwave damages an armored target without moving the caster', () => {
  const { recipes } = require('../dist/craft.js');
  const game = new Chess('7k/8/4x3/8/4X3/8/8/K7 w - - 0 1', { crafting: true });
  game.position.crafted.set(square('e4'), recipes.get('rq'));
  game.position.crafted.set(square('e6'), recipes.get('gg'));
  const strike = game.power(square('e4'), square('e6'));
  assert.equal(strike.power.kind, 'bolt');
  assert.equal(strike.captured, null);
  assert.equal(game.position.craftHealth.get(square('e6')), 5);
  assert.equal(game.position.board[square('e4')], 'X');
});

test('death holes appear one at a time on empty squares and undo restores the board', () => {
  const game = new Chess(undefined, { holes: true, random: () => 0 });
  const [first, second] = play(game, ['e2', 'e4'], ['e7', 'e5']);
  assert.equal(first.hole, square('a6'));
  assert.equal(second.hole, square('e7'));
  assert.deepEqual([...game.position.holes], ['a6', 'e7'].map(square));
  game.undo();
  assert.deepEqual([...game.position.holes], [square('a6')]);
});

test('a rook falls into the first hole along its path and never reaches the capture', () => {
  const game = new Chess('7k/8/8/8/p7/8/8/R6K w - - 0 1', { holes: true, random: () => 0 });
  game.position.holes.add(square('a3'));
  const before = game.position;
  const [move] = play(game, ['a1', 'a4']);
  assert.deepEqual(move.falls, [{ from: square('a1'), hole: square('a3'), piece: 'R' }]);
  assert.equal(move.captured, null);
  assert.equal(game.position.board[square('a4')], 'p');
  assert.equal(game.position.board[square('a1')], null);
  game.undo();
  assert.equal(game.position, before);
});

test('a knight ignores holes it jumps over, but falls on a hole at its landing square', () => {
  const game = new Chess('7k/8/8/8/8/8/P7/1N5K w - - 0 1', { holes: true, random: () => 0 });
  game.position.holes.add(square('b2'));
  assert.equal(play(game, ['b1', 'c3'])[0].falls, undefined);
  play(game, ['h8', 'h7']);
  game.position.holes.add(square('e4'));
  assert.equal(play(game, ['c3', 'e4'])[0].falls[0].hole, square('e4'));
  assert.equal(game.position.board[square('e4')], null);
});

test('a king falling into a hole loses, and long-range checks cannot cross holes', () => {
  const game = new Chess('7k/8/8/8/8/8/8/R3K3 w - - 0 1', { holes: true });
  game.position.holes.add(square('e2'));
  play(game, ['e1', 'e2']);
  assert.deepEqual(game.status(), { type: 'hole', check: false, winner: 'b' });
  const shield = new Chess('r6k/8/8/8/8/8/8/K7 w - - 0 1', { holes: true });
  shield.position.holes.add(square('a4'));
  assert.equal(shield.status().check, false);
});

test('a castling rook falls if its own path crosses a hole', () => {
  const game = new Chess('7k/8/8/8/8/8/8/R3K3 w Q - 0 1', { holes: true });
  game.position.holes.add(square('b1'));
  const [move] = play(game, ['e1', 'c1']);
  assert.deepEqual(move.falls, [{ from: square('a1'), hole: square('b1'), piece: 'R' }]);
  assert.equal(game.position.board[square('c1')], 'K');
  assert.equal(game.position.board[square('d1')], null);
});

test('SCP-096 appears on the fourth rank and removes only pieces that can attack its square', () => {
  const game = new Chess(undefined, { scp: '096' });
  assert.equal(game.position.scp.index, square('d4'));
  const [move] = play(game, ['e2', 'e3']);
  assert.deepEqual(move.scpEffect.removed, [{ index: square('e3'), piece: 'P' }]);
  assert.equal(game.position.board[square('e3')], null);
  assert.equal(game.position.board[square('d2')], 'P');
  game.undo();
  assert.equal(game.position.board[square('e2')], 'P');
  assert.equal(game.position.scp.index, square('d4'));
});

test('SCP-173 stops a nearby piece for the next turn', () => {
  const game = new Chess('7k/8/8/4p3/8/8/P7/7K w - - 0 1', { scp: '173' });
  const [move] = play(game, ['a2', 'a3']);
  assert.equal(move.scpEffect.frozen, square('e5'));
  assert.deepEqual(legalMoves(game.position, square('e5')), []);
  play(game, ['h8', 'h7']);
  assert.equal(game.position.scp.frozen, null);
});

test('the original SCP choices produce different effects', () => {
  const { catalog } = require('../dist/scp.js');
  assert.equal(Object.keys(catalog).length, 12);
  const cases = [
    ['106', '7k/8/3p4/8/8/8/P7/7K w - - 0 1', [['a2','a3']], game => game.position.board[square('d5')] === 'p'],
    ['999', '7k/8/8/8/4P3/8/8/R6K w - - 0 1', [['a1','a2']], game => game.position.board[square('f4')] === 'P'],
    ['914', '7k/8/8/8/4P3/8/8/R6K w - - 0 1', [['a1','a2']], game => game.position.board[square('e4')] === 'N'],
    ['294', undefined, [['a2','a3']], game => game.position.scp.blocked.size === 2],
    ['500', '7k/8/8/8/1p6/8/8/1R5K w - - 0 1', [['b1','b4']], game => game.position.board[square('b7')] === 'p'],
    ['860', '7k/8/8/8/4P3/8/8/R6K w - - 0 1', [['a1','a2']], game => game.position.board[square('a4')] === 'P'],
    ['049', '7k/8/8/4p3/8/8/8/R6K w - - 0 1', [['a1','a2'],['h8','h7'],['a2','a1']], game => game.position.board[square('e5')] === 'P'],
    ['682', '7k/8/8/2q5/8/8/8/R6K w - - 0 1', [['a1','a2'],['h8','h7'],['a2','a1']], game => game.position.board[square('c5')] === null],
  ];
  for (const [id, fen, turns, changed] of cases) {
    const game = new Chess(fen, { scp: id, random: () => 0 });
    const records = play(game, ...turns);
    assert.equal(records.at(-1).scpEffect.id, id);
    assert.ok(changed(game), id);
  }
});
