const test = require('node:test');
const assert = require('node:assert/strict');
const { Chess, square } = require('../dist/rules.js');
const Scp = require('../dist/scp.js');

test('chaos initializes all hazards and advances them on a crafting turn', () => {
  const game = new Chess(undefined, { chaos: true, scp: '001', random: () => .25 });
  const before = game.position;
  assert.equal(before.balls?.length, 2);
  assert.equal(before.spiders.length, 2);
  assert.equal(before.portals.length, 2);
  assert.equal(before.mines.size, 6);
  assert.ok(before.falling.size > 0 && before.falling.size <= 5);
  assert.ok(before.reserves && before.crafted && before.holes && before.scp && game.pvp);
  assert.notEqual(before.killer, null);
  const move = game.fuse(square('a2'), square('b2'));
  assert.ok(move.craft);
  assert.equal(move.rolls.length, 4);
  assert.equal(game.position.holes.size, 1);
  assert.equal(game.position.scp.ply, 1);
  assert.equal(game.undo(), true);
  assert.equal(game.position, before);
});

test('Scarlet King warns the next blast area, then clears both sides in that area', () => {
  assert.ok(Scp.catalog['001']);
  const board = Array(64).fill(null);
  board[square('c4')] = 'B';
  board[square('e5')] = 'n';
  board[square('e4')] = 'K';
  const scp = Scp.start('001', board);
  const warning = Scp.nextTurn(Scp.nextTurn(Scp.nextTurn(scp)));
  assert.ok(warning.danger.includes(square('e4')));
  const attack = Scp.act({ board, scp: Scp.nextTurn(warning) }, { mover: 'w' });
  assert.deepEqual(attack.removed.map(entry => entry.piece).sort(), ['B', 'K', 'n']);
});

test('SCP-701 freezes both sides in its row and column', () => {
  assert.ok(Scp.catalog['701']);
  const board = Array(64).fill(null);
  for (const [at, piece] of [['a4', 'B'], ['d1', 'k'], ['e3', 'N']]) board[square(at)] = piece;
  let scp = Scp.start('701', board);
  for (let i = 0; i < 3; i++) scp = Scp.nextTurn(scp);
  Scp.act({ board, scp }, { mover: 'w' });
  assert.deepEqual([...scp.paralyzed].sort(), [square('a4'), square('d1')]);
});

test('three and four seats start with full armies and cycle through distinct colors', () => {
  const { MultiChess } = require('../dist/multiplayer.js');
  for (const count of [3, 4]) {
    const game = new MultiChess(count);
    assert.equal(game.size, count === 3 ? 12 : 14);
    const { board } = game.position;
    for (const side of game.sides) assert.equal(board.filter(piece => piece?.side === side).length, 16);
    for (const side of game.sides) {
      assert.equal(game.position.turn, side);
      const choice = game.choose();
      assert.ok(game.play(choice.from, choice.to, choice.promotion));
    }
    assert.equal(game.position.turn, game.sides[0]);
    assert.ok(game.undo());
    assert.equal(game.position.turn, game.sides.at(-1));
  }
});

test('capturing a king removes that army and passes its turn', () => {
  const { MultiChess } = require('../dist/multiplayer');
  const game = new MultiChess(3);
  const at = (row, file) => game.cell(row, file);
  const board = Array(game.size ** 2).fill(null);
  board[at(10, 6)] = { side: 'w', kind: 'k' };
  board[at(6, 6)] = { side: 'w', kind: 'r' };
  board[at(6, 8)] = { side: 'b', kind: 'k' };
  board[at(5, 5)] = { side: 'b', kind: 'q' };
  board[at(0, 7)] = { side: 'r', kind: 'k' };
  game.position = { board, turn: 'w', alive: game.sides };
  const move = game.play(at(6, 6), at(6, 8));
  assert.deepEqual(move.eliminated, ['b']);
  assert.equal(game.position.turn, 'r');
  assert.equal(game.position.board[at(5, 5)], null);
  assert.ok(game.undo());
  assert.equal(game.position.board[at(5, 5)].kind, 'q');
});

