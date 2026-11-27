'use strict';

const { Chess, colorOf, legalMoves, legalFusions, legalPowers, craftHp, holeFalls, name, opposite } = ChessRules;
const get = id => document.getElementById(id);
const board = get('board');
const boardFrame = board.closest('.board-frame');
const zoomOut = get('board-zoom-out');
const zoomReset = get('board-zoom-reset');
const zoomIn = get('board-zoom-in');
const defaultZoom = 100;
const maxZoom = 200;
const zoomStep = 25;
let boardZoom = defaultZoom;
const squareAt = index => board.querySelector('[data-index="' + index + '"]');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const modePicker = get('game-mode');
const opponentPicker = get('opponent');
const playerPicker = get('player-count');
const matchSettings = get('match-settings');
const applyMatchSettings = get('apply-match-settings');
const bossPicker = get('boss-kind');
const modeNotice = get('mode-notice');
const scpPicker = get('scp-kind');
const undo = get('undo');
const spectatorToggle = get('spectator-toggle');
const spectatorStep = get('spectator-step');
const promotionDialog = get('promotion-dialog');
const restartDialog = get('restart-dialog');
const recipeDialog = get('recipe-dialog');
const recipePicker = get('recipe-first');
const powerButton = get('craft-power');
const pieceInfo = {
  k: ['♚', '킹'],
  q: ['♛', '퀸'],
  r: ['♜', '룩'],
  b: ['♝', '비숍'],
  n: ['♞', '나이트'],
  p: ['♟', '폰'],
  x: ['✦', '제작 기물'],
};
const drawReasons = {
  stalemate: '스테일메이트',
  material: '체크메이트에 필요한 기물 부족',
  fifty: '50수 규칙',
  repetition: '같은 포지션 3회 반복',
  'scp-draw': '두 킹이 동시에 SCP의 영향을 받았어요.',
};
const colorName = color => ({ w: '백', b: '흑', r: '적', u: '청', g: '초록', y: '노랑', v: '보라' })[color];
const colorClass = color => ({ w: 'white', b: 'black', r: 'red', u: 'blue', g: 'green', y: 'yellow', v: 'purple' })[color];
const startDuel = ChessDuels.connect(get('duel-dialog'), { pieceNode, describe, colorOf });

let game = new Chess();
let mode = 'classic';
let scpChoice = '096';
let opponent = 'local';
let playerCount = 2;
let bossChoice = 'golem';
let pendingGame;
let computerTimer;
let spectatorPaused = false;
let perspective = 'w';
let selection = null;
let usingPower = false;
let focusedSquare = 52;
let pendingPromotion = null;
let boardEncounter = null;
let selectedCompanion;
const openDogArena = ChessDog.connect(get('dog-dialog'), { reducedMotion, onClose: closeBoardEncounter });
const openCaptureBall = ChessCaptureBall.connect(get('throw-dialog'), closeBoardEncounter);

const isParty = () => game instanceof ChessMultiplayer.MultiChess;
const hasFog = () => mode === 'fog' || mode === 'chaos';
const hasScp = () => mode === 'scp' || mode === 'chaos';

const watching = () => opponent === 'spectate';
const isComputer = side => ChessComputer.controlsSide(opponent, side);

function computerTurn() {
  return isComputer(game.position.turn);
}

function fogCovers(index) {
  return hasFog() && index >= 24 && index < 40;
}

function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

function pieceNode(piece, color = colorOf(piece), recipe = null) {
  const icon = element('span', 'piece ' + colorClass(color));
  if (recipe) {
    icon.classList.add('crafted-piece');
    icon.append(ChessCraftArt.create(recipe, color));
  } else {
    icon.textContent = pieceInfo[piece.toLowerCase()][0];
  }
  icon.setAttribute('aria-hidden', 'true');
  return icon;
}

function describe(piece, recipe = null) {
  return colorName(colorOf(piece)) + ' ' + (recipe?.name ?? pieceInfo[piece.toLowerCase()][1]);
}

function configureScpPortrait(node, id) {
  const index = ChessScp.ids.indexOf(id);
  node.style.backgroundPosition = (index % 4) * 100 / 3 + '% ' + Math.floor(index / 4) * 50 + '%';
}

function updateScpPanel() {
  const preview = get('scp-preview');
  configureScpPortrait(preview, scpChoice);
  preview.setAttribute('role', 'img');
  preview.setAttribute('aria-label', 'SCP-' + scpChoice + ' 실사풍 삽화');
  get('scp-source').href = 'https://scp-wiki.wikidot.com/' + (scpChoice === '001' ? 'tuftos-proposal' : 'scp-' + scpChoice);
  updateText('scp-description', ChessScp.catalog[scpChoice].description);
}

function partyLabel(side) {
  return colorName(side) + (isComputer(side) ? ' AI' : '');
}

