const test = require('node:test');
const assert = require('node:assert/strict');
const { Chess, legalMoves, square } = require('../dist/rules');
const { MultiChess } = require('../dist/multiplayer');
const dog = require('../dist/dog');

test('a normal match offers a reachable dog square and can undo the encounter trigger', () => {
  const game = new Chess();
  const move = (from, to) => {
    const record = game.play(square(from), square(to));
    dog.follow(game, record, () => legalMoves(game.position));
    return record;
  };
  assert.equal(move('e2', 'e4').dogSquare, undefined);
  const appearance = move('e7', 'e5');
  const option = legalMoves(game.position).find(move => move.to === appearance.dogSquare);
  assert.ok(option);
  assert.equal(game.position.board[appearance.dogSquare], null);
  const capture = game.play(option.from, option.to, option.promotion);
  dog.follow(game, capture, () => legalMoves(game.position));
  assert.equal(capture.dogCaptured, true);
  assert.equal(capture.dogSquare, undefined);
  const next = legalMoves(game.position)[0];
  const afterEncounter = game.play(next.from, next.to, next.promotion);
  dog.follow(game, afterEncounter, () => legalMoves(game.position));
  assert.equal(afterEncounter.dogSquare, undefined);
  game.undo();
  game.undo();
  assert.equal(game.history.at(-1).dogSquare, appearance.dogSquare);
});

test('the dog can appear on the standard boards for three, four, and seven players', () => {
  for (const count of [3, 4, 7]) {
    const game = new MultiChess(count);
    for (let turn = 0; turn < 2; turn++) {
      const option = game.moves()[0];
      const record = game.play(option.from, option.to, option.promotion);
      dog.follow(game, record, () => game.moves());
    }
    const target = game.history.at(-1).dogSquare;
    assert.ok(game.moves().some(move => move.to === target));
    assert.equal(game.position.board[target], null);
  }
});

test('telegraphs hit only the marked squares and permit one chess counterattack per wave', () => {
  const state = dog.create(['P', 'q', 'N']);
  assert.equal(state.stage, 'warning');
  assert.equal(dog.strike(state), false);
  assert.ok(state.hazards.includes(state.cell));
  dog.dodge(state);
  assert.ok(!state.hazards.includes(state.cell));
  dog.advance(state);
  assert.equal(state.health, 100);
  dog.advance(state);
  assert.equal(dog.strike(state), true);
  assert.equal(dog.strike(state), false);
  assert.ok(state.hp < state.maxHp);
  assert.equal(state.roster[state.fighter].id, 'n');
});

test('the battle accelerates at half health and ends cleanly on victory or defeat', () => {
  const winner = dog.create(['Q']);
  for (let i = 0; i < 12 && winner.stage !== 'won'; i++) {
    dog.dodge(winner);
    dog.advance(winner);
    dog.advance(winner);
    dog.strike(winner);
    if (winner.stage !== 'won') dog.advance(winner);
  }
  assert.equal(winner.stage, 'won');
  assert.equal(winner.phase, 2);
  assert.equal(winner.hp, 0);
  const loser = dog.create(['p']);
  for (let i = 0; i < 12 && loser.stage !== 'lost'; i++) {
    loser.cell = loser.hazards[0];
    dog.advance(loser);
    dog.advance(loser);
    dog.advance(loser);
  }
  assert.equal(loser.stage, 'lost');
  assert.equal(loser.health, 0);
});
