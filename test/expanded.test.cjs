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
    assert.equal(boss.hp, 38 * count);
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
  assert.equal(game.position.boss.hp, 76);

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

test('the original five boss difficulties have increasing health and distinct attack zones', () => {
  const { MultiChess, bosses } = require('../dist/multiplayer');
  const entries = Object.keys(bosses).slice(0, 5);
  assert.equal(entries.length, 5);
  let previousHp = 0;
  const skills = [];
  for (const id of entries) {
    const game = new MultiChess(4, { boss: id });
    const boss = game.position.boss;
    assert.equal(boss.id, id);
    assert.ok(boss.hp > previousHp);
    previousHp = boss.hp;
    skills.push(bosses[id].skills[0]);
  }
  assert.deepEqual(skills, ['summon', 'spikes', 'breath', 'lightning', 'summon']);
  assert.equal(new Set(entries.map(id => bosses[id].skills.join(','))).size, 5);
});

test('golem summoning puts capturable soldiers on announced squares and soldiers move on a later boss turn', () => {
  const { MultiChess } = require('../dist/multiplayer');
  const game = new MultiChess(2, { boss: 'golem' });
  const step = () => {
    const move = game.moves().find(option => option.to !== game.position.boss.index);
    return game.play(move.from, move.to, move.promotion);
  };
  step();
  step();
  assert.equal(game.position.boss.intent.kind, 'summon');
  step();
  const summon = step().bossAction;
  assert.ok(summon.spawned.length);
  assert.equal(game.position.board[summon.spawned[0]].kind, 'soldier');
  step();
  const patrol = step().bossAction.soldiers;
  assert.ok(patrol.some(({ from, to }) => from !== to));
  const soldier = game.position.board[patrol[0].to];
  assert.equal(soldier.side, 'boss');
});

test('scorpion spikes stay on the board, block sliding moves and then expire', () => {
  const { MultiChess } = require('../dist/multiplayer');
  const game = new MultiChess(2, { boss: 'scorpion' });
  for (let i = 0; i < 4; i++) {
    const move = game.moves()[0];
    game.play(move.from, move.to, move.promotion);
  }
  const { boss, board } = game.position;
  assert.ok(boss.spikes.size > 0);
  const [spike, expiry] = [...boss.spikes][0];
  const from = game.offset(spike, 1, 0);
  board[from] = { side: 'w', kind: 'r' };
  assert.ok(!game.moves(from).some(option => option.to === spike));
  while (game.position.boss.ply < expiry) {
    const move = game.moves()[0];
    game.play(move.from, move.to, move.promotion);
  }
  assert.ok(!game.position.boss.spikes.has(spike));
});

test('dragon charges on its announced path, occupies the landing square and undo restores the old position', () => {
  const { MultiChess } = require('../dist/multiplayer');
  const game = new MultiChess(2, { boss: 'dragon' });
  const step = () => {
    const move = game.moves().find(option => option.to !== game.position.boss.index);
    return game.play(move.from, move.to, move.promotion);
  };
  for (let i = 0; i < 6; i++) step();
  const { boss } = game.position;
  assert.equal(boss.intent.kind, 'charge');
  const landing = boss.intent.to;
  assert.ok(boss.danger.has(landing));
  step();
  const charge = step().bossAction.movement;
  assert.deepEqual(charge, { from: boss.index, to: landing });
  assert.equal(game.position.board[landing].kind, 'boss');
  assert.equal(game.position.board[boss.index], null);
  assert.ok(game.undo());
  assert.equal(game.position.board[boss.index].kind, 'boss');
});

test('hydra lightning strikes the previously marked squares and the void lord adds a rage phase', () => {
  const { MultiChess } = require('../dist/multiplayer');
  const hydra = new MultiChess(2, { boss: 'hydra' });
  const step = game => {
    const move = game.moves().find(option => option.to !== game.position.boss.index);
    return game.play(move.from, move.to, move.promotion);
  };
  step(hydra);
  step(hydra);
  const { intent } = hydra.position.boss;
  assert.equal(intent.kind, 'lightning');
  assert.ok(intent.cells.length >= 3);
  step(hydra);
  assert.deepEqual([...step(hydra).bossStrike], intent.cells);
  const lord = new MultiChess(2, { boss: 'void' });
  lord.position.boss.hp = 10;
  step(lord);
  step(lord);
  assert.equal(lord.position.boss.intent.enraged, true);
  const hit = step(lord);
  assert.equal(hit.before.boss.hp, 10);
});