function renderParty() {
  const { size, position, history } = game;
  const { boss } = position;
  const wild = position.capture?.wild;
  const bossProfile = boss && ChessMultiplayer.bosses[boss.id];
  const field = boss ?? position.arena;
  const realm = field?.realm;
  const finalDemon = boss?.units?.find(unit => unit.key === 'final-demon');
  const gearNumbers = new Map([...(boss?.gears ?? [])].map((index, order) => [index, order + 1]));
  const marks = new Map();
  const intents = boss?.intents ?? (boss?.intent ? [boss.intent] : []);
  for (const intent of intents) {
    for (const index of intent.cells) {
      if (!marks.get(index)?.lethal) marks.set(index, intent);
    }
  }
  const bossUnits = new Map(ChessBosses.unitsOnBoard(boss)
    .filter(unit => unit.hp).flatMap(unit => unit.cells.map(index => [index, unit])));
  const status = game.status();
  renderSpectatorControls(status);
  const active = status.type === 'active';
  const options = new Set(active && selection !== null && !usingPower
    ? game.moves(selection).filter(move => move.companion === selectedCompanion).map(move => move.to) : []);
  const powers = new Set(active && usingPower ? game.powerOptions(selection) : []);
  const last = history.at(-1);
  const strikes = new Map();
  const action = last?.bossAction;
  for (const attack of action?.actions ?? (action ? [action] : [])) {
    for (const index of attack.strike ?? []) strikes.set(index, attack.kind);
  }
  const wasFocused = board.contains(document.activeElement);
  const cells = document.createDocumentFragment();
  board.classList.add('party-board');
  board.classList.toggle('seven-player-board', game.sides.length === 7);
  board.classList.toggle('siege-board', Boolean(boss?.units));
  board.classList.toggle('glitch-board', size === 26);
  board.classList.toggle('final-demon-board', Boolean(finalDemon?.hp));
  board.classList.remove('fog-board');
  board.style.setProperty('--columns', size);

  for (let visual = 0; visual < size ** 2; visual++) {
    const index = perspective === 'w' ? visual : size ** 2 - 1 - visual;
    const y = Math.floor(index / size);
    const x = index % size;
    if (game.cell(y, x) === -1) {
      const corner = element('span', 'party-corner');
      corner.setAttribute('aria-hidden', 'true');
      cells.append(corner);
      continue;
    }
    const unit = position.board[index];
    const coordinate = game.name(index);
    const dogHere = index === last?.dogSquare;
    const animal = wild?.index === index ? ChessCapture.animals[wild.id] : null;
    const bossHere = bossUnits.get(index);
    const soldier = unit?.kind === 'soldier';
    const scpMinion = unit?.kind === 'scp-minion';
    const spider = unit?.kind === 'realm-spider';
    const warning = realm?.warning.has(index);
    const wall = realm?.rocks.has(index);
    const pit = realm?.holes.has(index);
    const portal = realm?.portals.includes(index);
    const ball = realm?.balls.findIndex(item => item.index === index) ?? -1;
    const fusion = unit?.side === position.turn && active && !usingPower && game.fusion(selection, index);
    const spike = field?.spikes.has(index);
    const frozen = field?.frozen.has(index);
    const scp = realm?.scp;
    const scpHere = scp?.index === index;
    const concealed = ChessDimensions.fog(game, realm, index) && !bossHere && !scpMinion && !scpHere;
    const scpSpill = !scpHere && scp?.blocked.has(index);
    const scpDanger = scp?.danger?.includes(index);
    const scpCast = last?.bossAction?.realmEffect?.scp?.cells.includes(index);
    const gearNumber = gearNumbers.get(index);
    const gearExit = gearNumber ? ChessBosses.gearExit(boss, position.board, index, options.has(index) ? selection : -1) : -1;
    const marked = marks.get(index);
    const danger = boss?.danger.has(index);
    const tile = element('button', 'square');
    tile.type = 'button';
    tile.dataset.index = index;
    tile.dataset.square = coordinate;
    tile.tabIndex = index === focusedSquare ? 0 : -1;
    tile.classList.toggle('dark', (x + y) % 2 === 1);
    tile.classList.toggle('selected', index === selection);
    tile.classList.toggle('last', last?.from === index || last?.to === index);
    tile.classList.toggle('reachable', options.has(index));
    tile.classList.toggle('capture', options.has(index) && Boolean(unit || dogHere || animal));
    tile.classList.toggle('boss-square', Boolean(bossHere));
    tile.classList.toggle('boss-giant', Boolean(bossHere && bossHere.cells.length > 1));
    tile.classList.toggle('devil-hand-tile', bossHere?.id === 'glitch');
    tile.classList.toggle('dark-demon-tile', bossHere?.id === 'demon');
    tile.classList.toggle('final-demon-tile', bossHere?.key === 'final-demon');
    tile.classList.toggle('boss-hit-cell', last?.bossDamage !== undefined && last.to === index);
    tile.classList.toggle('boss-threat', Boolean(danger));
    tile.classList.toggle('boss-marked', Boolean(marked));
    tile.classList.toggle('boss-struck', strikes.has(index));
    tile.classList.toggle('boss-frozen', Boolean(frozen));
    tile.classList.toggle('realm-fog', Boolean(concealed));
    tile.classList.toggle('fusion-target', Boolean(fusion));
    tile.classList.toggle('power-target', powers.has(index));
    tile.classList.toggle('scp-square', Boolean(scpHere));
    tile.classList.toggle('scp-danger', Boolean(scpDanger));
    tile.classList.toggle('scp-affected', Boolean(scpCast));
    tile.classList.toggle('realm-mined', last?.realmMove?.mine === index);
    tile.classList.toggle('rock-warning', Boolean(warning));
    tile.classList.toggle('realm-wall', Boolean(wall));
    tile.classList.toggle('boss-gear-tile', Boolean(gearNumber));
    tile.classList.toggle('boss-warp-entry', last?.gearWarp?.from === index);
    tile.classList.toggle('boss-warp-exit', last?.gearWarp?.to === index);
    if (marked) tile.dataset.bossSkill = marked.kind;
    if (strikes.has(index)) tile.dataset.bossStrike = strikes.get(index);
    tile.setAttribute('aria-label', [
      coordinate,
      dogHere && '작은 강아지',
      animal && animal.rarity + ' ' + animal.name,
      bossHere ? ChessBosses.bossLabel(bossHere) + ' · HP ' + bossHere.hp + ' · ' + bossHere.phase + '페이즈'
        : concealed ? '안개 속'
          : scpMinion ? 'SCP-' + unit.scp + ' 미니언 · ' + ChessDimensions.scpNotes[unit.scp]
            : spider ? '거미' : soldier ? '보스 군사' : unit && colorName(unit.side) + ' ' + (unit.recipe?.name ?? pieceInfo[unit.kind][1]),
      scpHere && 'SCP-' + scp.id,
      scpSpill && 'SCP 웅덩이',
      scpDanger && 'SCP 공격 예정',
      powers.has(index) && '능력 대상',
      unit?.recipe && !concealed && 'HP ' + unit.craftHp + '/' + unit.recipe.hp,
      wall && '돌벽',
      warning && '낙석 예고',
      pit && '죽음 구멍',
      portal && '포털',
      fusion && '합성 가능',
      spike && '가시 장벽으로 이동 불가',
      frozen && '움직일 수 없는 기물',
      gearNumber && '기어 ' + gearNumber + (gearExit !== -1 ? ' · ' + game.name(gearExit) + '로 순간이동' : ' · 연결 대기'),
      marked && marked.label + ' 예고',
      options.has(index) && (bossHere ? '보스 공격 가능' : dogHere ? '강아지 잡기 가능' : soldier ? '군사 잡기 가능' : '이동 가능'),
    ].filter(Boolean).join(' '));
    if (dogHere) appendDog(tile);
    if (animal) appendAnimal(tile, animal);
    if (unit?.side === position.turn && !frozen && active && !computerTurn()) tile.setAttribute('aria-pressed', String(index === selection));
    if (bossHere?.index === index) {
      const marker = element('span', 'boss-art');
      marker.dataset.boss = bossHere.id;
      marker.dataset.bossKey = bossHere.key;
      marker.classList.toggle('boss-enraged', bossHere.phase === 2);
      marker.setAttribute('aria-hidden', 'true');
      tile.append(marker);
      if (bossHere.number) {
        const serial = element('span', 'devil-hand-number', String(bossHere.number));
        serial.setAttribute('aria-hidden', 'true');
        tile.append(serial);
      }
    } else if (scpMinion || scpHere) {
      const scpId = scpHere ? scp.id : unit.scp;
      const sprite = element('span', 'boss-scp-art');
      sprite.dataset.scp = scpId;
      sprite.setAttribute('aria-hidden', 'true');
      configureScpPortrait(sprite, scpId);
      tile.append(sprite);
    } else if (spider && !concealed) {
      const token = element('span', 'boss-realm-spider', '🕷');
      token.setAttribute('aria-hidden', 'true');
      tile.append(token);
    } else if (soldier && !concealed) {
      const guard = element('span', 'boss-soldier', '♟');
      guard.setAttribute('aria-hidden', 'true');
      tile.append(guard);
    } else if (unit && !bossHere && !concealed) tile.append(pieceNode(unit.kind, unit.side, unit.recipe));
    for (const [show, css, glyph] of [
      [pit, 'death-hole'], [portal, 'boss-realm-portal', '◉'], [wall, 'wall-stone'],
      [warning, 'warning-mark', '!'], [ball >= 0, 'pool-ball'], [scpSpill, 'scp-spill'],
    ]) {
      if (!show) continue;
      const mark = element('span', css, glyph);
      if (css === 'pool-ball') mark.dataset.ball = ball;
      mark.setAttribute('aria-hidden', 'true');
      tile.append(mark);
    }
    if (gearNumber) {
      const gear = element('span', 'boss-gear', '⚙');
      gear.setAttribute('aria-hidden', 'true');
      gear.dataset.order = gearNumber;
      tile.dataset.gear = gearNumber;
      if (gearExit !== -1) tile.dataset.gearExit = game.name(gearExit);
      tile.append(gear);
    }
    if (marked?.glyph) {
      const glyph = element('span', 'otter-warning', marked.glyph);
      glyph.setAttribute('aria-hidden', 'true');
      tile.append(glyph);
    }
    if (spike) {
      const barrier = element('span', 'boss-spikes');
      barrier.setAttribute('aria-hidden', 'true');
      tile.append(barrier);
    }
    const visualRow = Math.floor(visual / size);
    const visualFile = visual % size;
    const edge = visualRow < game.corner || visualRow >= size - game.corner ? game.corner : 0;
    if (visualFile === edge) tile.append(element('span', 'coord rank', coordinate.slice(1)));
    const fileEdge = visualFile < game.corner || visualFile >= size - game.corner ? game.corner : 0;
    if (visualRow === size - 1 - fileEdge) tile.append(element('span', 'coord file', coordinate[0]));
    cells.append(tile);
  }
  board.replaceChildren(cells);
  if (wasFocused) focusSquare(focusedSquare);

  get('party-players').replaceChildren(...game.sides.map(side => {
    const alive = position.alive.includes(side);
    const current = active && position.turn === side;
    const chip = element('span', 'party-player');
    chip.classList.toggle('current', current);
    chip.classList.toggle('eliminated', !alive);
    if (current) chip.setAttribute('aria-current', 'true');
    chip.append(pieceNode('k', side), element('span', '', partyLabel(side) + (alive ? '' : ' · 탈락')));
    return chip;
  }));

  const turn = status.winner ?? position.turn;
  get('turn-icon').replaceChildren(pieceNode('k', turn));
  get('turn-icon').closest('.status-card').classList.toggle('alert', !active);
  if (!boss && status.type === 'draw') {
    updateText('status-title', '무승부');
    updateText('status-detail', '모든 팀이 탈락했어요.');
  } else if (boss && !active) {
    const won = status.type === 'boss-win';
    updateText('status-title', won ? '연합 승리' : (bossProfile?.name ?? '보스 연합') + ' 승리');
    updateText('status-detail', won ? (boss.id === 'glitch' ? '어둠의 악마를 쓰러뜨렸어요.' : (bossProfile?.name ?? '모든 보스') + '을 쓰러뜨렸어요.') : '모든 팀이 탈락했어요.');
  } else {
    updateText('status-title', partyLabel(turn) + (active ? ' 차례' : ' 승리'));
    updateText('status-detail', !active ? '마지막까지 킹을 지켰어요.' : computerTurn() ? computerStatusText() : '기물을 선택해 수를 두세요.');
  }
  if (boss) {
    if (boss.units) renderSiegePanel(boss, active);
    else renderBossPanel(boss, active);
    updateText('mode-notice', finalDemon?.hp
      ? '5×5 어둠의 악마는 한 수마다 움직여요. 몸체를 공격하고, 판에 표시된 다음 기술의 범위를 피하세요.'
      : boss.units
      ? boss.id === 'glitch'
        ? '5×5 크기의 악마손 10개를 모두 쓰러뜨리면 최종 보스가 나타나요. 보라색 칸은 꼭두각시 실, 붉은 칸은 공격 예고예요.'
        : '보스와 손을 모두 쓰러뜨리세요. 어둠의 악마가 나타나면 레이저 경로를 확인하세요.'
      : boss.id === 'machine'
        ? '기계괴수는 한 수마다 움직여 기어를 남겨요. 기어를 밟으면 연결된 빈 기어로 이동해요.'
        : '기물을 골라 보스 칸을 공격하세요. 붉은 칸은 위험하고, 보스 군사는 한 칸씩 움직여 기물을 잡아요. 킹을 잃은 팀은 탈락해요.');
  } else {
    const scp = realm?.scp;
    const scpInfo = scp && ('SCP-' + scp.id + ' · ' + ChessScp.catalog[scp.id].description);
    const rule = realm ? scpInfo || (realm.id === 'pvp' ? '상대 기물을 잡으려면 결투에서 이겨야 해요.'
      : ChessDimensions.catalog[realm.id][1])
      : '킹을 잡히거나 둘 수 있는 수가 없으면 탈락해요. 마지막까지 살아남으면 승리합니다.';
    updateText('mode-notice', size + '×' + size + ' 보드 · ' + rule);
  }
  const selected = position.board[selection];
  const selectedRecipe = selected?.recipe;
  powerButton.hidden = !selectedRecipe?.ability.power || !active || computerTurn();
  if (!powerButton.hidden) {
    updateText('craft-power', selectedRecipe.ability.name + (selected.usedPower ? ' · 사용함' : ''));
    powerButton.disabled = selected.usedPower || !game.powerOptions(selection).length;
    powerButton.setAttribute('aria-pressed', String(usingPower));
  }
  get('craft-detail').hidden = !selectedRecipe;
  if (selectedRecipe) {
    updateText('craft-detail', usingPower ? '표시된 칸을 클릭해 능력을 사용하세요.'
      : selectedRecipe.name + ' · HP ' + selected.craftHp + '/' + selectedRecipe.hp + ' · 피해 ' + selectedRecipe.damage
        + ' · ' + selectedRecipe.ability.name);
  }
  const columns = get('history-columns');
  columns.replaceChildren(element('span', '', '수'), element('span', '', '참가자'), element('span', '', '이동'));
  const list = get('history-list');
  list.replaceChildren(...history.map((move, index) => {
    const row = element('li');
    const events = describeBossAction(move.bossAction);
    const warp = move.gearWarp && '기어 이동 ' + game.name(move.gearWarp.from) + ' → ' + game.name(move.gearWarp.to);
    const realmMove = move.realmMove;
    const realmNotes = [
      realmMove?.mine !== undefined && '지뢰 폭발',
      realmMove?.portal && '포털 → ' + game.name(realmMove.portal.to),
      realmMove?.killer && '비밀 킬러 발동',
      realmMove?.reinforced !== undefined && '지원군 도착',
    ].filter(Boolean);
    const detail = [move.san, warp, events, ...realmNotes].filter(Boolean).join(' · ')
      + (move.eliminated.length ? ' · ' + move.eliminated.map(colorName).join(', ') + ' 탈락' : '');
    row.append(element('span', '', String(index + 1)), element('span', '', partyLabel(move.before.turn)),
      element('span', index === history.length - 1 ? 'recent' : '', detail));
    return row;
  }));
  get('history-empty').hidden = history.length > 0;
  get('history-scroll').scrollTop = get('history-scroll').scrollHeight;
  updateText('move-count', history.length + '수');
  undo.disabled = !history.length;
}

function describeBossAction(action) {
  if (!action) return '';
  return [
    action.demonAwakened && '판이 뒤틀리며 어둠의 악마 등장',
    action.title,
    action.realmEffect?.scp && 'SCP-' + action.realmEffect.scp.id + ' ' + action.realmEffect.scp.name,
    action.realmEffect?.shifted && '판 전환 · ' + ChessDimensions.catalog[action.realmEffect.shifted][0],
    action.scps?.length && action.scps.map(entry => 'SCP-' + entry.scp).join(', '),
    action.minionEffects?.length && 'SCP 미니언 능력 발동',
    action.actions?.map(attack => attack.bossName + ' ' + describeBossAction(attack)).join(' / '),
    action.spawned?.length && '군사 ' + action.spawned.length + '기 등장',
    action.soldiers?.length && '군사 ' + action.soldiers.length + '기 이동',
    action.frozen?.length && '기물 ' + action.frozen.length + '기 정지',
    action.healed && 'HP +' + action.healed,
    action.shield && '방어막 ' + action.shield,
    action.gears?.length && '기어 ' + action.gears.length + '개 폭발',
    action.displaced?.length && '기물 ' + action.displaced.length + '기 이동',
    action.movement && '→ ' + game.name(action.movement.to),
  ].filter(Boolean).join(' · ');
}

