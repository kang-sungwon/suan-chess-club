'use strict';

const { Chess, colorOf, legalMoves, name, opposite } = ChessRules;
const get = id => document.getElementById(id);
const board = get('board');
const squareAt = index => board.querySelector('[data-index="' + index + '"]');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const modePicker = get('game-mode');
const modeNotice = get('mode-notice');
const undo = get('undo');
const promotionDialog = get('promotion-dialog');
const restartDialog = get('restart-dialog');
const pieceInfo = {
  k: ['♚', '킹'],
  q: ['♛', '퀸'],
  r: ['♜', '룩'],
  b: ['♝', '비숍'],
  n: ['♞', '나이트'],
  p: ['♟', '폰'],
};
const drawReasons = {
  stalemate: '스테일메이트',
  material: '체크메이트에 필요한 기물 부족',
  fifty: '50수 규칙',
  repetition: '같은 포지션 3회 반복',
};
const colorName = color => color === 'w' ? '백' : '흑';
const colorClass = color => color === 'w' ? 'white' : 'black';

let game = new Chess();
let mode = 'classic';
let nextMode = mode;
let perspective = 'w';
let selection = null;
let focusedSquare = 52;
let pendingPromotion = null;

function fogCovers(index) {
  return mode === 'fog' && index >= 24 && index < 40;
}

function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

function pieceNode(piece, color = colorOf(piece)) {
  const icon = element('span', 'piece ' + colorClass(color), pieceInfo[piece.toLowerCase()][0]);
  icon.setAttribute('aria-hidden', 'true');
  return icon;
}

function describe(piece) {
  return colorName(colorOf(piece)) + ' ' + pieceInfo[piece.toLowerCase()][1];
}

function renderPlayer(id, color, status) {
  const player = get(id);
  const active = status.type === 'active' && color === game.position.turn;
  player.classList.toggle('active', active);

  const avatar = element('span', 'player-avatar ' + colorClass(color));
  avatar.append(pieceNode('k', color));
  const label = element('span', 'player-name', colorName(color));
  if (active) label.setAttribute('aria-label', colorName(color) + ' 차례');

  const taken = game.history
    .filter(move => move.before.turn === color && move.captured && !fogCovers(move.capturedAt ?? move.to))
    .map(move => move.captured);
  const captures = element('span', 'captures');
  if (taken.length) {
    captures.setAttribute('role', 'img');
    captures.setAttribute('aria-label', '잡은 기물 ' + taken.map(describe).join(', '));
    captures.append(...taken.map(piece => pieceNode(piece)));
  }
  player.replaceChildren(avatar, label, captures);
}

