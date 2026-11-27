const test = require('node:test');
const assert = require('node:assert/strict');
const { Chess, legalMoves, square } = require('../dist/rules');
const { MultiChess } = require('../dist/multiplayer');
const capture = require('../dist/capture');
const ball = require('../dist/capture-ball');

test('only the animal capturer receives a companion, and undo removes the reward', () => {
  const game = new Chess(undefined, { capture: true, random: () => 0 });
  game.play(square('e2'), square('e4'));
  const wild = game.position.capture.wild;
  const option = legalMoves(game.position).find(move => move.to === wild.index);
  const record = game.play(option.from, option.to, option.promotion);
  assert.equal(record.animal.side, 'b');
  assert.equal(record.animal.id, wild.id);
  assert.equal(game.position.capture.companions.b, undefined);
  assert.equal(game.play(...[square('a2'), square('a3')]), null);
  assert.equal(game.resolveCapture('won'), true);
  assert.equal(game.resolveCapture('won'), false);
  assert.deepEqual(game.position.capture.companions.b, [{ id: wild.id, cooldown: 0 }]);
  assert.equal(game.position.capture.companions.w, undefined);
  game.undo();
  assert.deepEqual(game.position.capture.wild, wild);
  assert.deepEqual(game.position.capture.companions, {});
});

test('failed encounters award nothing, and capture mode works for every larger board', () => {
  for (const count of [3, 4, 7]) {
    const game = new MultiChess(count, { mode: 'capture', random: () => 0 });
    const first = game.moves()[0];
    game.play(first.from, first.to);
    const wild = game.position.capture.wild;
    const option = game.moves().find(move => move.to === wild.index);
    assert.equal(game.play(option.from, option.to, option.promotion).animal.side, 'b');
    assert.equal(game.resolveCapture('lost'), true);
    assert.deepEqual(game.position.capture.companions, {});
    assert.equal(game.position.capture.pending, null);
  }
});

test('a companion grants its owner a legal extra move and enters cooldown only when used', () => {
  const game = new Chess('4r2k/8/8/8/8/8/4N3/4K3 w - - 0 1', { capture: true });
  game.position.capture.companions.w = [{ id: 'rabbit', cooldown: 0 }];
  const moves = legalMoves(game.position, square('e2')).filter(move => move.companion === 'rabbit');
  assert.deepEqual(moves.map(move => move.to), [square('e4')]);
  assert.equal(game.play(square('e2'), square('e4')), null);
  const move = game.play(square('e2'), square('e4'), undefined, undefined, 'rabbit');
  assert.equal(move.companion, 'rabbit');
  assert.equal(game.position.capture.companions.w[0].cooldown, capture.animals.rabbit.cooldown);
  assert.equal(game.position.board[square('e4')], 'N');
  game.undo();
  assert.equal(game.position.capture.companions.w[0].cooldown, 0);
});

test('100 distinct animals can be drawn and the two error monsters each appear on a random turn', () => {
  const animals = Object.values(capture.animals);
  assert.equal(animals.filter(animal => !animal.error).length, 100);
  assert.equal(new Set(animals.map(animal => animal.name)).size, 102);
  assert.equal(animals.filter(animal => animal.error).length, 2);

  function appearances(random) {
    const board = Array(64).fill(null);
    let state = capture.create(random);
    const result = [];
    for (let ply = 1; ply <= 28; ply++) {
      state = capture.advance(state, 'w');
      const position = { board, capture: state };
      const next = capture.follow(position, { to: 0 }, 'w', () => [{ to: 35 }], 8, random).state;
      if (next.wild?.since === ply && capture.animals[next.wild.id].error) result.push([ply, next.wild.id]);
      state = next;
    }
    return result;
  }
  assert.deepEqual(appearances(() => 0), [[4, 'error-mirror'], [9, 'error-static']]);
  assert.deepEqual(appearances(() => .99), [[10, 'error-static'], [21, 'error-mirror']]);
});

test('a clockwise gesture curves the throw and a precise spinning hit improves capture odds', () => {
  const points = [{ x: 225, y: 343 }, { x: 180, y: 388 }, { x: 135, y: 343 }, { x: 180, y: 298 }, { x: 225, y: 343 }];
  const rotation = points.slice(1).reduce((spin, point, index) => ball.rotate(spin, points[index], point), 0);
  assert.equal(rotation, Math.PI * 2);
  assert.equal(ball.path({ x: 180, y: 315 }, rotation), null);
  const trajectory = ball.path({ x: 150, y: 237 }, rotation);
  assert.ok(trajectory(.5).x > ball.path({ x: 150, y: 237 }, 0)(.5).x);

  const animal = capture.animals.dragon;
  const target = { ...trajectory(.65), radius: 41, ring: 17 };
  const direct = ball.score(trajectory, target, animal, 0);
  const curved = ball.score(trajectory, target, animal, rotation);
  assert.equal(curved.precise, true);
  assert.equal(curved.spinning, true);
  assert.ok(curved.chance > direct.chance);
  assert.ok(ball.score(trajectory, target, capture.animals.rabbit, 0).chance > direct.chance);
  assert.equal(ball.score(trajectory, { ...target, x: target.x + 120 }, animal, rotation).chance, 0);
});
