'use strict';

const { Chess, colorOf, legalMoves, legalFusions, legalPowers, craftHp, holeFalls, name, opposite } = ChessRules;
const get = id => document.getElementById(id);
const board = get('board');
const squareAt = index => board.querySelector('[data-index="' + index + '"]');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const modePicker = get('game-mode');
const opponentPicker = get('opponent');
const modeNotice = get('mode-notice');
const scpPicker = get('scp-kind');
const undo = get('undo');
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
const colorName = color => color === 'w' ? '백' : '흑';
const colorClass = color => color === 'w' ? 'white' : 'black';
const startDuel = ChessDuels.connect(get('duel-dialog'), { pieceNode, describe, colorOf });

let game = new Chess();
let mode = 'classic';
let nextMode = mode;
let scpChoice = '096';
let nextScpChoice = scpChoice;
let opponent = 'local';
let nextOpponent = opponent;
let computerTimer;
let perspective = 'w';
let selection = null;
let usingPower = false;
let focusedSquare = 52;
let pendingPromotion = null;

function computerTurn() {
  return opponent === 'ai' && game.position.turn === 'b';
}

function fogCovers(index) {
  return mode === 'fog' && index >= 24 && index < 40;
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

function renderPlayer(id, color, status) {
  const player = get(id);
  const active = status.type === 'active' && color === game.position.turn;
  player.classList.toggle('active', active);

  const avatar = element('span', 'player-avatar ' + colorClass(color));
  avatar.append(pieceNode('k', color));
  const playerName = colorName(color) + (opponent === 'ai' && color === 'b' ? ' AI' : '');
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
  board.classList.toggle('fog-board', mode === 'fog');

  for (let visual = 0; visual < 64; visual++) {
    const index = perspective === 'w' ? visual : 63 - visual;
    const fogged = fogCovers(index);
    const piece = fogged ? null : position[index];
    const recipe = game.position.crafted?.get(index);
    const hp = craftHp(game.position, index);
    const frozen = scp?.frozen === index;
    const stunTurns = piece && (stunned?.get(index) ?? (frozen ? 1 : null));
    const scpHere = scp?.index === index;
    const scpSpill = !scpHere && scp?.blocked.has(index);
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
    squareButton.classList.toggle('scp-affected', Boolean(last?.scpEffect?.cells.includes(index)));
    squareButton.classList.toggle('fusion-result', last?.craft !== undefined && last.to === index);
    squareButton.classList.toggle('capture', Boolean(!fogged && option && (piece || spiderHere || option.capturedAt !== undefined)));
    const description = [
      coordinate,
      fogged && '안개 속',
      wall && '돌벽',
      hole && '구멍',
      scpHere && 'SCP-' + scp.id,
      scpSpill && 'SCP 웅덩이',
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
      option && (spiderHere ? '거미 잡기 가능' : '이동 가능'),
      risky && '이동하면 구멍에 빠짐',
    ].filter(Boolean);
    squareButton.setAttribute('aria-label', description.join(' '));
    if (piece && !stunTurns && colorOf(piece) === turn && status.type === 'active' && !computerTurn()) {
      squareButton.setAttribute('aria-pressed', String(index === selection));
    }
    if (piece) squareButton.append(pieceNode(piece, colorOf(piece), recipe));
    if (scpHere || scpSpill) {
      const marker = element('span', scpHere ? 'scp-token' : 'scp-spill', scpHere ? ChessScp.catalog[scp.id].icon : undefined);
      if (scpHere) marker.dataset.scp = scp.id;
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
    updateText('status-title', '흑 AI 차례');
    updateText('status-detail', 'AI가 수를 고르고 있어요.');
  } else {
    updateText('status-title', colorName(turn) + ' 차례');
    updateText('status-detail', status.check ? '체크! 킹을 지키세요.' : '기물을 선택해 수를 두세요.');
  }
}

function renderHistory() {
  const { history } = game;
  const list = get('history-list');
  const rows = [];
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
    scp: scpEffect
      ? 'SCP-' + scpEffect.id + ' · ' + scpEffect.name + ' · ' + scpEffect.cells.map(name).join(', ')
      : scp && 'SCP-' + scp.id + ' · ' + name(scp.index) + ' · ' + ChessScp.catalog[scp.id].description,
  };
  updateText('mode-notice', message[mode]);
}

function render(changed = false) {
  const moves = legalMoves(game.position);
  const status = game.status(moves);
  renderBoard(status.type === 'active' ? moves : [], status);
  get('craft-tools').hidden = mode !== 'crafting';
  get('scp-tools').hidden = mode !== 'scp';
  if (mode === 'scp') get('scp-source').href = 'https://scp-wiki.wikidot.com/scp-' + scpChoice;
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

function focusSquare(index) {
  focusedSquare = index;
  const target = squareAt(index);
  const previous = board.querySelector('[tabindex="0"]');
  if (previous) previous.tabIndex = -1;
  target.tabIndex = 0;
  target.focus({ preventScroll: true });
}

function moveTransform(from, to) {
  const direction = perspective === 'w' ? 1 : -1;
  const columns = (from % 8 - to % 8) * direction;
  const rows = (Math.floor(from / 8) - Math.floor(to / 8)) * direction;
  return 'translate(' + columns * 12.5 + 'cqw, ' + rows * 12.5 + 'cqw)';
}

function animatePiece(piece, frames, options) {
  piece.classList.add('in-motion');
  const slide = piece.animate(frames, options);
  slide.onfinish = () => piece.classList.remove('in-motion');
}

function slidePiece(from, to) {
  const piece = squareAt(to).querySelector('.piece');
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
  if (move.scpEffect) {
    if (reversed) return;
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
    return;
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
  if (mode === 'walls' && !reversed) {
    animateRocks(move.before.falling);
  }
  if (spiderTurns) animateSpiders(spiderTurns, reversed);
  if (!reversed && move.reinforcement) {
    squareAt(move.reinforcement.to).querySelector('.piece').animate(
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

function play(from, to, promotion, duelWinner) {
  if (mode === 'pvp' && !duelWinner) {
    const position = game.position;
    const option = legalMoves(position, from).find(candidate => candidate.to === to && candidate.promotion === promotion);
    const defender = option && position.board[option.capturedAt ?? to];
    if (defender) {
      startDuel(position.board[from], defender, winner => play(from, to, promotion, winner), opponent === 'ai');
      return;
    }
  }
  finishMove(game.play(from, to, promotion, duelWinner));
}

function finishMove(move) {
  if (!move) return;
  focusedSquare = move.portal?.to ?? (move.hit || move.power ? move.from : move.to);
  const fall = move.falls?.find(event => event.from === move.from);
  if (fall) focusedSquare = fall.hole;
  selection = null;
  usingPower = false;
  render(true);
  animateMove(move);
  scheduleComputer();
}

function scheduleComputer() {
  clearTimeout(computerTimer);
  if (!computerTurn() || restartDialog.open || game.status().type !== 'active') return;
  const current = game;
  computerTimer = setTimeout(() => {
    if (current !== game || !computerTurn() || restartDialog.open) return;
    const move = ChessComputer.chooseMove(game.position);
    if (move?.power) finishMove(game.power(move.from, move.to));
    else if (move?.fuse) finishMove(game.fuse(move.from, move.to));
    else if (move) play(move.from, move.to, move.promotion);
  }, 360);
}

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
  const options = selection === null ? [] : legalMoves(position, selection).filter(move => move.to === index);
  if (options.length && options[0].promotion) {
    openPromotion(selection, index, options);
  } else if (options.length) {
    play(selection, index);
  } else {
    const piece = position.board[index];
    selection = index !== selection && piece && !position.stunned?.has(index)
      && position.scp?.frozen !== index && colorOf(piece) === position.turn
      ? index
      : null;
    render();
  }
}

board.addEventListener('click', event => {
  const target = event.target.closest('.square');
  if (!target) return;
  focusSquare(Number(target.dataset.index));
  selectSquare(focusedSquare);
});

board.addEventListener('keydown', event => {
  const directions = { ArrowUp: -8, ArrowDown: 8, ArrowLeft: -1, ArrowRight: 1 };
  const delta = directions[event.key];
  if (event.key === 'Escape' && selection !== null) {
    if (usingPower) usingPower = false;
    else selection = null;
    render();
  }
  if (delta === undefined) return;
  event.preventDefault();
  const visual = perspective === 'w' ? focusedSquare : 63 - focusedSquare;
  const next = visual + delta;
  if (next < 0 || next >= 64 || (Math.abs(delta) === 1 && Math.floor(next / 8) !== Math.floor(visual / 8))) return;
  focusSquare(perspective === 'w' ? next : 63 - next);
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
  const paired = computerTurn() && game.history.length > 0;
  if (paired) game.undo();
  selection = null;
  usingPower = false;
  render(true);
  if (!paired) animateMove(move, true);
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
});
powerButton.addEventListener('click', () => {
  usingPower = !usingPower;
  render();
  focusSquare(selection);
});

function reset() {
  clearTimeout(computerTimer);
  mode = nextMode;
  modePicker.value = mode;
  opponent = nextOpponent;
  opponentPicker.value = opponent;
  scpChoice = nextScpChoice;
  scpPicker.value = scpChoice;
  game = new Chess(undefined, {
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
    scp: mode === 'scp' ? scpChoice : null,
  });
  perspective = 'w';
  selection = null;
  usingPower = false;
  focusedSquare = 52;
  render(true);
  focusSquare(focusedSquare);
}
function requestNewGame(requestedMode = mode, requestedOpponent = opponent, requestedScp = scpChoice) {
  nextMode = requestedMode;
  nextOpponent = requestedOpponent;
  nextScpChoice = requestedScp;
  if (!game.history.length) reset();
  else {
    clearTimeout(computerTimer);
    const changed = mode !== nextMode || opponent !== nextOpponent || scpChoice !== nextScpChoice;
    updateText('restart-title', changed ? '설정을 바꾸고 새 게임을 시작할까요?' : '새 게임을 시작할까요?');
    restartDialog.returnValue = '';
    restartDialog.showModal();
  }
}
modePicker.addEventListener('change', () => {
  const requestedMode = modePicker.value;
  modePicker.value = mode;
  if (requestedMode !== mode) requestNewGame(requestedMode);
});
opponentPicker.addEventListener('change', () => {
  const requestedOpponent = opponentPicker.value;
  opponentPicker.value = opponent;
  if (requestedOpponent !== opponent) requestNewGame(mode, requestedOpponent);
});
scpPicker.append(...ChessScp.ids.map(id => {
  const option = element('option', '', 'SCP-' + id + ' · ' + ChessScp.catalog[id].name);
  option.value = id;
  return option;
}));
scpPicker.addEventListener('change', () => {
  const requestedScp = scpPicker.value;
  scpPicker.value = scpChoice;
  if (requestedScp !== scpChoice) requestNewGame(mode, opponent, requestedScp);
});
get('restart').addEventListener('click', () => requestNewGame());
restartDialog.addEventListener('close', () => {
  if (restartDialog.returnValue === 'restart') reset();
  else scheduleComputer();
});

modePicker.value = mode;
opponentPicker.value = opponent;
scpPicker.value = scpChoice;
render(true);