function renderBossPanel(boss, active) {
  const preview = get('boss-preview');
  preview.dataset.boss = boss.id;
  preview.classList.toggle('boss-enraged', boss.hp > 0 && boss.phase === 2);
  const meter = get('boss-health');
  meter.max = boss.maxHp;
  meter.value = boss.hp;
  updateText('boss-hp', 'HP ' + boss.hp + '/' + boss.maxHp + (boss.shield ? ' · 방어막 ' + boss.shield : ''));
  const profile = ChessMultiplayer.bosses[boss.id];
  const skills = (boss.phase === 2 ? profile.phaseTwo : profile.skills).map(skill => ChessBosses.titles[skill]);
  updateText('boss-phase', boss.phase + '페이즈');
  updateText('boss-description', boss.id === 'otter'
    ? '5×5 몸체 · 어느 몸체 칸을 공격해도 같은 체력이 줄어요. 250 HP 이하에서 2페이즈가 열려요.'
    : boss.id === 'machine'
      ? skills.join(' · ') + ' · 남은 기어 ' + boss.gears.size + '개'
      : skills.join(' · '));
  const selected = game.position.board[selection];
  const attack = selected && ChessMultiplayer.bossDamage[selected.kind];
  const cycle = ChessBosses.interval(game, boss) * 2;
  const note = boss.intent
    ? boss.intent.label + '까지 ' + (cycle - boss.ply % cycle) + '수'
    : describeBossAction(game.history.at(-1)?.bossAction) || '다음 능력을 준비하고 있어요.';
  updateText('boss-pattern', !active ? '' : note + (attack ? ' · 선택한 기물 피해 ' + attack : ''));
}

function renderSiegePanel(boss, active) {
  const remaining = boss.units.filter(unit => unit.hp).length;
  const handFight = boss.id === 'glitch';
  const finalDemon = boss.units.find(unit => unit.key === 'final-demon');
  updateText('siege-title', handFight ? (finalDemon ? '최종전 · 어둠의 악마' : '악마손 전황') : '보스 총공세');
  updateText('siege-remaining', handFight && finalDemon
    ? '어둠의 악마 HP ' + finalDemon.hp + '/' + finalDemon.maxHp
    : remaining + '/' + boss.units.length + (handFight ? '개 · HP ' : '기 · HP ') + boss.hp + '/' + boss.maxHp);
  const cycle = ChessBosses.interval(game, boss) * 2;
  const due = cycle - boss.ply % cycle;
  const warnings = boss.intents.map(intent => intent.bossName + ' ' + intent.label);
  const note = warnings.length ? warnings.join(' / ') + '까지 ' + due + '수'
    : describeBossAction(game.history.at(-1)?.bossAction) || '보스들이 다음 공격을 준비하고 있어요.';
  updateText('siege-pattern', active ? note : '');
  const realm = get('demon-dimension');
  realm.hidden = !boss.realm;
  if (boss.realm) {
    const [title, detail] = ChessDimensions.catalog[boss.realm.id];
    updateText('demon-dimension', '현재 판 · ' + title + ' · ' + detail);
    realm.dataset.mode = boss.realm.id;
  } else delete realm.dataset.mode;
  const roster = get('siege-roster');
  roster.replaceChildren(...ChessBosses.unitsOnBoard(boss).map(unit => {
    const card = element('li', 'siege-boss');
    card.classList.toggle('defeated', !unit.hp);
    if (boss.intents.some(intent => intent.key === unit.key)) card.classList.add('preparing');
    const art = element('span', 'boss-art');
    art.dataset.boss = unit.id;
    art.setAttribute('aria-hidden', 'true');
    const text = element('div');
    text.append(element('strong', '', ChessBosses.bossLabel(unit)), element('p', '', unit.hp
      ? 'HP ' + unit.hp + '/' + unit.maxHp + ' · ' + unit.phase + '페이즈' + (unit.shield ? ' · 방어 ' + unit.shield : '')
      : '격파'));
    card.append(art, text);
    return card;
  }));
}

function renderPlayer(id, color, status) {
  const player = get(id);
  const active = status.type === 'active' && color === game.position.turn;
  player.classList.toggle('active', active);

  const avatar = element('span', 'player-avatar ' + colorClass(color));
  avatar.append(pieceNode('k', color));
  const playerName = colorName(color) + (isComputer(color) ? ' AI' : '');
  const label = element('span', 'player-name', playerName);
  if (active) label.setAttribute('aria-label', playerName + ' 차례');

  const taken = game.history.flatMap(move => {
    if (move.duel === 'defender' && opposite(move.before.turn) === color) {
      return [{ piece: move.before.board[move.from] }];
    }
    const capturedAt = move.capturedAt ?? move.to;
    if (move.before.turn === color && move.captured && !fogCovers(capturedAt)) {
      return [{ piece: move.captured, recipe: move.before.crafted?.get(capturedAt) }];
    }
    return [];
  });
  const captures = element('span', 'captures');
  if (taken.length) {
    captures.setAttribute('role', 'img');
    captures.setAttribute('aria-label', '잡은 기물 ' + taken.map(({ piece, recipe }) => describe(piece, recipe)).join(', '));
    captures.append(...taken.map(({ piece, recipe }) => pieceNode(piece, colorOf(piece), recipe)));
  }
  player.replaceChildren(avatar, label, captures);
}

function renderBoard(moves, status) {
  const hadFocus = board.contains(document.activeElement);
  const destinations = new Map(usingPower ? [] : moves.filter(move => move.from === selection).map(move => [move.to, move]));
  const fusions = new Set(
    !usingPower && selection !== null && status.type === 'active' ? legalFusions(game.position, selection).map(move => move.to) : []
  );
  const powerTargets = new Set(usingPower ? legalPowers(game.position, selection).map(move => move.to) : []);
  const last = game.history.at(-1);
  const bites = new Set(last?.spiderTurns?.map(step => step.bitten));
  const caughtSpiders = new Set(last?.caughtSpiders);
  const fragment = document.createDocumentFragment();
  const { board: position, turn, walls, falling, stunned, balls, spiders, portals, scp } = game.position;
  const wild = game.position.capture?.wild;
  board.classList.toggle('fog-board', hasFog());

  for (let visual = 0; visual < 64; visual++) {
    const index = perspective === 'w' ? visual : 63 - visual;
    const fogged = fogCovers(index);
    const piece = fogged ? null : position[index];
    const recipe = !fogged ? game.position.crafted?.get(index) : null;
    const hp = craftHp(game.position, index);
    const frozen = scp?.frozen === index || scp?.paralyzed?.has(index);
    const stunTurns = piece && (stunned?.get(index) ?? (frozen ? 1 : null));
    const scpHere = scp?.index === index;
    const scpSpill = !scpHere && scp?.blocked.has(index);
    const scpDanger = status.type === 'active' && scp?.danger?.includes(index);
    const blast = last?.blasts?.includes(index);
    const strike = last?.strike;
    const eliminated = strike?.killer === index || strike?.target === index;
    const ballIndex = balls?.findIndex(ball => ball.index === index) ?? -1;
    const spiderHere = spiders?.includes(index);
    const bitten = bites.has(index);
    const portalIndex = portals?.indexOf(index) ?? -1;
    const emerged = last?.portal?.to === index;
    const reinforced = last?.reinforcement?.to === index;
    const wall = walls?.has(index) || game.position.craftWalls?.has(index);
    const warning = status.type === 'active' && falling?.has(index);
    const coordinate = name(index);
    const option = destinations.get(index);
    const dogHere = index === last?.dogSquare;
    const animal = wild?.index === index ? ChessCapture.animals[wild.id] : null;
    const hole = game.position.holes?.has(index);
    const risky = option && holeFalls(game.position, option).length > 0;
    const squareButton = element('button', 'square');
    squareButton.type = 'button';
    squareButton.dataset.square = coordinate;
    squareButton.dataset.index = index;
    squareButton.tabIndex = index === focusedSquare ? 0 : -1;
    squareButton.classList.toggle('dark', (Math.floor(visual / 8) + visual % 8) % 2 === 1);
    squareButton.classList.toggle('last', !fogged && (index === last?.from || index === last?.to));
    squareButton.classList.toggle('fogged', fogged);
    squareButton.classList.toggle('wall-square', Boolean(wall));
    squareButton.classList.toggle('blast-square', Boolean(blast));
    squareButton.classList.toggle('strike-square', eliminated);
    squareButton.classList.toggle('bite-square', bitten);
    squareButton.classList.toggle('portal-arrival', emerged);
    squareButton.classList.toggle('reinforced-square', reinforced);
    squareButton.classList.toggle('spider-caught', caughtSpiders.has(index));
    squareButton.classList.toggle('rock-warning', Boolean(warning));
    squareButton.classList.toggle('selected', index === selection);
    squareButton.classList.toggle('checked', status.check && piece === (turn === 'w' ? 'K' : 'k'));
    squareButton.classList.toggle('reachable', Boolean(option));
    squareButton.classList.toggle('fusion-target', fusions.has(index));
    squareButton.classList.toggle('power-target', powerTargets.has(index));
    squareButton.classList.toggle('power-result', last?.power !== undefined && last.to === index);
    squareButton.classList.toggle('hole-square', Boolean(hole));
    squareButton.classList.toggle('hole-new', last?.hole === index);
    squareButton.classList.toggle('hole-risk', Boolean(risky));
    squareButton.classList.toggle('scp-square', scpHere);
    squareButton.classList.toggle('scp-danger', Boolean(scpDanger));
    squareButton.classList.toggle('scp-affected', Boolean(last?.scpEffect?.cells.includes(index)));
    squareButton.classList.toggle('fusion-result', last?.craft !== undefined && last.to === index);
    squareButton.classList.toggle('capture', Boolean(!fogged && option && (piece || dogHere || animal || spiderHere || option.capturedAt !== undefined)));
    const description = [
      coordinate,
      dogHere && '작은 강아지',
      animal && animal.rarity + ' ' + animal.name,
      fogged && '안개 속',
      wall && '돌벽',
      hole && '구멍',
      scpHere && 'SCP-' + scp.id,
      scpSpill && 'SCP 웅덩이',
      scpDanger && '주홍 왕 공격 예고',
      blast && '지뢰 폭발',
      eliminated && (index === strike.killer ? '사라진 킬러' : '제거된 기물'),
      ballIndex >= 0 && (ballIndex === 0 ? '파란 당구공' : '빨간 당구공'),
      spiderHere && (bitten ? '변한 거미' : '거미'),
      caughtSpiders.has(index) && '거미를 잡은 칸',
      portalIndex >= 0 && '포털',
      emerged && '순간이동 도착',
      reinforced && '지원군 도착',
      warning && '낙석 예정',
      piece && describe(piece, recipe),
      recipe && 'HP ' + hp + '/' + recipe.hp,
      fusions.has(index) && '합성 가능',
      powerTargets.has(index) && '능력 대상',
      stunTurns && (frozen ? 'SCP에 의해 다음 이동 정지' : '기절 ' + stunTurns + '턴 남음'),
      option && (dogHere ? '강아지 잡기 가능' : spiderHere ? '거미 잡기 가능' : '이동 가능'),
      risky && '이동하면 구멍에 빠짐',
    ].filter(Boolean);
    squareButton.setAttribute('aria-label', description.join(' '));
    if (piece && !stunTurns && colorOf(piece) === turn && status.type === 'active' && !computerTurn()) {
      squareButton.setAttribute('aria-pressed', String(index === selection));
    }
    if (piece) squareButton.append(pieceNode(piece, colorOf(piece), recipe));
    if (dogHere) appendDog(squareButton);
    if (animal) appendAnimal(squareButton, animal);
    if (scpHere || scpSpill) {
      const marker = element('span', scpHere ? 'scp-token' : 'scp-spill');
      if (scpHere) {
        marker.dataset.scp = scp.id;
        configureScpPortrait(marker, scp.id);
      }
      marker.setAttribute('aria-hidden', 'true');
      squareButton.append(marker);
    }
    if (hole) {
      const pit = element('span', 'death-hole');
      pit.setAttribute('aria-hidden', 'true');
      squareButton.append(pit);
    }
    if (recipe) {
      squareButton.title = recipe.name + ' · HP ' + hp + '/' + recipe.hp + ' · ' + recipe.ability.name;
      const health = element('span', 'craft-health');
      const fill = element('span');
      fill.style.width = hp / recipe.hp * 100 + '%';
      health.setAttribute('aria-hidden', 'true');
      health.append(fill);
      squareButton.append(health);
    }
    if (portalIndex >= 0) {
      const portal = element('span', 'portal-ring');
      portal.dataset.portal = portalIndex;
      portal.setAttribute('aria-hidden', 'true');
      squareButton.append(portal);
    }
    if (ballIndex >= 0) {
      const marker = element('span', 'pool-ball');
      marker.dataset.ball = ballIndex;
      marker.setAttribute('aria-hidden', 'true');
      squareButton.append(marker);
    }
    if (spiderHere) {
      const spider = element('span', 'spider-token');
      spider.setAttribute('aria-hidden', 'true');
      for (let pair = 0; pair < 4; pair++) spider.append(element('span', 'spider-legs'));
      squareButton.append(spider);
    }
    if (blast) {
      const mark = element('span', 'blast-mark', '✹');
      mark.setAttribute('aria-hidden', 'true');
      squareButton.append(mark);
    }
    if (eliminated) {
      const mark = element('span', 'strike-mark', '✦');
      mark.setAttribute('aria-hidden', 'true');
      squareButton.append(mark);
    }
    if (stunTurns) {
      const stars = element('span', 'stun-stars');
      stars.setAttribute('aria-hidden', 'true');
      stars.append(element('span', '', '✦'), element('span', '', '✦'), element('span', '', '✦'));
      squareButton.append(stars);
    }
    if (wall || warning) {
      const marker = element('span', wall ? 'wall-stone' : 'warning-mark', warning ? '!' : undefined);
      marker.setAttribute('aria-hidden', 'true');
      squareButton.append(marker);
    }
    if (visual % 8 === 0) {
      const rank = element('span', 'coord rank', coordinate[1]);
      rank.setAttribute('aria-hidden', 'true');
      squareButton.append(rank);
    }
    if (visual >= 56) {
      const file = element('span', 'coord file', coordinate[0]);
      file.setAttribute('aria-hidden', 'true');
      squareButton.append(file);
    }
    fragment.append(squareButton);
  }

  board.replaceChildren(fragment);
  if (hadFocus) focusSquare(focusedSquare);
}