test('boss armor absorbs an attack before HP is lost and patrol units are capturable', () => {
  const { MultiChess } = require('../dist/multiplayer');
  const game = new MultiChess(2, { boss: 'golem' });
  const { boss, board } = game.position;
  boss.shield = 10;
  const from = game.offset(boss.index, 2, 0);
  board[from] = { side: 'w', kind: 'q' };
  assert.equal(game.play(from, boss.index).bossDamage, 0);
  assert.equal(game.position.boss.hp, boss.maxHp);
  assert.equal(game.position.boss.shield, 2);
  assert.equal(game.position.board[from].kind, 'q');

  const opposingRook = game.offset(boss.index, -2, 0);
  const soldier = game.offset(boss.index, -1, 0);
  game.position.board[opposingRook] = { side: 'b', kind: 'r' };
  game.position.board[soldier] = { side: 'boss', kind: 'soldier' };
  assert.equal(game.play(opposingRook, soldier).captured.kind, 'soldier');
  assert.equal(game.position.board[soldier].kind, 'r');
});

test('the hydra freezes a chosen piece for one cycle and later heals its wounds', () => {
  const { MultiChess } = require('../dist/multiplayer');
  const game = new MultiChess(2, { boss: 'hydra' });
  game.position.boss.hp -= 20;
  const step = () => {
    const move = game.moves().find(option => option.to !== game.position.boss.index);
    return game.play(move.from, move.to, move.promotion);
  };
  for (let i = 0; i < 7; i++) step();
  const freeze = step().bossAction;
  assert.ok(freeze.frozen.length);
  const at = freeze.frozen[0];
  const side = game.position.board[at].side;
  assert.deepEqual(game.moves(at, { ...game.position, turn: side }), []);
  for (let i = 0; i < 3; i++) step();
  assert.equal(game.position.boss.frozen.size, 0);
  const hp = game.position.boss.hp;
  assert.equal(step().bossAction.healed, 6);
  assert.equal(game.position.boss.hp, hp + 6);
});

test('single bosses have distinct phase-two openings and healing cannot revert an unlocked phase', () => {
  const { MultiChess, bosses } = require('../dist/multiplayer');
  const rules = require('../dist/bosses');
  assert.equal(Object.keys(bosses).length, 11);
  for (const [id, profile] of Object.entries(bosses).filter(([id]) => id !== 'glitch')) {
    const game = new MultiChess(2, { boss: id });
    const { boss, board } = game.position;
    assert.equal(boss.phase, 1);
    const entering = { ...boss, ply: rules.interval(game, boss) - 1, hp: Math.floor(boss.maxHp / 2) };
    const { boss: second } = rules.advance(game, entering, board.slice());
    assert.equal(second.phase, 2);
    assert.ok(!profile.skills.includes(second.intent.kind));
    const healed = { ...second, hp: second.maxHp };
    const { boss: after } = rules.advance(game, healed, board.slice());
    assert.equal(after.phase, 2);
  }
});

