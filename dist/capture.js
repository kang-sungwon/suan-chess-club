'use strict';

const ChessCapture = (() => {
  const tiers = [
    { name: '일반', weight: 55, chance: .68, speed: .8, range: 19, color: '#a9d6aa' },
    { name: '희귀', weight: 28, chance: .53, speed: 1.15, range: 31, color: '#9cdafa' },
    { name: '영웅', weight: 13, chance: .40, speed: 1.55, range: 47, color: '#e3affe' },
    { name: '전설', weight: 4, chance: .29, speed: 1.9, range: 62, color: '#ffce74' },
  ];
  const straight = distance => [[0, distance], [0, -distance], [distance, 0], [-distance, 0]];
  const diagonal = distance => [[distance, distance], [-distance, distance], [distance, -distance], [-distance, -distance]];
  const leap = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  const skills = [
    ['두 칸 도약', '가로나 세로로 두 칸', straight(2)],
    ['한 칸 밀기', '가로나 세로로 한 칸', straight(1)],
    ['비스듬히 걷기', '대각선으로 한 칸', diagonal(1)],
    ['날개 도약', '대각선으로 두 칸', diagonal(2)],
    ['질주', '가로나 세로로 세 칸', straight(3)],
    ['ㄱ자 도약', '나이트처럼 ㄱ자로', leap],
    ['번개 발걸음', '가로·세로 세 칸 또는 대각선 두 칸', [...straight(3), ...diagonal(2)]],
    ['별빛 비행', '대각선으로 세 칸', diagonal(3)],
  ];
  const groups = [
    [
      ['rabbit', '숲토끼', '🐇'], ['turtle', '이끼거북', '🐢'], ['cat', '들고양이', '🐈'], ['dog', '들강아지', '🐕'],
      ['hamster', '햄스터', '🐹'], ['guinea-pig', '기니피그', '🐹'], ['mouse', '들쥐', '🐁'], ['rat', '시궁쥐', '🐀'],
      ['squirrel', '다람쥐', '🐿️'], ['hedgehog', '고슴도치', '🦔'], ['raccoon', '라쿤', '🦝'], ['duck', '청둥오리', '🦆'],
      ['chicken', '암탉', '🐔'], ['rooster', '수탉', '🐓'], ['pigeon', '비둘기', '🕊️'], ['sparrow', '참새', '🐦'],
      ['frog', '청개구리', '🐸'], ['toad', '두꺼비', '🐸'], ['snail', '달팽이', '🐌'], ['beetle', '장수풍뎅이', '🪲'],
      ['grasshopper', '메뚜기', '🦗'], ['ant', '개미', '🐜'], ['bee', '꿀벌', '🐝'], ['butterfly', '호랑나비', '🦋'],
      ['goldfish', '금붕어', '🐠'],
    ],
    [
      ['fox', '황혼여우', '🦊'], ['owl', '달빛부엉이', '🦉'], ['otter', '강수달', '🦦'], ['badger', '오소리', '🦡'],
      ['beaver', '비버', '🦫'], ['skunk', '스컹크', '🦨'], ['ferret', '페럿', '🦦'], ['bat', '박쥐', '🦇'],
      ['deer', '꽃사슴', '🦌'], ['goat', '산염소', '🐐'], ['sheep', '큰뿔양', '🐏'], ['alpaca', '알파카', '🦙'],
      ['donkey', '당나귀', '🫏'], ['horse', '야생마', '🐎'], ['zebra', '얼룩말', '🦓'], ['peacock', '공작', '🦚'],
      ['parrot', '앵무새', '🦜'], ['flamingo', '홍학', '🦩'], ['penguin', '아델리펭귄', '🐧'], ['seagull', '갈매기', '🐦'],
      ['mantis', '사마귀', '🦗'], ['dragonfly', '왕잠자리', '🪰'], ['lobster', '바닷가재', '🦞'], ['jellyfish', '보름달해파리', '🪼'],
      ['heron', '왜가리', '🐦'],
    ],
    [
      ['wolf', '서리늑대', '🐺'], ['bear', '바위곰', '🐻'], ['lynx', '스라소니', '🐈'], ['puma', '퓨마', '🐆'],
      ['jaguar', '재규어', '🐆'], ['leopard', '표범', '🐆'], ['cheetah', '치타', '🐆'], ['hyena', '하이에나', '🐕'],
      ['boar', '멧돼지', '🐗'], ['moose', '말코손바닥사슴', '🫎'], ['bison', '들소', '🦬'], ['buffalo', '물소', '🐃'],
      ['muskox', '사향소', '🐂'], ['kangaroo', '캥거루', '🦘'], ['koala', '코알라', '🐨'], ['sloth', '나무늘보', '🦥'],
      ['orangutan', '오랑우탄', '🦧'], ['gorilla', '고릴라', '🦍'], ['crocodile', '악어', '🐊'], ['iguana', '이구아나', '🦎'],
      ['chameleon', '카멜레온', '🦎'], ['armadillo', '아르마딜로', '🦔'], ['anteater', '큰개미핥기', '🐾'],
      ['stingray', '노랑가오리', '🐟'], ['octopus', '대왕문어', '🐙'],
    ],
    [
      ['tiger', '번개호랑이', '🐯'], ['dragon', '별빛용', '🐲'], ['lion', '황금사자', '🦁'], ['polar-bear', '북극곰', '🐻‍❄️'],
      ['panda', '자이언트판다', '🐼'], ['rhino', '흰코뿔소', '🦏'], ['elephant', '코끼리', '🐘'], ['hippo', '하마', '🦛'],
      ['giraffe', '기린', '🦒'], ['camel', '쌍봉낙타', '🐫'], ['komodo', '코모도왕도마뱀', '🦎'], ['python', '비단뱀', '🐍'],
      ['cobra', '킹코브라', '🐍'], ['anaconda', '아나콘다', '🐍'], ['orca', '범고래', '🐋'], ['blue-whale', '대왕고래', '🐋'],
      ['humpback-whale', '혹등고래', '🐳'], ['shark', '백상아리', '🦈'], ['hammerhead', '귀상어', '🦈'], ['narwhal', '일각고래', '🐋'],
      ['dolphin', '돌고래', '🐬'], ['giant-squid', '대왕오징어', '🦑'], ['eagle', '검독수리', '🦅'],
      ['condor', '안데스콘도르', '🦅'], ['albatross', '신천옹', '🪽'],
    ],
  ];
  const animals = Object.fromEntries(groups.flatMap((group, tier) => group.map(([id, name, icon], index) => {
    const { name: rarity, ...stats } = tiers[tier];
    const [skill, detail, offsets] = skills[(tier * 2 + index) % skills.length];
    return [id, { ...stats, id, name, icon, tier, rarity, skill, detail, offsets, cooldown: tier + 2 }];
  })));
  const errors = [
    { id: 'error-mirror', name: '역상 유령', icon: '◈', color: '#f7a5f4', chance: .24, speed: 2.3, range: 69, motion: 'mirror' },
    { id: 'error-static', name: '정전 망령', icon: '✷', color: '#8affeb', chance: .21, speed: 2.8, range: 75, motion: 'static' },
  ].map(profile => ({ ...profile, rarity: '에러', error: true, tier: 4, skill: profile.motion === 'mirror' ? '역상 도약' : '정전 도약',
    detail: profile.motion === 'mirror' ? '가로·세로 두 칸 또는 대각선 두 칸' : '가로·세로 한 칸 또는 ㄱ자로',
    offsets: profile.motion === 'mirror' ? [...straight(2), ...diagonal(2)] : [...straight(1), ...leap], cooldown: 5 }));
  for (const error of errors) animals[error.id] = error;

  const create = (random = Math.random) => ({
    ply: 0, wild: null, pending: null, result: null, companions: {}, seenErrors: [], nextError: 4 + Math.floor(random() * 7),
  });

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
    const options = groups[tier];
    return options[Math.floor(random() * options.length)][0];
  }

  function follow(position, move, side, availableMoves, size, random) {
    const state = position.capture;
    const wild = state.wild;
    if (wild?.index === move.to) {
      const animal = { id: wild.id, side };
      return { state: { ...state, wild: null, pending: animal, result: null }, animal };
    }
    const errorDue = state.nextError !== null && state.ply >= state.nextError;
    if (!errorDue && wild && state.ply - wild.since < 4) return { state };
    const center = (size - 1) / 2;
    const distance = index => Math.abs(index % size - center) + Math.abs(Math.floor(index / size) - center);
    const targets = availableMoves().filter(option => !position.board[option.to] && option.capturedAt === undefined);
    targets.sort((a, b) => distance(a.to) - distance(b.to));
    if (!targets.length) return { state };
    const appearance = { index: targets[0].to, since: state.ply };
    if (errorDue) {
      const unseen = errors.filter(error => !state.seenErrors.includes(error.id));
      const { id } = unseen[Math.floor(random() * unseen.length)];
      const seenErrors = [...state.seenErrors, id];
      const nextError = unseen.length > 1 ? state.ply + 5 + Math.floor(random() * 7) : null;
      return { state: { ...state, wild: { ...appearance, id }, seenErrors, nextError } };
    }
    const id = wild && !animals[wild.id].error ? wild.id : drawAnimal(state.ply, random);
    return { state: { ...state, wild: { ...appearance, id } } };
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

  function key({ wild, companions, seenErrors, nextError, ply }) {
    const teams = Object.entries(companions).sort(([a], [b]) => a.localeCompare(b));
    return JSON.stringify([wild?.id, wild?.index, seenErrors, nextError === null ? null : nextError - ply, teams.map(([side, roster]) => [
      side, roster.map(({ id, cooldown }) => id + ':' + cooldown).sort(),
    ])]);
  }

  return { animals, tiers, create, advance, follow, settle, moves, key };
})();

if (typeof module !== 'undefined') module.exports = ChessCapture;
