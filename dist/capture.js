'use strict';

const ChessCapture = (() => {
  const tiers = [
    { name: '일반', weight: 55, hp: 112, damage: 23, warning: 1100, counter: 950, waves: [2, 2], color: '#a9d6aa' },
    { name: '희귀', weight: 28, hp: 165, damage: 29, warning: 940, counter: 810, waves: [2, 3], color: '#9cdafa' },
    { name: '영웅', weight: 13, hp: 225, damage: 35, warning: 840, counter: 720, waves: [3, 3], color: '#e3affe' },
    { name: '전설', weight: 4, hp: 295, damage: 42, warning: 780, counter: 610, waves: [3, 4], color: '#ffce74' },
  ];
  const straight = distance => [[0, distance], [0, -distance], [distance, 0], [-distance, 0]];
  const diagonal = distance => [[distance, distance], [-distance, distance], [distance, -distance], [-distance, -distance]];
  const leap = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  const animals = Object.fromEntries([
    ['rabbit', '숲토끼', '🐇', 0, '토끼 도약', '가로나 세로로 두 칸', straight(2)],
    ['turtle', '이끼거북', '🐢', 0, '등딱지 밀기', '가로나 세로로 한 칸', straight(1)],
    ['fox', '황혼여우', '🦊', 1, '여우 걸음', '대각선으로 한 칸', diagonal(1)],
    ['owl', '달빛부엉이', '🦉', 1, '날개 도약', '대각선으로 두 칸', diagonal(2)],
    ['wolf', '서리늑대', '🐺', 2, '서리 질주', '가로나 세로로 세 칸', straight(3)],
    ['bear', '바위곰', '🐻', 2, '곰의 도약', '나이트처럼 ㄱ자로 이동', leap],
    ['tiger', '번개호랑이', '🐯', 3, '번개 발걸음', '가로·세로 세 칸 또는 대각선 두 칸', [...straight(3), ...diagonal(2)]],
    ['dragon', '별빛용', '🐲', 3, '별빛 비행', '대각선으로 세 칸', diagonal(3)],
  ].map(([id, name, icon, tier, skill, detail, offsets]) => {
    const { name: rarity, ...stats } = tiers[tier];
    return [id, { ...stats, id, name, icon, tier, rarity, skill, detail, offsets, cooldown: tier + 2 }];
  }));
  const create = () => ({ ply: 0, wild: null, pending: null, result: null, companions: {} });

  function advance(state, side, used) {
    const roster = state.companions[side];
    if (!roster?.length) return { ...state, ply: state.ply + 1 };
    const companions = roster.map(({ id, cooldown }) => ({
      id, cooldown: id === used ? animals[id].cooldown : Math.max(0, cooldown - 1),
    }));
    return { ...state, ply: state.ply + 1, companions: { ...state.companions, [side]: companions } };
  }

  function drawAnimal(ply, random) {
    let roll = random() * 100;
    const tier = ply === 1 ? 0 : tiers.findIndex(({ weight }) => (roll -= weight) < 0);
    const options = Object.values(animals).filter(animal => animal.tier === tier);
    return options[Math.floor(random() * options.length)].id;
  }

  function follow(position, move, side, availableMoves, size, random) {
    const state = position.capture;
    const wild = state.wild;
    if (wild?.index === move.to) {
      const animal = { id: wild.id, side };
      return { state: { ...state, wild: null, pending: animal, result: null }, animal };
    }
    if (wild && state.ply - wild.since < 4) return { state };
    const center = (size - 1) / 2;
    const distance = index => Math.abs(index % size - center) + Math.abs(Math.floor(index / size) - center);
    const targets = availableMoves().filter(option => !position.board[option.to] && option.capturedAt === undefined);
    targets.sort((a, b) => distance(a.to) - distance(b.to));
    if (!targets.length) return { state };
    const next = { id: wild?.id ?? drawAnimal(state.ply, random), index: targets[0].to, since: state.ply };
    return { state: { ...state, wild: next } };
  }

  function settle(state, outcome) {
    if (!state?.pending || !['won', 'lost', 'left'].includes(outcome)) return null;
    const { side, id } = state.pending;
    const owned = state.companions[side] ?? [];
    const roster = owned.filter(companion => companion.id !== id);
    const companions = outcome === 'won'
      ? { ...state.companions, [side]: [...roster, { id, cooldown: 0 }] }
      : state.companions;
    return { ...state, companions, pending: null, result: { side, id, outcome } };
  }

  function moves(position, onlyFrom, { sideOf, kindOf, offset, canLand }) {
    const { board, turn, capture } = position;
    const ready = capture?.companions[turn]?.filter(entry => !entry.cooldown);
    if (!ready?.length) return [];
    const options = [];
    for (const from of onlyFrom === undefined ? board.keys() : [onlyFrom]) {
      const unit = board[from];
      if (!unit || sideOf(unit) !== turn || kindOf(unit) === 'k') continue;
      for (const { id } of ready) {
        for (const [dy, dx] of animals[id].offsets) {
          const to = offset(from, dy, dx);
          if (to !== -1 && !board[to] && canLand(unit, to)) options.push({ from, to, companion: id });
        }
      }
    }
    return options;
  }

  function key({ wild, companions }) {
    const teams = Object.entries(companions).sort(([a], [b]) => a.localeCompare(b));
    return JSON.stringify([wild?.id, wild?.index, teams.map(([side, roster]) => [
      side, roster.map(({ id, cooldown }) => id + ':' + cooldown).sort(),
    ])]);
  }

  return { animals, tiers, create, advance, follow, settle, moves, key };
})();

if (typeof module !== 'undefined') module.exports = ChessCapture;