test('all-boss mode fields every boss, warns multiple attacks and requires all bosses to fall', () => {
  const { MultiChess, bosses } = require('../dist/multiplayer');
  const game = new MultiChess(2, { boss: 'all' });
  assert.equal(game.position.boss.units.length, Object.keys(bosses).length + 9);
  assert.equal(game.position.board.filter(unit => unit?.kind === 'boss').length, 284);
  const step = () => {
    const move = game.moves().find(option => game.position.board[option.to]?.kind !== 'boss');
    return game.play(move.from, move.to, move.promotion);
  };
  step();
  step();
  assert.ok(game.position.boss.intents.length > 1);
  step();
  assert.ok(step().bossAction.actions.length > 1);

  const from = game.position.board.findIndex(unit => unit?.side === game.position.turn && unit.kind === 'q');
  const target = game.position.boss.units.find(unit => unit.hp);
  const open = [[0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [-1, 1], [1, -1], [1, 1]]
    .map(([dy, dx]) => game.offset(target.index, dy, dx))
    .find(index => index !== -1 && game.position.board[index]?.side !== 'boss');
  assert.ok(open >= 0);
  game.position.board[open] = { side: game.position.turn, kind: 'q' };
  if (from !== -1 && from !== open) game.position.board[from] = null;
  const weakened = { ...target, hp: 1, shield: 0 };
  game.position.boss.units = game.position.boss.units.map(unit => unit.id === target.id ? weakened : unit);
  const hit = game.play(open, target.index);
  assert.equal(hit.bossDefeated, target.id);
  assert.equal(game.status().type, 'active');
  assert.equal(game.position.boss.units.filter(unit => unit.hp).length, Object.keys(bosses).length + 8);
  assert.ok(game.undo());
  assert.equal(game.position.board[target.index].kind, 'boss');
});

test('a magnet moves a piece toward the boss and the mirror shield freezes its attacker', () => {
  const { MultiChess } = require('../dist/multiplayer');
  const rules = require('../dist/bosses');
  const magnet = new MultiChess(2, { boss: 'magnet' });
  const { boss, board } = magnet.position;
  const from = magnet.offset(boss.index, 0, 2);
  const destination = magnet.offset(boss.index, 0, 1);
  board[from] = { side: 'w', kind: 'n' };
  const prepared = rules.advance(magnet, { ...boss, ply: 1 }, board).boss;
  const result = rules.advance(magnet, { ...prepared, ply: 3 }, board);
  assert.ok(result.event.displaced.some(move => move.from === from && move.to === destination));
  assert.equal(board[destination].kind, 'n');

  const warden = new MultiChess(2, { boss: 'warden' });
  const at = warden.offset(warden.position.boss.index, 0, 1);
  const ward = { ...warden.position.boss, shield: 8, mirror: true };
  const hit = rules.damageBoss(ward, ward.index, 7, at, 2);
  assert.equal(hit.inflicted, 0);
  assert.ok(hit.state.frozen.has(at));
  assert.ok(!ward.frozen.has(at));
});

test('defeating the last live boss ends all-boss mode and cancels its telegraph', () => {
  const { MultiChess } = require('../dist/multiplayer');
  const game = new MultiChess(2, { boss: 'all' });
  const { boss, board } = game.position;
  const final = boss.units[0];
  for (const unit of boss.units.slice(1)) for (const index of unit.cells) board[index] = null;
  boss.units = boss.units.map(unit => ({ ...unit, hp: unit === final ? 1 : 0 }));
  boss.units.push({ id: 'demon', key: 'final-demon', hp: 0, cells: [] });
  boss.hp = 1;
  const from = game.offset(final.index, 1, 0);
  board[from] = { side: 'w', kind: 'q' };
  assert.equal(game.play(from, final.index).bossDefeated, final.id);
  assert.equal(game.status().type, 'boss-win');
  assert.equal(game.position.boss.intents.length, 0);
  assert.equal(game.position.boss.danger.size, 0);
});

test('the Rift Otter starts at 500 HP and occupies an exact playable 5×5 footprint at every player count', () => {
  const { MultiChess } = require('../dist/multiplayer');
  for (const playerCount of [2, 3, 4]) {
    const game = new MultiChess(playerCount, { boss: 'otter' });
    const { boss, board } = game.position;
    assert.equal(boss.hp, 500);
    assert.equal(boss.cells.length, 25);
    assert.equal(new Set(boss.cells.map(index => Math.floor(index / game.size))).size, 5);
    assert.equal(new Set(boss.cells.map(index => index % game.size)).size, 5);
    assert.ok(boss.cells.every(index => board[index].id === 'otter'));
    assert.equal(board.filter(unit => unit && unit.side !== 'boss').length, playerCount * 16);
    board[game.offset(boss.cells[0], -1, 0)] = { side: 'w', kind: 'r' };
    const from = game.offset(boss.cells[0], -1, 0);
    assert.equal(game.play(from, boss.cells[0]).bossDamage, 6);
    assert.equal(game.position.boss.hp, 494);
    assert.equal(game.position.board[from].kind, 'r');
  }
});

test('the Rift Otter casts 30 distinct registered abilities, with fifteen assigned to each phase', () => {
  const { MultiChess, bosses } = require('../dist/multiplayer');
  const { plan } = require('../dist/bosses');
  const { skills } = require('../dist/otter');
  const game = new MultiChess(2, { boss: 'otter' });
  const boss = game.position.boss;
  const seen = new Set();
  for (const phase of [1, 2]) {
    for (let cycle = 0; cycle < 15; cycle++) {
      const intent = plan(game, { ...boss, phase }, game.position.board, cycle);
      assert.ok(skills[intent.kind]);
      assert.ok(intent.cells.every(square => !boss.cells.includes(square)));
      seen.add(intent.kind);
    }
  }
  assert.equal(seen.size, 30);
  assert.equal(bosses.otter.skills.length, 15);
  assert.equal(bosses.otter.phaseTwo.length, 15);
});

test('defeating the Rift Otter clears the whole footprint and undo restores it', () => {
  const { MultiChess } = require('../dist/multiplayer');
  const game = new MultiChess(2, { boss: 'otter' });
  const { boss, board } = game.position;
  const from = game.offset(boss.cells[0], -1, 0);
  board[from] = { side: 'w', kind: 'r' };
  boss.hp = 6;
  const hit = game.play(from, boss.cells[0]);
  assert.equal(hit.bossDefeated, 'otter');
  assert.equal(game.status().type, 'boss-win');
  assert.ok(!game.position.board.some(unit => unit?.kind === 'boss'));
  assert.ok(game.undo());
  assert.ok(boss.cells.every(index => game.position.board[index].id === 'otter'));
});

test('each of the thirty Rift Otter abilities resolves and coordinate shifting moves all 25 cells', () => {
  const { MultiChess } = require('../dist/multiplayer');
  const rules = require('../dist/bosses');
  const { skills } = require('../dist/otter');
  for (const [phase, catalog] of [1, 2].map(phase => [phase, phase === 1 ? 'skills' : 'phaseTwo'])) {
    const game = new MultiChess(2, { boss: 'otter' });
    const original = game.position.boss;
    for (const [cycle, kind] of rules.profiles.otter[catalog].entries()) {
      const board = game.position.board.slice();
      const boss = { ...original, phase, ply: 1, hp: phase === 1 ? 350 : 200 };
      boss.intent = rules.plan(game, boss, board, cycle);
      const result = rules.advance(game, boss, board);
      assert.equal(result.event.kind, kind);
      assert.equal(result.event.glyph, skills[kind].glyph);
      if (kind === 'coordinates') {
        assert.ok(result.event.movement);
        assert.notEqual(result.boss.index, original.index);
        assert.equal(result.boss.cells.length, 25);
        assert.ok(result.boss.cells.every(index => board[index].id === 'otter'));
        assert.ok(original.cells.filter(index => !result.boss.cells.includes(index)).every(index => !board[index]));
      }
    }
  }
});

test('the Mechanical Beast moves every ply and leaves a usable gear trail that undo restores', () => {
  const { MultiChess } = require('../dist/multiplayer');
  const game = new MultiChess(2, { boss: 'machine' });
  const old = game.position;
  const boss = old.boss;
  assert.equal(boss.hp, 300);
  const first = game.moves()[0];
  const record = game.play(first.from, first.to, first.promotion);
  assert.notEqual(game.position.boss.index, boss.index);
  assert.ok(game.position.boss.gears.has(boss.index));
  assert.equal(game.position.board[boss.index], null);
  assert.deepEqual(record.bossAction.machineMove, { from: boss.index, to: game.position.boss.index });
  assert.ok(game.undo());
  assert.equal(game.position, old);
  assert.equal(game.position.boss.gears.size, 0);
});

test('a chess piece entering a gear warps only once to a different unoccupied gear', () => {
  const { MultiChess } = require('../dist/multiplayer');
  const game = new MultiChess(2, { boss: 'machine' });
  const { boss, board } = game.position;
  const from = game.cell(5, 1);
  const entry = game.cell(4, 1);
  const blocked = game.cell(4, 5);
  const exit = game.cell(3, 6);
  board[from] = { side: 'w', kind: 'r' };
  board[blocked] = { side: 'b', kind: 'p' };
  boss.gears = new Set([entry, blocked, exit]);
  const result = game.play(from, entry);
  assert.deepEqual(result.gearWarp, { from: entry, to: exit });
  assert.equal(game.position.board[entry], null);
  assert.equal(game.position.board[blocked].kind, 'p');
  assert.equal(game.position.board[exit].kind, 'r');
});

test('gear explosion consumes marked gears and the announced clock stop freezes pieces', () => {
  const { MultiChess } = require('../dist/multiplayer');
  const rules = require('../dist/bosses');
  const game = new MultiChess(2, { boss: 'machine' });
  const { boss, board } = game.position;
  const gear = game.cell(5, 2);
  const victim = game.cell(5, 1);
  board[victim] = { side: 'w', kind: 'n' };
  const blast = { ...boss, ply: 3, gears: new Set([gear]) };
  blast.intent = rules.plan(game, blast, board, 0);
  assert.ok(blast.intent.cells.includes(victim));
  const explosion = rules.advance(game, blast, board);
  assert.ok(explosion.event.strike.has(victim));
  assert.equal(board[victim], null);
  assert.ok(!explosion.boss.gears.has(gear));

  const stop = { ...explosion.boss, ply: 7 };
  stop.intent = rules.plan(game, stop, board, 1);
  assert.equal(stop.intent.kind, 'clockStop');
  const frozen = rules.advance(game, stop, board);
  assert.ok(frozen.event.frozen.length);
  const index = frozen.event.frozen[0];
  const side = board[index].side;
  assert.deepEqual(game.moves(index, { board, turn: side, boss: frozen.boss }), []);
});

test('a Mechanical Beast in all-boss mode moves and drops its gear before the other bosses act', () => {
  const { MultiChess } = require('../dist/multiplayer');
  const game = new MultiChess(4, { boss: 'all' });
  const before = game.position.boss;
  const machine = before.units.find(unit => unit.id === 'machine');
  const move = game.moves()[0];
  const event = game.play(move.from, move.to, move.promotion).bossAction;
  assert.equal(event.machineMove.from, machine.index);
  assert.equal(game.position.board[event.machineMove.to].id, 'machine');
  assert.ok(game.position.boss.gears.has(machine.index));
  assert.equal(before.gears.size, 0);
});

test('phase-two gear reversal changes the exit order', () => {
  const { MultiChess } = require('../dist/multiplayer');
  const rules = require('../dist/bosses');
  const game = new MultiChess(2, { boss: 'machine' });
  const { boss, board } = game.position;
  const gears = [game.cell(3, 1), game.cell(4, 1), game.cell(5, 1)];
  const previous = { ...boss, phase: 2, ply: 11, gears: new Set(gears) };
  previous.intent = rules.plan(game, previous, board, 2);
  assert.equal(previous.intent.kind, 'reverseGear');
  const result = rules.advance(game, previous, board);
  assert.deepEqual([...result.boss.gears].filter(index => gears.includes(index)), [...gears].reverse());
  assert.equal(rules.gearExit(result.boss, board, gears[1]), gears[0]);
});

test('seven-player chess starts 112 pieces in seven armies and rotates through all seven seats', () => {
  const { MultiChess } = require('../dist/multiplayer');
  const game = new MultiChess(7);
  assert.equal(game.size, 22);
  assert.equal(game.position.board.filter(Boolean).length, 112);
  assert.equal(game.sides.length, 7);
  for (const side of game.sides) {
    assert.equal(game.position.board.filter(unit => unit?.side === side).length, 16);
    assert.equal(game.position.turn, side);
    const move = game.moves().find(option => game.position.board[option.from].kind === 'p');
    assert.ok(move, side + ' can move a pawn');
    assert.ok(game.play(move.from, move.to, move.promotion));
  }
  assert.equal(game.position.turn, 'w');
  assert.ok(game.undo());
  assert.equal(game.position.turn, game.sides.at(-1));
});

test('seven-player boss arenas preserve every army and the complete giant footprint', () => {
  const { MultiChess } = require('../dist/multiplayer');
  for (const id of ['machine', 'otter', 'all']) {
    const game = new MultiChess(7, { boss: id });
    const { board, boss } = game.position;
    assert.equal(board.filter(unit => unit && unit.side !== 'boss').length, 112);
    for (const unit of boss.units ?? [boss]) {
      assert.ok(unit.cells.every(index => board[index]?.id === unit.id));
    }
    if (id === 'otter') assert.equal(boss.cells.length, 25);
    assert.equal(game.status().type, 'active');
  }
});

test('the Glitch Boss fields ten distinct 5×5 hands on a playable board without replacing player pieces', () => {
  const { MultiChess } = require('../dist/multiplayer');
  for (const count of [2, 3, 4, 7]) {
    const game = new MultiChess(count, { boss: 'glitch' });
    const { boss, board } = game.position;
    assert.equal(boss.units.length, 10);
    assert.equal(new Set(boss.units.map(unit => unit.key)).size, 10);
    for (const hand of boss.units) {
      assert.equal(hand.cells.length, 25);
      assert.ok(hand.cells.every(index => index >= 0 && board[index]?.key === hand.key));
    }
    assert.equal(board.filter(unit => unit && unit.side !== 'boss').length, count * 16);
  }
});

test('destroying one hand removes only that 25-square body and the encounter continues', () => {
  const { MultiChess } = require('../dist/multiplayer');
  const game = new MultiChess(2, { boss: 'glitch' });
  const { boss, board } = game.position;
  const hand = boss.units[0];
  const edge = hand.cells[0];
  const from = game.offset(edge, -1, 0);
  board[from] = { side: 'w', kind: 'q' };
  hand.hp = 1;
  assert.equal(game.play(from, edge).bossDefeated, 'glitch');
  assert.equal(game.position.boss.units.filter(unit => unit.hp).length, 9);
  assert.equal(game.position.board.filter(unit => unit?.key === hand.key).length, 0);
  assert.equal(game.position.board.filter(unit => unit?.id === 'glitch').length, 225);
  assert.equal(game.status().type, 'active');
  assert.ok(game.undo());
  assert.equal(game.position.board.filter(unit => unit?.key === hand.key).length, 25);
});

test('the Dark Demon appears with a telegraphed laser, fires on that line and disappears', () => {
  const { MultiChess } = require('../dist/multiplayer');
  const rules = require('../dist/bosses');
  const game = new MultiChess(2, { boss: 'glitch' });
  const { boss, board } = game.position;
  const beat = rules.interval(game, boss);
  const first = rules.advance(game, { ...boss, ply: beat * 5 - 1 }, board).boss;
  assert.ok(first.apparition);
  assert.equal(board[first.apparition.index].id, 'demon');
  const laser = first.intents.find(intent => intent.kind === 'demonLaser');
  assert.ok(laser.cells.length > 0);
  const victim = laser.cells.find(index => !board[index]);
  board[victim] = { side: 'w', kind: 'p' };
  const after = rules.advance(game, { ...first, ply: beat * 6 - 1 }, board);
  assert.ok(after.event.actions.some(action => action.kind === 'demonLaser' && action.strike.has(victim)));
  assert.equal(board[victim], null);
  assert.equal(after.boss.apparition, null);
  assert.ok(!board.some(unit => unit?.id === 'demon'));
});

test('puppet strings force a piece to capture a teammate and a hand burst hits only marked cells', () => {
  const { MultiChess } = require('../dist/multiplayer');
  const rules = require('../dist/bosses');
  const game = new MultiChess(2, { boss: 'glitch' });
  const { boss, board } = game.position;
  const [first, second] = boss.units;
  const from = game.cell(2, 4);
  const to = game.cell(2, 5);
  board[from] = { side: 'w', kind: 'n' };
  board[to] = { side: 'b', kind: 'b' };
  const thread = rules.plan(game, { ...first, spikes: boss.spikes }, board, 0);
  assert.deepEqual(thread.orders[0], { from, to });
  const burstCell = game.cell(2, 10);
  board[burstCell] = { side: 'w', kind: 'p' };
  const blast = rules.plan(game, { ...second, spikes: boss.spikes }, board, 0);
  assert.ok(blast.cells.includes(burstCell));
  const prior = { ...boss, ply: 1, intents: [{ ...thread, key: first.key }, { ...blast, key: second.key }] };
  const result = rules.advance(game, prior, board);
  assert.ok(result.event.actions.some(action => action.displaced?.some(move => move.captured.kind === 'b')));
  assert.equal(board[to].kind, 'n');
  assert.equal(board[burstCell], null);
});

test('the last Devil Hand releases a persistent final Dark Demon and defeating it wins', () => {
  const { MultiChess } = require('../dist/multiplayer');
  const game = new MultiChess(2, { boss: 'glitch' });
  const { boss, board } = game.position;
  const [last, ...defeated] = boss.units;
  for (const hand of defeated) {
    hand.hp = 0;
    for (const cell of hand.cells) board[cell] = null;
  }
  last.hp = 1;
  boss.hp = 1;
  const from = game.offset(last.cells[0], -1, 0);
  board[from] = { side: 'w', kind: 'q' };
  const hit = game.play(from, last.cells[0]);
  assert.equal(hit.bossAction.demonAwakened, true);
  assert.equal(hit.bossAction.realmEffect.shifted, 'fog');
  const demon = game.position.boss.units.find(unit => unit.key === 'final-demon');
  assert.equal(demon.hp, 200);
  assert.equal(demon.cells.length, 25);
  assert.ok(demon.cells.every(cell => game.position.board[cell].key === demon.key));
  assert.equal(game.status().type, 'active');
  assert.ok(game.undo());
  assert.equal(game.position, hit.before);
  assert.ok(!game.position.boss.units.some(unit => unit.key === 'final-demon'));

  game.play(from, last.cells[0]);
  const target = game.position.boss.units.find(unit => unit.key === demon.key);
  const attacker = game.offset(target.index, 3, 0);
  game.position.board[attacker] = { side: game.position.turn, kind: 'q' };
  target.hp = 8;
  assert.equal(game.play(attacker, game.offset(target.index, 2, 0)).bossDefeated, 'demon');
  assert.equal(game.status().type, 'boss-win');
  assert.equal(game.position.boss.units.filter(unit => unit.key === demon.key).length, 1);
});

test('the final Dark Demon warns and fires its laser without leaving the board', () => {
  const { MultiChess } = require('../dist/multiplayer');
  const rules = require('../dist/bosses');
  const game = new MultiChess(2, { boss: 'glitch' });
  const { boss, board } = game.position;
  for (const hand of boss.units) {
    hand.hp = 0;
    for (const cell of hand.cells) board[cell] = null;
  }
  boss.hp = 0;
  const awakened = rules.advance(game, boss, board);
  assert.ok(awakened.event?.demonAwakened);
  const beat = rules.interval(game, awakened.boss);
  const warning = rules.advance(game, { ...awakened.boss, ply: beat * 3 - 1 }, board).boss;
  const beam = warning.intents.find(intent => intent.key === 'final-demon');
  assert.ok(beam.cells.length > 0);
  const result = rules.advance(game, { ...warning, ply: beat * 4 - 1 }, board);
  assert.ok(result.event.actions.some(action => action.kind === 'demonLaser'));
  assert.ok(result.boss.units.find(unit => unit.key === 'final-demon').hp > 0);
  assert.ok(board.some(unit => unit?.key === 'final-demon'));
});

test('the final demon moves its entire body on ordinary turns without covering occupied cells', () => {
  const { MultiChess } = require('../dist/multiplayer');
  const rules = require('../dist/bosses');
  const game = new MultiChess(4, { boss: 'glitch' });
  const { boss, board } = game.position;
  for (const hand of boss.units) {
    hand.hp = 0;
    for (const cell of hand.cells) board[cell] = null;
  }
  boss.hp = 0;
  const first = rules.advance(game, boss, board).boss;
  const demon = first.units.find(unit => unit.key === 'final-demon');
  const next = rules.advance(game, first, board);
  const after = next.boss.units.find(unit => unit.key === demon.key);
  assert.deepEqual(next.event.demonMove, { from: demon.index, to: after.index });
  assert.notEqual(after.index, demon.index);
  assert.ok(after.cells.every(index => board[index]?.key === demon.key));
  assert.equal(board.filter(unit => unit?.key === demon.key).length, 25);
  assert.ok(demon.cells.filter(index => !after.cells.includes(index)).every(index => !board[index]));
});

test('final demon skills add a shield and minions beyond its laser', () => {
  const { MultiChess } = require('../dist/multiplayer');
  const rules = require('../dist/bosses');
  const game = new MultiChess(2, { boss: 'glitch' });
  const { boss, board } = game.position;
  for (const hand of boss.units) {
    hand.hp = 0;
    for (const cell of hand.cells) board[cell] = null;
  }
  boss.hp = 0;
  const awakened = rules.advance(game, boss, board).boss;
  const demon = awakened.units.find(unit => unit.key === 'final-demon');
  const cast = (state, cycle) => {
    const fighter = state.units.find(unit => unit.key === demon.key);
    const intent = rules.plan(game, fighter, board, cycle);
    return rules.advance(game, { ...state, ply: 5, intents: [{ ...intent, key: demon.key }] }, board);
  };
  const guarded = cast(awakened, 4);
  assert.equal(guarded.event.actions[0].kind, 'demonGuard');
  assert.equal(guarded.boss.units.find(unit => unit.key === demon.key).shield, 16);
  const summoned = cast(guarded.boss, 5);
  assert.equal(summoned.event.actions[0].kind, 'demonSummon');
  assert.ok(summoned.event.actions[0].spawned.length);
});

test('Dark Demon board transformations cycle through every selectable game mode', () => {
  const Dimensions = require('../dist/dimensions');
  const { MultiChess } = require('../dist/multiplayer');
  const game = new MultiChess(2, { boss: 'glitch' });
  const board = game.position.board;
  let state = game.position.boss;
  const visited = new Set();
  for (let i = 0; i < Dimensions.ids.length; i++) {
    state = { ...state, realm: Dimensions.next(game, state, board, state.ply) };
    visited.add(state.realm.id);
  }
  assert.deepEqual([...visited].sort(), ['classic', 'fog', 'walls', 'mines', 'billiards', 'killer', 'spiders', 'portals',
    'reinforcements', 'pvp', 'crafting', 'holes', 'scp', 'chaos', 'boss', 'siege'].sort());
  assert.equal(Dimensions.next(game, state, board, state.ply).id, Dimensions.ids[0]);
});

test('SCP minions use distinct powers and can be captured by chess pieces', () => {
  const Dimensions = require('../dist/dimensions');
  const { MultiChess } = require('../dist/multiplayer');
  const game = new MultiChess(2, { boss: 'glitch' });
  const board = game.position.board;
  const boss = game.position.boss;
  const a = game.cell(11, 10), b = game.cell(11, 15), piece = game.cell(10, 15), from = game.cell(10, 10);
  Dimensions.summon(boss, board, [a, b]);
  assert.deepEqual([board[a].scp, board[b].scp], ['096', '173']);
  board[piece] = { side: 'b', kind: 'n' };
  Dimensions.minions(game, boss, board);
  assert.ok(boss.frozen.has(piece));
  board[from] = { side: 'w', kind: 'r' };
  assert.equal(game.play(from, a).captured.kind, 'scp-minion');
  assert.equal(game.position.board[a].kind, 'r');
});

test('transformed PvP resolves a duel and transformed crafting fuses allied pieces', () => {
  const Dimensions = require('../dist/dimensions');
  const { MultiChess } = require('../dist/multiplayer');
  const game = new MultiChess(2, { boss: 'glitch' });
  const { boss, board } = game.position;
  const from = game.cell(9, 9), target = game.cell(9, 10);
  board[from] = { side: 'w', kind: 'r' };
  board[target] = { side: 'boss', kind: 'soldier' };
  let i = Dimensions.ids.indexOf('pvp');
  boss.realm = Dimensions.next(game, { ...boss, realm: { order: i - 1 } }, board, 1);
  assert.equal(game.requiresDuel(from, target), true);
  assert.equal(game.play(from, target), null);
  assert.equal(game.play(from, target, undefined, 'attacker').realmDuel, 'attacker');
  game.undo();

  i = Dimensions.ids.indexOf('crafting');
  boss.realm = Dimensions.next(game, { ...boss, realm: { order: i - 1 } }, board, 1);
  board[target] = { side: 'w', kind: 'n' };
  assert.equal(game.fusion(from, target).id, 'rn');
  assert.ok(game.play(from, target));
  assert.equal(game.position.board[target].recipe.id, 'rn');
});

test('dimensional portals move pieces and holes intercept a sliding piece', () => {
  const Dimensions = require('../dist/dimensions');
  const { MultiChess } = require('../dist/multiplayer');
  const game = new MultiChess(2, { boss: 'glitch' });
  const { boss, board } = game.position;
  const from = game.cell(9, 9), entry = game.cell(9, 10), exit = game.cell(9, 14);
  board[from] = { side: 'w', kind: 'r' };
  let i = Dimensions.ids.indexOf('portals');
  boss.realm = { ...Dimensions.next(game, { ...boss, realm: { order: i - 1 } }, board, 1), portals: [entry, exit] };
  const traversed = game.play(from, entry);
  assert.deepEqual(traversed.realmMove.portal, { from: entry, to: exit });
  assert.equal(game.position.board[exit].kind, 'r');
  game.undo();

  i = Dimensions.ids.indexOf('holes');
  boss.realm = { ...Dimensions.next(game, { ...boss, realm: { order: i - 1 } }, board, 1), holes: new Set([entry]) };
  assert.equal(game.play(from, exit).realmFall, entry);
  assert.equal(game.position.board[exit], null);
});

test('every special mode starts and advances a match with three, four or seven competing teams', () => {
  const { MultiChess } = require('../dist/multiplayer');
  const Dimensions = require('../dist/dimensions');
  for (const count of [3, 4, 7]) for (const mode of Dimensions.ids) {
    const game = new MultiChess(count, { mode, scp: '001', boss: mode === 'boss' ? 'golem' : mode === 'siege' ? 'all' : null });
    assert.equal(game.position.alive.length, count);
    if (!['classic', 'boss', 'siege'].includes(mode)) assert.equal(game.position.arena.realm.id, mode);
    const option = game.choose();
    assert.ok(game.play(option.from, option.to, option.promotion, 'attacker'), count + ' ' + mode);
    assert.ok(game.undo());
    assert.equal(game.position.turn, 'w');
  }
});

test('multiplayer PvP requires a duel between human teams and only removes the loser', () => {
  const { MultiChess } = require('../dist/multiplayer');
  const game = new MultiChess(3, { mode: 'pvp' });
  const from = game.cell(5, 5), to = game.cell(5, 7);
  game.position.board[from] = { side: 'w', kind: 'r' };
  game.position.board[to] = { side: 'r', kind: 'b' };
  assert.ok(game.requiresDuel(from, to));
  assert.equal(game.play(from, to), null);
  assert.equal(game.play(from, to, undefined, 'defender').realmDuel, 'defender');
  assert.equal(game.position.board[from], null);
  assert.equal(game.position.board[to].side, 'r');
});

test('multiplayer SCP selections really cast the chosen effect on the wider board', () => {
  const { MultiChess } = require('../dist/multiplayer');
  const game = new MultiChess(7, { mode: 'scp', scp: '096' });
  const { board, arena } = game.position;
  const target = arena.realm.scp.index;
  assert.equal(game.name(target).slice(1), '4');
  const from = game.offset(target, -2, 0);
  board[from] = { side: 'g', kind: 'r' };
  const move = game.moves().find(candidate => candidate.from !== from);
  const result = game.play(move.from, move.to, move.promotion);
  assert.equal(result.bossAction.realmEffect.scp.id, '096');
  assert.equal(game.position.board[from], null);
  assert.equal(game.position.alive.length, 7);
});

test('seven-player crafting creates a durable piece with a usable stone-wall power', () => {
  const { MultiChess } = require('../dist/multiplayer');
  const game = new MultiChess(7, { mode: 'crafting' });
  const from = game.cell(9, 9), to = game.cell(9, 10), rock = game.cell(8, 10);
  game.position.board[from] = { side: 'g', kind: 'n' };
  game.position.board[to] = { side: 'g', kind: 'r' };
  game.position.turn = 'g';
  assert.ok(game.play(from, to));
  const piece = game.position.board[to];
  assert.equal(piece.recipe.id, 'nr');
  assert.equal(piece.craftHp, piece.recipe.hp);
  game.position.turn = 'g';
  assert.ok(game.powerOptions(to).includes(rock));
  assert.equal(game.power(to, rock).power.kind, 'rock');
  assert.ok(game.position.arena.spikes.has(rock));
  assert.equal(game.position.board[to].usedPower, true);
});