function updateText(id, value) {
  const target = get(id);
  if (target.textContent !== value) target.textContent = value;
}

function renderStatus(status) {
  const { turn } = game.position;
  const winner = status.winner ?? opposite(turn);
  const won = ['checkmate', 'mine', 'duel', 'hole', 'scp'].includes(status.type);
  const icon = get('turn-icon');
  icon.closest('.status-card').classList.toggle('alert', status.check || status.type !== 'active');
  icon.replaceChildren(pieceNode('k', won ? winner : turn));

  if (won) {
    updateText('status-title', colorName(winner) + ' 승리');
    const results = {
      mine: '지뢰 폭발', duel: '결투 패배로 킹을 지킬 수 없게 되었어요.',
      checkmate: '체크메이트', hole: '구멍 추락으로 킹을 지킬 수 없게 되었어요.',
      scp: 'SCP의 영향으로 킹을 지킬 수 없게 되었어요.',
    };
    updateText('status-detail', results[status.type]);
  } else if (status.type !== 'active') {
    updateText('status-title', '무승부');
    updateText('status-detail', drawReasons[status.type]);
  } else if (computerTurn()) {
    updateText('status-title', partyLabel(turn) + ' 차례');
    updateText('status-detail', computerStatusText());
  } else {
    updateText('status-title', colorName(turn) + ' 차례');
    updateText('status-detail', status.check ? '체크! 킹을 지키세요.' : '기물을 선택해 수를 두세요.');
  }
}

function renderHistory() {
  const { history } = game;
  const list = get('history-list');
  const rows = [];
  get('history-columns').replaceChildren(...['수', '백', '흑'].map(label => element('span', '', label)));
  for (let index = 0; index < history.length; index += 2) {
    const row = element('li');
    row.append(element('span', '', String(index / 2 + 1)));
    for (const moveIndex of [index, index + 1]) {
      const move = history[moveIndex];
      const event = [
        ['추락', move?.falls],
        ['SCP', move?.scpEffect],
        ['타격', move?.hit],
        ['킬러', move?.strike],
        ['폭발', move?.blasts],
        ['거미 잡기', move?.caughtSpiders],
        ['변신', move?.spiderTurns?.some(step => step.bitten !== null)],
        ['밀림', move?.rolls?.some(step => step.pushed)],
        ['포털', move?.portal],
        ['지원군', move?.reinforcement],
        ['결투', move?.duel],
      ].find(([, happened]) => happened)?.[0];
      const label = move && (fogCovers(move.from) || fogCovers(move.to)
        ? '안개 속'
        : move.san + (event ? ' · ' + event : ''));
      row.append(element('span', moveIndex === history.length - 1 ? 'recent' : '', label));
    }
    rows.push(row);
  }
  list.replaceChildren(...rows);
  get('history-empty').hidden = history.length > 0;
  get('history-scroll').scrollTop = get('history-scroll').scrollHeight;
  updateText('move-count', history.length + '수');
  undo.disabled = !history.length;
}

function renderModeNotice(status) {
  modeNotice.hidden = mode === 'classic' || (mode === 'walls' && status.type !== 'active');
  if (modeNotice.hidden) return;
  const { falling, mines, spiders, reserves } = game.position;
  const last = game.history.at(-1);
  const pushes = last?.rolls?.flatMap(step => step.pushed ? [step.pushed] : []) ?? [];
  const push = pushes.at(-1);
  const strike = last?.strike;
  const portal = last?.portal;
  const reinforcement = last?.reinforcement;
  const biteCount = last?.spiderTurns?.filter(step => step.bitten !== null).length ?? 0;
  const catchCount = last?.caughtSpiders?.length ?? 0;
  const spiderNews = [
    catchCount && '거미 ' + catchCount + '마리를 잡았어요.',
    biteCount && '기물 ' + biteCount + '개가 거미로 변했어요.',
  ].filter(Boolean).join(' ');
  const holeNews = last?.falls?.map(fall => describe(fall.piece) + ' · ' + name(fall.hole) + ' 구멍에 추락').join(' / ');
  const openedHole = last?.hole === undefined ? '' : name(last.hole) + '에 새 구멍';
  const scp = game.position.scp;
  const scpEffect = last?.scpEffect;
  const scpAlert = status.type === 'active' && scp?.danger?.length
    ? '경고! 다음 수에 주홍 왕이 붉게 표시된 칸의 기물을 모두 제거해요.' : '';
  const events = [
    falling?.size && '낙석 경고 ' + falling.size + '곳',
    mines?.size && '숨은 지뢰 ' + mines.size + '개',
    spiders?.length && '거미 ' + spiders.length + '마리',
    holeNews, openedHole, spiderNews,
    last?.blasts?.length && '지뢰 폭발',
    last?.duel && '결투 ' + (last.duel === 'attacker' ? '공격 측 승리' : '방어 측 승리'),
    last?.craft && '제작 ' + last.craft.name,
    strike && '비밀 킬러 발동',
    portal && '순간이동 ' + name(portal.from) + ' → ' + name(portal.to),
    reinforcement && '폰 지원군 도착',
    pushes.length && '당구공 밀기 ' + pushes.length + '회',
    scpEffect && 'SCP-' + scpEffect.id + ' ' + scpEffect.name,
  ].filter(Boolean);
  const message = {
    fog: '4·5번째 줄의 기물은 안개에 가려집니다. 안개 속에서도 수를 둘 수 있어요.',
    walls: '낙석 경고 ' + falling?.size + '곳 · 돌에 맞은 기물은 자기 차례 두 번 동안 기절합니다.',
    mines: '숨은 지뢰 ' + mines?.size + '개 · 지뢰가 있는 칸에 도착하면 기물이 사라집니다.',
    billiards: push
      ? '당구공이 기물을 ' + pushes.length + '번 밀었어요. 마지막 이동 ' + name(push.from) + ' → ' + name(push.to)
      : '수를 두면 공 두 개가 대각선으로 두 칸씩 굴러가요. 부딪힌 기물은 빈칸으로 밀립니다.',
    killer: strike
      ? name(strike.killer) + '의 킬러와 ' + name(strike.target) + '의 상대 기물이 함께 사라졌어요.'
      : game.history.some(move => move.strike)
        ? '비밀 킬러가 발동을 마쳤어요.'
        : '기물 하나가 비밀 킬러예요. 그 편이 수를 두면 AI가 잡을 수 있는 상대 기물을 노립니다.',
    spiders: spiderNews
      ? spiderNews + ' 현재 거미 ' + spiders?.length + '마리'
      : '거미 ' + spiders?.length + '마리 · 거미가 있는 칸으로 이동해 잡으세요. 킹·퀸·룩은 물려도 변하지 않아요.',
    portals: portal
      ? '기물이 ' + name(portal.from) + '에서 ' + name(portal.to) + '로 순간이동했어요.'
      : '포털 칸에 도착하면 연결된 빈칸으로 순간이동해요.',
    reinforcements: reinforcement
      ? colorName(reinforcement.side) + ' 폰 지원군이 ' + name(reinforcement.to) + '에 도착했어요.'
      : reserves?.w || reserves?.b
        ? '대기 중인 폰 · 백 ' + reserves.w + '개, 흑 ' + reserves.b + '개. 자기 차례에 시작 줄의 빈칸으로 나옵니다.'
        : '상대 기물을 잡으면 자기 폰 시작 줄의 빈칸에 폰 한 개가 등장해요.',
    pvp: last?.duel
      ? (last.duel === 'attacker' ? '공격 기물' : '방어 기물') + '이 결투에서 이겨 체스판에 남았어요.'
      : '상대 기물을 잡으려 하면 두 기물이 결투장으로 이동해요.',
    crafting: last?.power
      ? last.power.name + ' · ' + name(last.to) + (last.power.destination === null ? '' : ' → ' + name(last.power.destination))
      : last?.hit
        ? name(last.hit.to) + ' 기물에 피해 ' + last.hit.damage + ' · 남은 HP ' + last.hit.hp
      : last?.craft
      ? name(last.to) + '에서 ' + last.craft.name + '을 만들었어요.'
      : '같은 편 기물 두 개를 순서대로 고르면 두 번째 칸에 새 기물이 생겨요. 킹은 재료에서 제외됩니다.',
    holes: [holeNews, openedHole].filter(Boolean).join(' · ')
      || '수를 두면 빈칸에 구멍이 생겨요. 구멍을 지나가거나 밟은 기물은 떨어집니다.',
    chaos: [
      '안개, 낙석, 지뢰, 당구공, 킬러, 거미, 포털, 지원군, 결투, 제작, 구멍, SCP가 함께 작동해요.',
      scpAlert, events.join(' · '),
    ].filter(Boolean).join(' '),
    scp: scpAlert || (scpEffect
      ? 'SCP-' + scpEffect.id + ' · ' + scpEffect.name + ' · ' + scpEffect.cells.map(name).join(', ')
      : scp && 'SCP-' + scp.id + ' · ' + name(scp.index) + ' · ' + ChessScp.catalog[scp.id].description),
  };
  updateText('mode-notice', message[mode]);
}