function renderBoard(moves, status) {
  const hadFocus = board.contains(document.activeElement);
  const destinations = new Map(moves.filter(move => move.from === selection).map(move => [move.to, move]));
  const last = game.history.at(-1);
  const fragment = document.createDocumentFragment();
  const { board: position, turn, walls, falling } = game.position;
  board.classList.toggle('fog-board', mode === 'fog');

  for (let visual = 0; visual < 64; visual++) {
    const index = perspective === 'w' ? visual : 63 - visual;
    const fogged = fogCovers(index);
    const piece = fogged ? null : position[index];
    const wall = walls?.has(index);
    const warning = status.type === 'active' && falling?.has(index);
    const coordinate = name(index);
    const option = destinations.get(index);
    const squareButton = element('button', 'square');
    squareButton.type = 'button';
    squareButton.dataset.square = coordinate;
    squareButton.dataset.index = index;
    squareButton.tabIndex = index === focusedSquare ? 0 : -1;
    squareButton.classList.toggle('dark', (Math.floor(visual / 8) + visual % 8) % 2 === 1);
    squareButton.classList.toggle('last', !fogged && (index === last?.from || index === last?.to));
    squareButton.classList.toggle('fogged', fogged);
    squareButton.classList.toggle('wall-square', Boolean(wall));
    squareButton.classList.toggle('rock-warning', Boolean(warning));
    squareButton.classList.toggle('selected', index === selection);
    squareButton.classList.toggle('checked', status.check && piece === (turn === 'w' ? 'K' : 'k'));
    squareButton.classList.toggle('reachable', Boolean(option));
    squareButton.classList.toggle('capture', Boolean(!fogged && option && (piece || option.capturedAt !== undefined)));
    const description = [
      coordinate,
      fogged && '안개 속',
      wall && '돌벽',
      warning && '낙석 예정',
      piece && describe(piece),
      option && '이동 가능',
    ].filter(Boolean);
    squareButton.setAttribute('aria-label', description.join(' '));
    if (piece && colorOf(piece) === turn && status.type === 'active') {
      squareButton.setAttribute('aria-pressed', String(index === selection));
    }
    if (piece) squareButton.append(pieceNode(piece));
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
  const winner = opposite(turn);
  const icon = get('turn-icon');
  icon.closest('.status-card').classList.toggle('alert', status.check || status.type !== 'active');
  icon.replaceChildren(pieceNode('k', status.type === 'checkmate' ? winner : turn));

  if (status.type === 'checkmate') {
    updateText('status-title', colorName(winner) + ' 승리');
    updateText('status-detail', '체크메이트');
  } else if (status.type !== 'active') {
    updateText('status-title', '무승부');
    updateText('status-detail', drawReasons[status.type]);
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
      const label = move && (fogCovers(move.from) || fogCovers(move.to) ? '안개 속' : move.san);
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

function render(changed = false) {
  const moves = legalMoves(game.position);
  const status = game.status(moves);
  renderBoard(status.type === 'active' ? moves : [], status);
  if (changed) {
    renderStatus(status);
    renderHistory();
    modeNotice.hidden = mode === 'classic' || (mode === 'walls' && status.type !== 'active');
    if (!modeNotice.hidden) {
      const message = mode === 'fog'
        ? '4·5번째 줄의 기물은 안개에 가려집니다. 안개 속에서도 수를 둘 수 있어요.'
        : '낙석 경고 ' + game.position.falling.size + '곳 · 경고 칸에도 이동할 수 있어요. 수를 두면 빈 경고 칸에 돌벽이 생깁니다.';
      updateText('mode-notice', message);
    }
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

function slidePiece(from, to) {
  const piece = squareAt(to).querySelector('.piece');
  const direction = perspective === 'w' ? 1 : -1;
  const columns = (from % 8 - to % 8) * direction;
  const rows = (Math.floor(from / 8) - Math.floor(to / 8)) * direction;
  const start = 'translate(' + columns * 12.5 + 'cqw, ' + rows * 12.5 + 'cqw)';
  piece.classList.add('in-motion');
  const slide = piece.animate(
    [{ transform: start }, { transform: 'none' }],
    { duration: 240, easing: 'cubic-bezier(.2, .65, .35, 1)' }
  );
  slide.onfinish = () => piece.classList.remove('in-motion');
}

function animateMove(move, reversed = false) {
  if (reducedMotion.matches) return;
  const { from, to, rookFrom, rookTo, captured, capturedAt = to } = move;
  if (!fogCovers(from) && !fogCovers(to)) {
    slidePiece(reversed ? to : from, reversed ? from : to);
  }
  if (rookFrom !== undefined) {
    slidePiece(reversed ? rookTo : rookFrom, reversed ? rookFrom : rookTo);
  }
  if (captured && !reversed && !fogCovers(capturedAt)) {
    const ghost = pieceNode(captured);
    ghost.classList.add('captured-piece');
    squareAt(capturedAt).prepend(ghost);
    const fade = ghost.animate(
      [{ opacity: 1 }, { opacity: 0, transform: 'scale(.72)' }],
      { duration: 200, easing: 'ease-out' }
    );
    fade.onfinish = () => ghost.remove();
  }
  if (mode === 'walls' && !reversed) {
    board.querySelectorAll('.wall-stone').forEach((stone, index) => stone.animate(
      [{ opacity: 0, transform: 'translateY(-80%) scale(1.2)' }, { opacity: 1, transform: 'none' }],
      { duration: 250, delay: index * 18, fill: 'backwards', easing: 'ease-in' }
    ));
  }
}

function play(from, to, promotion) {
  const move = game.play(from, to, promotion);
  if (!move) return;
  focusedSquare = to;
  selection = null;
  render(true);
  animateMove(move);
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
  if (game.status().type !== 'active') return;
  const options = selection === null ? [] : legalMoves(position, selection).filter(move => move.to === index);
  if (options.length && options[0].promotion) {
    openPromotion(selection, index, options);
  } else if (options.length) {
    play(selection, index);
  } else {
    const piece = position.board[index];
    selection = index !== selection && piece && colorOf(piece) === position.turn ? index : null;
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
    selection = null;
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
  selection = null;
  render(true);
  animateMove(move, true);
  if (undo.disabled) focusSquare(focusedSquare);
});
get('flip').addEventListener('click', () => {
  perspective = opposite(perspective);
  render();
});
function reset() {
  mode = nextMode;
  modePicker.value = mode;
  game = new Chess(undefined, { walls: mode === 'walls' });
  perspective = 'w';
  selection = null;
  focusedSquare = 52;
  render(true);
  focusSquare(focusedSquare);
}
function requestNewGame(requestedMode) {
  nextMode = requestedMode;
  if (!game.history.length) reset();
  else {
    updateText('restart-title', mode === nextMode ? '새 게임을 시작할까요?' : '모드를 바꾸고 새 게임을 시작할까요?');
    restartDialog.returnValue = '';
    restartDialog.showModal();
  }
}
modePicker.addEventListener('change', () => {
  const requestedMode = modePicker.value;
  modePicker.value = mode;
  if (requestedMode !== mode) requestNewGame(requestedMode);
});
get('restart').addEventListener('click', () => requestNewGame(mode));
restartDialog.addEventListener('close', () => {
  if (restartDialog.returnValue === 'restart') reset();
});

modePicker.value = mode;
render(true);
