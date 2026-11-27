const test = require('node:test');
const assert = require('node:assert/strict');
const { Chess, legalMoves, square } = require('../dist/rules');
const { MultiChess } = require('../dist/multiplayer');
const capture = require('../dist/capture');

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

test('rarity changes boss durability and gives higher tiers shorter warnings', () => {
  const tiers = capture.tiers;
  assert.ok(tiers.every((tier, index) => !index || (
    tier.hp > tiers[index - 1].hp && tier.warning < tiers[index - 1].warning && tier.damage > tiers[index - 1].damage
  )));
});