function computerStatusText() {
  return watching() && spectatorPaused ? '관람이 일시정지됐어요.' : 'AI가 수를 고르고 있어요.';
}

function renderSpectatorControls(status) {
  get('spectator-controls').hidden = !watching();
  undo.hidden = watching();
  if (!watching()) return;
  spectatorToggle.textContent = spectatorPaused ? '계속 보기' : '일시정지';
  spectatorToggle.disabled = status.type !== 'active';
  spectatorStep.disabled = !spectatorPaused || status.type !== 'active';
}

function renderDogNotice() {
  const lastMove = game.history.at(-1);
  const target = lastMove?.dogSquare;
  const waiting = mode === 'classic' && game.history.length < 2;
  const dogEncounter = boardEncounter?.dogCaptured;
  const dogNotice = get('dog-notice');
  dogNotice.hidden = target === undefined && !waiting && !dogEncounter && !lastMove?.dogResult;
  get('dog-locate').hidden = target === undefined;
  if (!dogNotice.hidden) {
    const text = dogEncounter ? '체스판에 균열이 번지고 있어요!'
      : target !== undefined ? '강아지가 ' + (isParty() ? game.name(target) : name(target)) + '에 있어요. 기물을 그 칸으로 옮겨 잡으세요.'
        : waiting ? '강아지가 나타나기까지 ' + (2 - game.history.length) + '수 남았어요.'
          : lastMove.dogResult === 'won' ? '기물 연합이 거대 강아지를 진정시켰어요.'
            : '균열이 닫혔어요. 체스 대국을 계속할 수 있어요.';
    updateText('dog-notice-text', text);
  }
}

function renderCapturePanel() {
  const { capture, turn } = game.position;
  get('capture-panel').hidden = !capture;
  if (!capture) return;
  const { wild, pending, result, companions } = capture;
  const wildAnimal = wild && ChessCapture.animals[wild.id];
  const coordinate = wild ? (isParty() ? game.name(wild.index) : name(wild.index)) : '';
  const encounterAnimal = pending && ChessCapture.animals[pending.id];
  get('capture-locate').hidden = !wild;
  updateText('capture-notice', pending ? colorName(pending.side) + '만 ' + encounterAnimal.name + '에게 캡처 볼을 던져요.'
    : wild ? wildAnimal.icon + ' ' + wildAnimal.rarity + ' · ' + wildAnimal.name + ' (' + coordinate + ') · 그 칸으로 이동해 포획을 시작하세요.'
      : '한 수를 두면 새 동물이 나타나요.');
  get('capture-result').hidden = !result;
  if (result) {
    updateText('capture-result', colorName(result.side) + ' · ' + ChessCapture.animals[result.id].name
      + (result.outcome === 'won' ? ' 영입 성공' : ' 영입 실패'));
  }
  updateText('capture-roster-title', partyLabel(turn) + '의 동료');
  const roster = companions[turn] ?? [];
  const canUse = roster.length && !pending && !computerTurn() && game.status().type === 'active';
  const controls = roster.map(({ id, cooldown }) => {
    const animal = ChessCapture.animals[id];
    const control = element('button', '', animal.icon + ' ' + animal.name + ' · ' + animal.skill + (cooldown ? ' · ' + cooldown + '턴' : ''));
    control.type = 'button';
    control.dataset.companion = id;
    control.title = '킹을 제외한 아군 기물이 ' + animal.detail + ' 이동해요.';
    control.disabled = Boolean(cooldown) || !canUse;
    control.setAttribute('aria-pressed', String(id === selectedCompanion));
    return control;
  });
  get('capture-roster').replaceChildren(...(controls.length ? controls : [element('p', '', '아직 동료가 없어요.')]));
  if (selectedCompanion) {
    const animal = ChessCapture.animals[selectedCompanion];
    get('capture-roster').append(element('p', '', '킹을 제외한 아군 기물을 골라 ' + animal.detail + ' 빈칸으로 이동하세요.'));
  }
}

function render(changed = false) {
  const party = isParty();
  renderDogNotice();
  renderCapturePanel();
  get('party-players').hidden = !party;
  const bossChoiceHost = get(game.position.boss?.id === 'glitch' ? 'glitch-boss-picker' : 'single-boss-picker');
  const bossChoiceControl = get('boss-choice');
  if (bossChoiceControl.parentElement !== bossChoiceHost) bossChoiceHost.append(bossChoiceControl);
  get('boss-panel').hidden = !game.position.boss || Boolean(game.position.boss.units);
  get('siege-panel').hidden = !game.position.boss?.units;
  get('otter-skills').hidden = game.position.boss?.id !== 'otter';
  get('top-player').hidden = party;
  get('bottom-player').hidden = party;
  get('craft-tools').hidden = mode !== 'crafting' && mode !== 'chaos'
    && !ChessDimensions.active(game.position.boss?.realm, 'crafting');
  get('scp-tools').hidden = !hasScp();
  if (hasScp()) updateScpPanel();
  modeNotice.hidden = mode === 'capture' || (mode === 'classic' && !party);
  if (party) {
    renderParty();
    return;
  }
  board.classList.remove('party-board', 'siege-board', 'seven-player-board', 'glitch-board', 'final-demon-board');
  board.style.removeProperty('--columns');
  const moves = legalMoves(game.position);
  const status = game.status(moves);
  renderSpectatorControls(status);
  renderBoard(status.type === 'active' ? moves.filter(move => move.companion === selectedCompanion) : [], status);
  const selectedRecipe = game.position.crafted?.get(selection);
  const last = game.history.at(-1);
  const recipe = selectedRecipe ?? last?.craft;
  const used = selectedRecipe && game.position.craftUsed.has(selection);
  powerButton.hidden = !selectedRecipe?.ability.power || computerTurn() || status.type !== 'active';
  if (!powerButton.hidden) {
    updateText('craft-power', selectedRecipe.ability.name + (used ? ' · 사용함' : ''));
    powerButton.disabled = used || legalPowers(game.position, selection, 1).length === 0;
    powerButton.setAttribute('aria-pressed', String(usingPower));
  }
  get('craft-detail').hidden = !recipe;
  if (recipe) {
    const hp = craftHp(game.position, selectedRecipe ? selection : last.to) ?? recipe.hp;
    updateText('craft-detail', usingPower ? '표시된 칸을 클릭해 능력을 사용하세요.'
      : recipe.name + ' · HP ' + hp + '/' + recipe.hp + ' · 피해 ' + recipe.damage
        + ' · ' + recipe.ability.name + (recipe.ability.detail ? ' — ' + recipe.ability.detail : '')
        + ' · 이동 ' + recipe.movement + ' / ' + recipe.technique);
  }
  if (changed) {
    renderStatus(status);
    renderHistory();
    renderModeNotice(status);
  }
  renderPlayer('top-player', opposite(perspective), status);
  renderPlayer('bottom-player', perspective, status);
}

function setBoardZoom(percent) {
  const centerX = (boardFrame.scrollLeft + boardFrame.clientWidth / 2) / board.offsetWidth;
  const centerY = (boardFrame.scrollTop + boardFrame.clientHeight / 2) / board.offsetHeight;
  boardZoom = percent;
  board.style.setProperty('--board-scale', percent / defaultZoom);
  boardFrame.classList.toggle('zoomed', percent !== defaultZoom);
  boardFrame.scrollLeft = board.offsetWidth * centerX - boardFrame.clientWidth / 2;
  boardFrame.scrollTop = board.offsetHeight * centerY - boardFrame.clientHeight / 2;
  zoomOut.disabled = zoomReset.disabled = percent === defaultZoom;
  zoomIn.disabled = percent === maxZoom;
  zoomReset.textContent = percent + '%';
  zoomReset.setAttribute('aria-label', '체스판 ' + percent + '%, 기본 크기로 되돌리기');
}

function focusSquare(index, reveal = false) {
  focusedSquare = index;
  const target = squareAt(index);
  const previous = board.querySelector('[tabindex="0"]');
  if (previous) previous.tabIndex = -1;
  if (!target) return;
  target.tabIndex = 0;
  target.focus({ preventScroll: true });
  if (!reveal) return;
  const square = target.getBoundingClientRect();
  const frame = boardFrame.getBoundingClientRect();
  const left = frame.left + boardFrame.clientLeft;
  const top = frame.top + boardFrame.clientTop;
  boardFrame.scrollBy(
    Math.min(0, square.left - left) + Math.max(0, square.right - left - boardFrame.clientWidth),
    Math.min(0, square.top - top) + Math.max(0, square.bottom - top - boardFrame.clientHeight),
  );
}

function moveTransform(from, to) {
  const direction = perspective === 'w' ? 1 : -1;
  const size = isParty() ? game.size : 8;
  const columns = (from % size - to % size) * direction;
  const rows = (Math.floor(from / size) - Math.floor(to / size)) * direction;
  return 'translate(' + columns * 100 / size + 'cqw, ' + rows * 100 / size + 'cqw)';
}

function animatePiece(piece, frames, options) {
  if (!piece) return;
  piece.classList.add('in-motion');
  const slide = piece.animate(frames, options);
  slide.onfinish = () => piece.classList.remove('in-motion');
}