test('the defender winning a chaos duel still advances the hazards without using a destination mine', () => {
  const game = new Chess('7k/8/8/8/p7/8/R7/7K w - - 0 1', { chaos: true, scp: '001', random: () => .25 });
  game.position.falling.clear();
  game.position.spiders = [];
  game.position.killer = null;
  game.position.balls = [];
  game.position.mines = new Set([square('a4')]);
  assert.equal(game.play(square('a2'), square('a4')), null);
  const result = game.play(square('a2'), square('a4'), undefined, 'defender');
  assert.equal(result.duel, 'defender');
  assert.equal(game.position.board[square('a2')], null);
  assert.equal(game.position.board[square('a4')], 'p');
  assert.ok(game.position.mines.has(square('a4')));
  assert.equal(game.position.scp.ply, 1);
  assert.equal(game.position.holes.size, 1);
});

test('spectator matches assign every seat to AI, including White and party colors', () => {
  const { controlsSide } = require('../dist/computer');
  for (const side of ['w', 'b', 'r', 'u']) {
    assert.equal(controlsSide('spectate', side), true);
    assert.equal(controlsSide('ai', side), side !== 'w');
    assert.equal(controlsSide('local', side), false);
  }
});

test('boss battles share one boss across the allied armies on every board size', () => {
  const { MultiChess } = require('../dist/multiplayer');
  for (const [count, size] of [[2, 8], [3, 12], [4, 14]]) {
    const game = new MultiChess(count, { boss: 'dragon' });
    const { boss, board } = game.position;
    assert.equal(game.size, size);
    assert.equal(boss.hp, 15 * count);
    assert.equal(board[boss.index].kind, 'boss');
    let position = game.position;
    const pair = board.findIndex(piece => piece?.side === 'w' && piece.kind === 'p');
    const diagonal = game.offset(pair, -1, 1);
    const arrangement = board.slice();
    arrangement[diagonal] = { side: 'b', kind: 'p' };
    position = { ...position, board: arrangement };
    assert.ok(!game.moves(pair, position).some(move => move.to === diagonal));
  }
});

test('boss damage stays on the same square and a lethal hit wins for the alliance', () => {
  const { MultiChess } = require('../dist/multiplayer');
  const game = new MultiChess(2, { boss: 'dragon' });
  const { boss, board } = game.position;
  const from = game.offset(boss.index, 1, 0);
  board[from] = { side: 'w', kind: 'q' };
  assert.equal(game.play(from, boss.index).bossDamage, 8);
  assert.equal(game.position.board[from].kind, 'q');
  assert.equal(game.position.board[boss.index].kind, 'boss');
  assert.ok(game.undo());
  assert.equal(game.position.boss.hp, 30);

  game.position.boss = { ...boss, hp: 8, danger: new Set([from]), ply: 3 };
  assert.equal(game.play(from, boss.index).bossDamage, 8);
  assert.deepEqual(game.status(), { type: 'boss-win' });
  assert.equal(game.position.board[boss.index].kind, 'q');
});

test('the boss warns for one full cycle and then knocks out a king on a warned square', () => {
  const { MultiChess } = require('../dist/multiplayer');
  const game = new MultiChess(2, { boss: 'dragon' });
  for (let i = 0; i < 2; i++) {
    const move = game.moves()[0];
    game.play(move.from, move.to, move.promotion);
  }
  const { board, boss } = game.position;
  assert.equal(boss.ply, 2);
  const king = board.findIndex(unit => unit?.side === 'w' && unit.kind === 'k');
  const warned = [...boss.danger].find(index => !board[index]);
  board[warned] = board[king];
  board[king] = null;
  for (let i = 0; i < 2; i++) {
    const move = game.moves().find(option => option.from !== warned && option.to !== boss.index);
    game.play(move.from, move.to, move.promotion);
  }
  assert.ok(game.history.at(-1).bossStrike.has(warned));
  assert.deepEqual(game.position.alive, ['b']);
  assert.equal(game.status().type, 'active');
  assert.equal(game.position.turn, 'b');
});

test('the five boss difficulties have increasing health and distinct attack zones', () => {
  const { MultiChess, bosses } = require('../dist/multiplayer');
  const entries = Object.keys(bosses);
  assert.equal(entries.length, 5);
  let previousHp = 0;
  const attacks = [];
  for (const id of entries) {
    const game = new MultiChess(4, { boss: id });
    const boss = game.position.boss;
    assert.equal(boss.id, id);
    assert.ok(boss.hp > previousHp);
    previousHp = boss.hp;
    game.warnBoss(boss);
    attacks.push([...boss.danger].sort((a, b) => a - b).join(','));
  }
  assert.equal(new Set(attacks).size, 5);
});