function slidePiece(from, to) {
  const piece = squareAt(to)?.querySelector('.piece');
  animatePiece(piece, [{ transform: moveTransform(from, to) }, { transform: 'none' }], {
    duration: 240,
    easing: 'cubic-bezier(.2, .65, .35, 1)',
  });
}

function animateBilliards(move, reversed) {
  const { from, to, rookFrom, rookTo, rolls } = move;
  const pieces = [[from, to]];
  if (rookFrom !== undefined) pieces.push([rookFrom, rookTo]);
  const balls = move.before.balls.map(ball => [ball.index, ball.index]);

  for (const { ball, to: destination, pushed } of rolls) {
    balls.forEach((trail, index) => trail.push(index === ball ? destination : trail.at(-1)));
    pieces.forEach(trail => trail.push(trail.at(-1)));
    if (!pushed) continue;
    const trail = pieces.find(path => path.at(-1) === pushed.from);
    if (trail) trail[trail.length - 1] = pushed.to;
    else pieces.push([...Array(balls[ball].length - 1).fill(pushed.from), pushed.to]);
  }

  const offsets = [0, .32, ...rolls.map((_, index) => .32 + .68 * (index + 1) / rolls.length)];
  const timings = { duration: 640 };
  const framesFor = (trail, spin = false) => {
    const path = reversed ? [...trail].reverse() : trail;
    const end = path.at(-1);
    let angle = 0;
    return path.map((index, step) => {
      if (spin && step && path[step - 1] !== index) angle += reversed ? -360 : 360;
      return {
        transform: moveTransform(index, end) + (spin ? ' rotate(' + angle + 'deg)' : ''),
        offset: reversed ? 1 - offsets.at(-1 - step) : offsets[step],
        easing: 'ease-in-out',
      };
    });
  };
  for (const trail of pieces) {
    const end = reversed ? trail[0] : trail.at(-1);
    animatePiece(squareAt(end).querySelector('.piece'), framesFor(trail), timings);
  }

  balls.forEach((trail, index) => {
    if (trail.every(square => square === trail[0])) return;
    const end = reversed ? trail[0] : trail.at(-1);
    squareAt(end).querySelector('[data-ball="' + index + '"]').animate(framesFor(trail, true), timings);
  });
}

function animateRocks(falling) {
  [...falling].forEach((index, order) => {
    const square = squareAt(index);
    const wall = square.querySelector('.wall-stone');
    const stone = wall ?? element('span', 'wall-stone rock-impact');
    if (!wall) {
      stone.setAttribute('aria-hidden', 'true');
      square.append(stone);
    }
    const frames = [
      { opacity: 0, transform: 'translateY(-85%) scale(1.2)' },
      { opacity: 1, transform: 'none', offset: wall ? 1 : .65 },
    ];
    if (!wall) frames.push({ opacity: 0, transform: 'translateY(-20%) scale(.65)' });
    const drop = stone.animate(frames, {
      duration: wall ? 250 : 380,
      delay: order * 18,
      fill: 'backwards',
      easing: 'ease-in',
    });
    if (!wall) drop.onfinish = () => stone.remove();
  });
}

function animateBurst(index, selector) {
  squareAt(index).querySelector(selector).animate(
    [{ opacity: 0, transform: 'scale(.35)' }, { opacity: 1, transform: 'scale(1.7)', offset: .42 }, { transform: 'none' }],
    { duration: 420, easing: 'ease-out' }
  );
}

function animateSpiders(turns, reversed) {
  for (const { from, to, bitten } of turns) {
    if (from !== to) {
      const start = reversed ? to : from;
      const end = reversed ? from : to;
      const spider = squareAt(end).querySelector('.spider-token');
      spider.animate([{ transform: moveTransform(start, end) }, { transform: 'none' }], {
        delay: reversed ? 0 : 140,
        duration: 210,
        fill: 'backwards',
        easing: 'ease-in-out',
      });
    }
    if (!reversed && bitten !== null) animateBurst(bitten, '.spider-token');
  }
}

function animatePortal(move, reversed) {
  const { from, portal } = move;
  const route = [
    { square: from, opacity: 1, offset: 0 },
    { square: portal.from, opacity: 1, offset: .42 },
    { square: portal.from, opacity: 0, offset: .54 },
    { square: portal.to, opacity: 0, offset: .56 },
    { square: portal.to, opacity: 1, offset: 1 },
  ];
  const end = reversed ? from : portal.to;
  if (reversed) route.reverse();
  const frames = route.map(({ square, opacity, offset }) => ({
    transform: moveTransform(square, end),
    opacity,
    offset: reversed ? 1 - offset : offset,
  }));
  animatePiece(squareAt(end).querySelector('.piece'), frames, { duration: 480 });
}

function animateMove(move, reversed = false) {
  if (reducedMotion.matches) return;
  const { from, to, rookFrom, rookTo, captured, capturedAt = to, blasts = [], strike, spiderTurns } = move;
  if (move.scpEffect && !reversed) {
    const effect = move.scpEffect;
    const moved = effect.moves.find(event => event.from === to);
    const destination = moved?.to ?? to;
    if (!effect.removed.some(event => event.index === to) && squareAt(destination).querySelector('.piece')) {
      slidePiece(from, destination);
    }
    for (const event of effect.moves) {
      if (event !== moved) slidePiece(event.from, event.to);
    }
    for (const event of effect.removed) {
      const ghost = pieceNode(event.piece);
      ghost.classList.add('captured-piece', 'scp-fading-piece');
      squareAt(event.index).append(ghost);
      ghost.animate([
        { transform: event.index === to ? moveTransform(from, to) : 'none', opacity: 1 },
        { transform: 'scale(.24)', opacity: 0 },
      ], { duration: 340, easing: 'ease-in' }).onfinish = () => ghost.remove();
    }
    animateBurst(game.position.scp.index, '.scp-token');
    if (mode !== 'chaos') return;
  }
  const fallen = new Set(move.falls?.map(fall => fall.from));
  for (const fall of move.falls ?? []) {
    if (reversed) {
      slidePiece(fall.hole, fall.from);
    } else {
      const piece = pieceNode(fall.piece);
      piece.classList.add('captured-piece', 'falling-piece');
      squareAt(fall.hole).append(piece);
      piece.animate([
        { transform: moveTransform(fall.from, fall.hole), opacity: 1, offset: 0 },
        { transform: 'none', opacity: 1, offset: .56 },
        { transform: 'translateY(18%) scale(.16)', opacity: 0, offset: 1 },
      ], { duration: 380, easing: 'ease-in' }).onfinish = () => piece.remove();
    }
  }
  if (move.craft) {
    if (!reversed) animateBurst(to, '.crafted-piece');
    return;
  }
  if (move.hit) {
    if (!reversed) animateBurst(move.hit.to, '.crafted-piece');
    return;
  }
  if (move.power) {
    if (move.power.kind === 'wind') {
      const end = move.power.destination;
      slidePiece(reversed ? end : to, reversed ? to : end);
      if (!reversed) {
        const gust = element('span', 'craft-gust');
        gust.setAttribute('aria-hidden', 'true');
        squareAt(end).append(gust);
        gust.animate(
          [{ transform: moveTransform(from, end), opacity: .9 }, { transform: 'scale(1.25)', opacity: 0 }],
          { duration: 320, easing: 'ease-out' }
        ).onfinish = () => gust.remove();
      }
    } else if (!reversed && move.power.kind === 'rock') animateBurst(to, '.wall-stone');
    else if (!reversed && move.power.kind === 'heal') animateBurst(to, '.crafted-piece');
    return;
  }
  if (move.duel === 'defender' && !reversed) {
    const ghost = pieceNode(move.before.board[from]);
    ghost.classList.add('captured-piece');
    squareAt(from).prepend(ghost);
    const fade = ghost.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(.65)' }], { duration: 240 });
    fade.onfinish = () => ghost.remove();
    return;
  }
  const canSlideTo = index => reversed || (
    !blasts.includes(index) && index !== strike?.killer && !spiderTurns?.some(step => step.bitten === index)
  );
  if (move.portal) {
    animatePortal(move, reversed);
  } else if (move.rolls) {
    animateBilliards(move, reversed);
  } else {
    if (!fallen.has(from) && !fogCovers(from) && !fogCovers(to) && canSlideTo(to)) {
      slidePiece(reversed ? to : from, reversed ? from : to);
    }
    if (rookFrom !== undefined && !fallen.has(rookFrom) && canSlideTo(rookTo)) {
      slidePiece(reversed ? rookTo : rookFrom, reversed ? rookFrom : rookTo);
    }
  }
  if (captured && !reversed && !fogCovers(capturedAt)) {
    const ghost = pieceNode(captured, colorOf(captured), move.before.crafted?.get(capturedAt));
    ghost.classList.add('captured-piece');
    squareAt(capturedAt).prepend(ghost);
    const fade = ghost.animate(
      [{ opacity: 1 }, { opacity: 0, transform: 'scale(.72)' }],
      { duration: 200, easing: 'ease-out' }
    );
    fade.onfinish = () => ghost.remove();
  }
  if (move.before.falling && !reversed) {
    animateRocks(move.before.falling);
  }
  if (spiderTurns) animateSpiders(spiderTurns, reversed);
  if (!reversed && move.reinforcement) {
    squareAt(move.reinforcement.to).querySelector('.piece')?.animate(
      [{ opacity: 0, transform: 'translateY(25%) scale(.75)' }, { opacity: 1, transform: 'none' }],
      { delay: 180, duration: 240, easing: 'ease-out', fill: 'backwards' }
    );
  }
  if (!reversed) {
    for (const index of blasts) animateBurst(index, '.blast-mark');
    if (strike) {
      animateBurst(strike.killer, '.strike-mark');
      animateBurst(strike.target, '.strike-mark');
    }
    if (move.hole !== undefined) {
      squareAt(move.hole).querySelector('.death-hole').animate(
        [{ transform: 'scale(.18)', opacity: .25 }, { transform: 'none', opacity: 1 }],
        { duration: 280, easing: 'ease-out' }
      );
    }
  }
}

function play(from, to, promotion, duelWinner, companion) {
  if (isParty()) {
    if (!duelWinner && game.requiresDuel(from, to)) {
      const { board } = game.position;
      const attackUnit = board[from];
      const defendUnit = board[to];
      const attacker = attackUnit.kind.toUpperCase();
      const defender = ({ 'scp-minion': 'b', 'realm-spider': 'n', soldier: 'p' })[defendUnit.kind] ?? defendUnit.kind;
      const appearances = [
        { label: colorName(attackUnit.side) + ' ' + (attackUnit.recipe?.name ?? pieceInfo[attackUnit.kind][1]), color: attackUnit.side },
        { label: defendUnit.side === 'boss' ? (defendUnit.scp ? 'SCP-' + defendUnit.scp : '미니언')
          : colorName(defendUnit.side) + ' ' + (defendUnit.recipe?.name ?? pieceInfo[defendUnit.kind][1]), color: defendUnit.side === 'boss' ? 'b' : defendUnit.side },
      ];
      const cpu = side => side === 'w' ? isComputer(attackUnit.side) : defendUnit.side === 'boss' || isComputer(defendUnit.side);
      startDuel(attacker, defender, winner => play(from, to, promotion, winner), cpu, appearances);
      return;
    }
    finishMove(game.play(from, to, promotion, duelWinner, undefined, companion));
    return;
  }
  if (game.pvp && !duelWinner) {
    const position = game.position;
    const option = legalMoves(position, from).find(candidate => candidate.to === to && candidate.promotion === promotion);
    const defender = option && position.board[option.capturedAt ?? to];
    if (defender && !holeFalls(position, option).some(fall => fall.from === from)) {
      startDuel(position.board[from], defender, winner => play(from, to, promotion, winner), isComputer);
      return;
    }
  }
  finishMove(game.play(from, to, promotion, duelWinner, companion));
}

function animateGlitchLine(from, to, kind) {
  const { size } = game;
  const visual = index => perspective === 'w' ? index : size ** 2 - 1 - index;
  const start = visual(from);
  const end = visual(to);
  const dx = end % size - start % size;
  const dy = Math.floor(end / size) - Math.floor(start / size);
  const rotation = 'rotate(' + Math.atan2(dy, dx) + 'rad)';
  const ray = element('span', 'glitch-ray ' + kind);
  ray.setAttribute('aria-hidden', 'true');
  ray.style.left = (start % size + .5) * 100 / size + '%';
  ray.style.top = (Math.floor(start / size) + .5) * 100 / size + '%';
  ray.style.width = Math.hypot(dx, dy) * 100 / size + '%';
  board.append(ray);
  ray.animate([
    { transform: rotation + ' scaleX(0)', opacity: 1 },
    { transform: rotation + ' scaleX(1)', opacity: 1, offset: .42 },
    { transform: rotation + ' scaleX(1)', opacity: 0 },
  ], { duration: 440 }).onfinish = () => ray.remove();
}

function animateBossAction(action) {
  if (!action) return;
  for (const attack of action.actions ?? []) animateBossAction(attack);
  if (action.realmEffect?.shifted) {
    board.animate([
      { filter: 'none' }, { filter: 'hue-rotate(75deg) contrast(1.3)' }, { filter: 'none' },
    ], { duration: 520, easing: 'ease-out' });
  }
  for (const { index } of action.scps ?? []) animateBurst(index, '.boss-scp-art');
  for (const effect of action.minionEffects ?? []) {
    animateBurst(effect.index, '.boss-scp-art');
    if (effect.movement) slidePiece(effect.movement.from, effect.movement.to);
  }
  if (action.demonAwakened) {
    board.animate([
      { transform: 'none', filter: 'none' },
      { transform: 'skew(-8deg, 4deg) scale(.95)', filter: 'hue-rotate(70deg) contrast(1.5)', offset: .25 },
      { transform: 'skew(6deg, -4deg) scale(1.02)', filter: 'hue-rotate(-65deg) contrast(1.25)', offset: .58 },
      { transform: 'none', filter: 'none' },
    ], { duration: 760, easing: 'ease-in-out' });
    board.querySelector('[data-boss-key="final-demon"]')?.animate([
      { transform: 'scale(.2)', opacity: 0 },
      { transform: 'scale(.2)', opacity: 0, offset: .36 },
      { transform: 'scale(1.14)', opacity: 1, offset: .8 },
      { transform: 'none', opacity: 1 },
    ], { duration: 870, easing: 'ease-out' });
  }
  if (action.kind === 'demonLaser' || action.kind === 'demonCross') {
    const endpoints = new Map();
    for (const target of action.strike) {
      const dy = Math.floor(target / game.size) - Math.floor(action.origin / game.size);
      const dx = target % game.size - action.origin % game.size;
      const direction = dy ? 'y' + Math.sign(dy) : 'x' + Math.sign(dx);
      const distance = Math.abs(dx) + Math.abs(dy);
      if (distance > (endpoints.get(direction)?.distance ?? 0)) endpoints.set(direction, { target, distance });
    }
    for (const { target } of endpoints.values()) animateGlitchLine(action.origin, target, 'laser');
  }
  if (action.kind === 'puppetThread' || action.kind === 'threadStorm') {
    for (const { from } of action.displaced) animateGlitchLine(action.origin, from, 'thread');
  }
  const movements = [[action.movement, 390], [action.machineMove, 260], [action.demonMove, 340]];
  for (const [motion, duration] of movements) {
    if (!motion) continue;
    const { from, to } = motion;
    animatePiece(squareAt(to)?.querySelector('.boss-art'), [
      { transform: moveTransform(from, to) + ' scale(.85)', opacity: ['blink', 'eclipse'].includes(action.kind) ? .25 : 1 },
      { transform: 'none', opacity: 1 },
    ], { duration, easing: 'cubic-bezier(.18,.76,.29,1)' });
    if (motion === action.machineMove) animateBurst(from, '.boss-gear');
  }
  for (const { from, to } of action.soldiers ?? []) {
    animatePiece(squareAt(to)?.querySelector('.boss-soldier'), [
      { transform: moveTransform(from, to) }, { transform: 'none' },
    ], { duration: 270, easing: 'ease-out' });
  }
  for (const index of action.spawned ?? []) animateBurst(index, '.boss-soldier');
  if (action.glyph) {
    for (const index of action.mathCells) {
      const symbol = element('span', 'otter-projectile', action.glyph);
      symbol.setAttribute('aria-hidden', 'true');
      squareAt(index).append(symbol);
      symbol.animate([
        { transform: moveTransform(action.origin, index) + ' scale(.4)', opacity: 0 },
        { transform: 'none', opacity: 1, offset: .7 },
        { transform: 'scale(1.35)', opacity: 0 },
      ], { duration: 460, easing: 'ease-out' }).onfinish = () => symbol.remove();
    }
  }
  for (const { from, to } of action.displaced ?? []) slidePiece(from, to);
}

function finishMove(move) {
  if (!move) return;
  if (mode === 'classic') ChessDog.follow(game, move, currentLegalMoves);
  const hitBoss = move.bossDamage !== undefined && !move.bossDefeated;
  focusedSquare = move.realmMove?.portal?.to ?? move.realmFall ?? move.gearWarp?.to ?? move.portal?.to
    ?? (move.hit || move.power || hitBoss ? move.from : move.to);
  const fall = move.falls?.find(event => event.from === move.from);
  if (fall) focusedSquare = fall.hole;
  selection = null;
  usingPower = false;
  selectedCompanion = undefined;
  render(true);
  if (isParty()) {
    if (!reducedMotion.matches) {
      if (hitBoss) {
        const token = move.before.board[move.to];
        const unit = ChessBosses.unitsOnBoard(game.position.boss).find(boss => boss.key === token.key);
        if (unit && (!move.bossAction?.machineMove || token.id !== 'machine') && (!move.bossAction?.demonMove || token.key !== 'final-demon')) animateBurst(unit.index, '.boss-art');
      } else if (move.realmMove?.portal || move.gearWarp) {
        const { from, to } = move.realmMove?.portal ?? move.gearWarp;
        animatePiece(squareAt(to)?.querySelector('.piece'), [
          { transform: moveTransform(move.from, to), opacity: 1 },
          { transform: moveTransform(from, to), opacity: .2, offset: .48 },
          { transform: 'none', opacity: .2, offset: .55 },
          { transform: 'none', opacity: 1 },
        ], { duration: 420 });
      } else if (squareAt(move.to)?.querySelector('.piece')) slidePiece(move.from, move.to);
      animateBossAction(move.bossAction);
    }
  } else animateMove(move);
  if (move.dogCaptured || move.animal) {
    beginBoardEncounter(move);
    return;
  }
  scheduleComputer();
}

function appendDog(tile) {
  tile.classList.add('dog-square');
  const token = element('span', 'dog-token', '🐶');
  token.setAttribute('aria-hidden', 'true');
  tile.append(token);
}

function appendAnimal(tile, animal) {
  tile.classList.add('animal-square');
  tile.classList.toggle('error-square', Boolean(animal.error));
  tile.style.setProperty('--animal-color', animal.color);
  const icon = element('span', 'animal-token', animal.icon);
  icon.setAttribute('aria-hidden', 'true');
  tile.append(icon);
}

function currentLegalMoves() {
  return isParty() ? game.moves() : legalMoves(game.position);
}

function beginBoardEncounter(move) {
  clearTimeout(computerTimer);
  boardEncounter = move;
  get('game-layout').inert = get('game-header').inert = true;
  renderDogNotice();
  renderCapturePanel();
  const { animal } = move;
  if (animal) {
    setTimeout(() => openCaptureBall(ChessCapture.animals[animal.id], partyLabel(animal.side), isComputer(animal.side)),
      reducedMotion.matches ? 0 : 240);
    return;
  }
  const visual = perspective === 'w' ? move.to : game.position.board.length - 1 - move.to;
  const size = game.size ?? 8;
  board.style.setProperty('--dog-x', (visual % size + .5) * 100 / size + '%');
  board.style.setProperty('--dog-y', (Math.floor(visual / size) + .5) * 100 / size + '%');
  board.classList.add('dog-rift');
  setTimeout(() => openDogArena(game.position.board, watching()), reducedMotion.matches ? 250 : 1250);
}

function closeBoardEncounter(result) {
  if (boardEncounter.animal) game.resolveCapture(result);
  else boardEncounter.dogResult = result;
  boardEncounter = null;
  board.classList.remove('dog-rift');
  get('game-layout').inert = get('game-header').inert = false;
  render(true);
  focusSquare(focusedSquare);
  scheduleComputer();
}

function canPlayComputer() {
  return computerTurn() && !boardEncounter && !restartDialog.open && !recipeDialog.open && !get('duel-dialog').open
    && game.status().type === 'active';
}

function playComputer() {
  if (!canPlayComputer()) return;
  const target = game.position.capture?.wild?.index ?? game.history.at(-1)?.dogSquare;
  const animalMove = target === undefined ? null : currentLegalMoves().find(option => option.to === target);
  const move = animalMove ?? (isParty() ? game.choose() : ChessComputer.chooseMove(game.position));
  if (move?.power) finishMove(game.power(move.from, move.to));
  else if (move?.fuse) {
    if (isParty()) play(move.from, move.to);
    else finishMove(game.fuse(move.from, move.to));
  }
  else if (move) play(move.from, move.to, move.promotion, undefined, move.companion);
}

function scheduleComputer() {
  clearTimeout(computerTimer);
  if ((watching() && spectatorPaused) || !canPlayComputer()) return;
  const current = game;
  const lastMove = game.history.at(-1);
  const dogJustAppeared = lastMove?.dogSince === game.history.length;
  const delay = dogJustAppeared ? 2300 : watching() ? 850 : 360;
  computerTimer = setTimeout(() => {
    if (current === game && (!watching() || !spectatorPaused)) playComputer();
  }, delay);
}

function locateOnBoard(target) {
  if (target === undefined) return;
  squareAt(target)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  focusSquare(target);
}

get('dog-locate').addEventListener('click', () => locateOnBoard(game.history.at(-1)?.dogSquare));
get('capture-locate').addEventListener('click', () => locateOnBoard(game.position.capture?.wild?.index));
get('capture-roster').addEventListener('click', event => {
  const control = event.target.closest('button[data-companion]:enabled');
  if (!control) return;
  const id = control.dataset.companion;
  selectedCompanion = selectedCompanion === id ? undefined : id;
  render();
  focusSquare(focusedSquare);
});

spectatorToggle.addEventListener('click', () => {
  spectatorPaused = !spectatorPaused;
  render(true);
  scheduleComputer();
});

spectatorStep.addEventListener('click', () => {
  if (watching() && spectatorPaused) playComputer();
});

function openPromotion(from, to, options) {
  const choices = options.map(({ promotion }) => {
    const button = element('button');
    button.type = 'button';
    button.dataset.promotion = promotion;
    button.append(pieceNode(promotion, game.position.turn), element('span', '', pieceInfo[promotion][1]));
    return button;
  });
  pendingPromotion = { from, to };
  get('promotion-options').replaceChildren(...choices);
  promotionDialog.showModal();
}

function selectSquare(index) {
  const { position } = game;
  if (computerTurn() || game.status().type !== 'active') return;
  if (isParty()) {
    if (usingPower) {
      finishMove(game.power(selection, index));
      return;
    }
    if (game.fusion(selection, index)) {
      play(selection, index);
      return;
    }
    const options = selection === null ? [] : game.moves(selection).filter(move => move.to === index && move.companion === selectedCompanion);
    if (options[0]?.promotion) openPromotion(selection, index, options);
    else if (options.length) play(selection, index, undefined, undefined, selectedCompanion);
    else {
      selection = position.board[index]?.side === position.turn && selection !== index ? index : null;
      render();
    }
    return;
  }
  if (usingPower) {
    finishMove(game.power(selection, index));
    return;
  }
  if (position.crafted && selection !== null && selection !== index) {
    const fusion = game.fuse(selection, index);
    if (fusion) {
      finishMove(fusion);
      return;
    }
  }
  const options = selection === null ? [] : legalMoves(position, selection).filter(move => move.to === index && move.companion === selectedCompanion);
  if (options.length && options[0].promotion) {
    openPromotion(selection, index, options);
  } else if (options.length) {
    play(selection, index, undefined, undefined, selectedCompanion);
  } else {
    const piece = position.board[index];
    selection = index !== selection && piece && !position.stunned?.has(index)
      && position.scp?.frozen !== index && !position.scp?.paralyzed?.has(index) && colorOf(piece) === position.turn
      ? index
      : null;
    render();
  }
}

zoomOut.addEventListener('click', () => setBoardZoom(boardZoom - zoomStep));
zoomReset.addEventListener('click', () => setBoardZoom(defaultZoom));
zoomIn.addEventListener('click', () => setBoardZoom(boardZoom + zoomStep));

board.addEventListener('click', event => {
  const target = event.target.closest('.square');
  if (!target) return;
  focusSquare(Number(target.dataset.index));
  selectSquare(focusedSquare);
});

board.addEventListener('keydown', event => {
  const size = isParty() ? game.size : 8;
  const directions = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
  const direction = directions[event.key];
  if (event.key === 'Escape' && (selection !== null || selectedCompanion)) {
    if (usingPower) usingPower = false;
    else if (selectedCompanion) selectedCompanion = undefined;
    else selection = null;
    render();
  }
  if (!direction) return;
  event.preventDefault();
  const last = size ** 2 - 1;
  const visual = perspective === 'w' ? focusedSquare : last - focusedSquare;
  let y = Math.floor(visual / size);
  let x = visual % size;
  do {
    y += direction[0];
    x += direction[1];
    if (y < 0 || y >= size || x < 0 || x >= size) return;
  } while (isParty() && game.cell(y, x) === -1);
  const next = y * size + x;
  focusSquare(perspective === 'w' ? next : last - next, true);
});

get('promotion-options').addEventListener('click', event => {
  const choice = event.target.closest('[data-promotion]');
  if (choice) promotionDialog.close(choice.dataset.promotion);
});
promotionDialog.addEventListener('close', () => {
  const choice = promotionDialog.returnValue;
  promotionDialog.returnValue = '';
  if (pendingPromotion && choice) play(pendingPromotion.from, pendingPromotion.to, choice);
  pendingPromotion = null;
});

undo.addEventListener('click', () => {
  const move = game.history.at(-1);
  if (!game.undo()) return;
  clearTimeout(computerTimer);
  let paired = false;
  while (computerTurn() && game.history.length > 0) {
    game.undo();
    paired = true;
  }
  selection = null;
  usingPower = false;
  selectedCompanion = undefined;
  render(true);
  if (isParty()) {
    if (!paired && !reducedMotion.matches && move.bossDamage === undefined && !move.gearWarp && !move.bossAction?.movement) slidePiece(move.to, move.from);
  } else if (!paired) animateMove(move, true);
  if (undo.disabled) focusSquare(focusedSquare);
  scheduleComputer();
});
get('flip').addEventListener('click', () => {
  perspective = opposite(perspective);
  render();
});

function renderRecipes() {
  const first = recipePicker.value;
  const rows = [...ChessCraft.recipes.values()].filter(recipe => recipe.first === first).map(recipe => {
    const row = element('li');
    const copy = element('div', 'recipe-copy');
    copy.append(
      element('strong', '', ChessCraft.families[recipe.first].name + ' + ' + ChessCraft.families[recipe.second].name),
      element('span', 'recipe-result', recipe.name),
      element('p', '', recipe.movement + ' · ' + recipe.technique),
      element('p', '', 'HP ' + recipe.hp + ' · 피해 ' + recipe.damage + ' · ' + recipe.ability.name
        + (recipe.ability.detail ? ' · ' + recipe.ability.detail : '')),
    );
    row.append(ChessCraftArt.create(recipe, 'w'), copy);
    return row;
  });
  get('recipe-list').replaceChildren(...rows);
  get('recipe-list').scrollTop = 0;
}

recipePicker.append(...Object.entries(ChessCraft.families).map(([id, family]) => {
  const option = element('option', '', family.name);
  option.value = id;
  return option;
}));
recipePicker.addEventListener('change', renderRecipes);
get('open-recipes').addEventListener('click', () => {
  renderRecipes();
  recipeDialog.showModal();
  clearTimeout(computerTimer);
});
recipeDialog.addEventListener('close', scheduleComputer);
powerButton.addEventListener('click', () => {
  usingPower = !usingPower;
  render();
  focusSquare(selection);
});

function updateMatchSettings() {
  const count = Number(playerPicker.value);
  opponentPicker.options[0].textContent = count + '인 대전';
  applyMatchSettings.disabled = modePicker.value === mode && opponentPicker.value === opponent && count === playerCount;
}

function syncMatchSettings() {
  modePicker.value = mode;
  opponentPicker.value = opponent;
  playerPicker.value = String(playerCount);
  updateMatchSettings();
}

function reset(settings) {
  clearTimeout(computerTimer);
  ({ mode, opponent, scpChoice, playerCount, bossChoice } = settings);
  syncMatchSettings();
  scpPicker.value = scpChoice;
  bossPicker.value = bossChoice;
  spectatorPaused = false;
  game = playerCount > 2 || ['boss', 'siege'].includes(mode) ? new ChessMultiplayer.MultiChess(playerCount, {
    mode, scp: scpChoice, boss: mode === 'siege' ? 'all' : mode === 'boss' ? bossChoice : null,
  }) : new Chess(undefined, {
    capture: mode === 'capture',
    chaos: mode === 'chaos',
    walls: mode === 'walls',
    mines: mode === 'mines',
    billiards: mode === 'billiards',
    killer: mode === 'killer',
    spiders: mode === 'spiders',
    portals: mode === 'portals',
    reinforcements: mode === 'reinforcements',
    pvp: mode === 'pvp',
    crafting: mode === 'crafting',
    holes: mode === 'holes',
    scp: hasScp() ? scpChoice : null,
  });
  perspective = 'w';
  selection = null;
  usingPower = false;
  selectedCompanion = undefined;
  focusedSquare = playerCount === 7
    ? game.position.board.findIndex(unit => unit?.side === 'w' && unit.kind === 'p')
    : isParty() ? game.size * (game.size - 2) + Math.floor(game.size / 2) : 52;
  render(true);
  focusSquare(focusedSquare);
  scheduleComputer();
}
function requestNewGame(changes = {}) {
  pendingGame = { mode, opponent, scpChoice, playerCount, bossChoice, ...changes };
  if (!game.history.length) reset(pendingGame);
  else {
    clearTimeout(computerTimer);
    updateText('restart-title', Object.keys(changes).length ? '설정을 바꾸고 새 게임을 시작할까요?' : '새 게임을 시작할까요?');
    updateText('restart-detail', '현재 대국의 기보가 지워집니다.');
    restartDialog.returnValue = '';
    restartDialog.showModal();
  }
}
matchSettings.addEventListener('change', updateMatchSettings);
matchSettings.addEventListener('submit', event => {
  event.preventDefault();
  if (applyMatchSettings.disabled) return;
  requestNewGame({ mode: modePicker.value, opponent: opponentPicker.value, playerCount: Number(playerPicker.value) });
});
bossPicker.append(...Object.entries(ChessMultiplayer.bosses).map(([id, boss]) => {
  const option = element('option', '', boss.difficulty + ' · ' + boss.name);
  option.value = id;
  return option;
}));
const otterSkillList = get('otter-skill-list');
for (const [index, skills] of [ChessOtter.profile.skills, ChessOtter.profile.phaseTwo].entries()) {
  const phase = element('section');
  const list = element('ol');
  for (const id of skills) {
    const skill = ChessOtter.skills[id];
    const row = element('li');
    row.append(element('strong', '', skill.glyph + ' ' + skill.title), element('span', '', skill.description));
    list.append(row);
  }
  phase.append(element('h3', '', (index + 1) + '페이즈'), list);
  otterSkillList.append(phase);
}
bossPicker.addEventListener('change', () => {
  const requestedBoss = bossPicker.value;
  bossPicker.value = bossChoice;
  if (requestedBoss !== bossChoice) requestNewGame({ bossChoice: requestedBoss });
});
scpPicker.append(...ChessScp.ids.map(id => {
  const option = element('option', '', 'SCP-' + id + ' · ' + ChessScp.catalog[id].name);
  option.value = id;
  return option;
}));
scpPicker.addEventListener('change', () => {
  const requestedScp = scpPicker.value;
  scpPicker.value = scpChoice;
  if (requestedScp !== scpChoice) requestNewGame({ scpChoice: requestedScp });
});
get('restart').addEventListener('click', () => requestNewGame());
restartDialog.addEventListener('close', () => {
  if (restartDialog.returnValue === 'restart') reset(pendingGame);
  else {
    syncMatchSettings();
    scheduleComputer();
  }
});

syncMatchSettings();
scpPicker.value = scpChoice;
bossPicker.value = bossChoice;
render(true);
