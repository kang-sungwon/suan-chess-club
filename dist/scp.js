'use strict';

const ChessScp = (() => {
  const entries = [
    ['096', '위협 제거', '✷', '자신을 공격할 수 있는 기물을 모두 제거합니다.'],
    ['173', '정지', '⏸', '주변의 상대 기물 하나를 다음 차례 동안 움직이지 못하게 합니다.'],
    ['049', '편 바꾸기', '✚', '매 세 번째 수에 주변 상대 폰 하나를 내 편으로 바꿉니다.', 3],
    ['106', '끌어당기기', '◉', '주변 상대 기물 하나를 자신 쪽으로 한 칸 끌어당깁니다.'],
    ['999', '튕겨내기', '✺', '주변 아군 기물 하나를 자신에게서 한 칸 멀리 밀어냅니다.'],
    ['914', '변환', '⚙', '주변 아군 폰 하나를 나이트로 변환합니다.'],
    ['294', '웅덩이', '◒', '주변 빈칸에 다음 차례 동안 길을 막는 웅덩이를 만듭니다.'],
    ['500', '폰 되살리기', '✿', '방금 잡힌 폰을 빈 시작 칸에 되살립니다.'],
    ['860', '공간 이동', '◈', '바로 옆 기물 하나를 4번째 줄의 다른 빈칸으로 옮깁니다.'],
    ['682', '포식', '⬟', '매 세 번째 수에 주변에서 가장 강한 기물 하나를 제거합니다.', 3],
    ['701', '저주받은 연극', '☾', '매 세 번째 수에 같은 줄과 열의 기물을 양쪽 모두 한 차례씩 마비시킵니다.', 3],
    ['001', '주홍 왕', '♛', '네 수마다 예고한 5×5 범위의 기물을 킹까지 모두 제거합니다.', 4],
  ];
  const ids = entries.map(([id]) => id);
  const catalog = Object.fromEntries(entries.map(([id, name, icon, description, interval]) =>
    [id, { name, icon, description, interval: interval ?? 1 }]
  ));
  const rankFour = [35, 36, 34, 37, 33, 38, 32, 39];
  const row = index => Math.floor(index / 8);
  const file = index => index % 8;
  const distance = (a, b, geometry) => Math.max(Math.abs(geometry.row(a) - geometry.row(b)), Math.abs(geometry.file(a) - geometry.file(b)));
  const side = piece => piece === piece.toUpperCase() ? 'w' : 'b';
  const pieceFor = (kind, color) => color === 'w' ? kind.toUpperCase() : kind;
  const pieceValue = { p: 1, n: 3, b: 3, r: 5, q: 9 };

  const standard = {
    row, file, side, pieceFor, kind: piece => piece.toLowerCase(), valid: index => index >= 0 && index < 64,
    at: (y, x) => x < 0 || x > 7 || y < 0 || y > 7 ? -1 : y * 8 + x,
    pawnHomes: owner => Array.from({ length: 8 }, (_, file) => (owner === 'w' ? 48 : 8) + file),
    promotes: (piece, to) => side(piece) === 'w' ? row(to) === 0 : row(to) === 7,
    player: Boolean,
  };

  function start(id, board, candidates = rankFour) {
    if (!Object.hasOwn(catalog, id)) return null;
    const index = candidates.find(square => !board[square]);
    return index === undefined ? null : { id, index, ply: 0, blocked: new Set([index]), frozen: null };
  }

  function nextTurn(scp, board, mover, geometry = standard) {
    const ply = scp.ply + 1;
    const next = { ...scp, ply, blocked: new Set([scp.index]), frozen: null };
    if (scp.id === '001') {
      next.danger = ply % 4 === 3
        ? Array.from({ length: board?.length ?? 64 }, (_, index) => index).filter(index => geometry.valid(index) && index !== scp.index && distance(index, scp.index, geometry) <= 2)
        : [];
    }
    if (scp.paralyzed) {
      next.paralyzed = new Set([...scp.paralyzed].filter(index => geometry.player(board?.[index]) && geometry.side(board[index]) !== mover));
    }
    return next;
  }

  function act(position, { mover, captured, capturedAt, random, canAttack, geometry = standard }) {
    const { row, file, side, pieceFor, kind, player } = geometry;
    const gap = (a, b) => distance(a, b, geometry);
    const { board, scp } = position;
    const { id, index, ply } = scp;
    const entry = catalog[id];
    if (ply % entry.interval !== 0) return null;

    const event = { id, name: entry.name, cells: [], removed: [], moves: [] };
    const empty = square => geometry.valid(square) && !board[square] && !scp.blocked.has(square) && !position.walls?.has(square) && !position.holes?.has(square) && !position.craftWalls?.has(square);
    const order = (a, b) => gap(a, index) - gap(b, index) || a - b;
    const choose = values => values[Math.floor(random() * values.length)];
    const targets = (range, accept) => [...board.keys()]
      .filter(square => player(board[square]) && kind(board[square]) !== 'k' && gap(square, index) <= range && accept(board[square]))
      .sort(order);
    const enemy = piece => side(piece) !== mover;
    const ally = piece => side(piece) === mover;

    function remove(square) {
      event.cells.push(square);
      event.removed.push({ index: square, piece: board[square] });
      board[square] = null;
    }

    function relocate(from, to) {
      const piece = board[from];
      board[to] = kind(piece) === 'p' && geometry.promotes(piece, to) ? pieceFor('q', side(piece)) : piece;
      board[from] = null;
      event.cells.push(from, to);
      event.moves.push({ from, to });
    }

    if (id === '096') {
      const threats = [...board.keys()].filter(square => player(board[square]) && canAttack(square, index));
      for (const threat of threats) remove(threat);
    } else if (id === '001') {
      for (const square of board.keys()) {
        if (player(board[square]) && gap(square, index) <= 2) remove(square);
      }
    } else if (id === '701') {
      const aisle = [...board.keys()].filter(square => player(board[square]) && (file(square) === file(index) || row(square) === row(index)));
      scp.paralyzed = new Set(aisle);
      event.cells.push(...aisle);
    } else if (id === '173') {
      const target = targets(2, enemy)[0];
      if (target !== undefined) {
        scp.frozen = target;
        event.frozen = target;
        event.cells.push(target);
      }
    } else if (id === '049' || id === '914') {
      const target = targets(2, piece => kind(piece) === 'p' && (id === '049' ? enemy(piece) : ally(piece)))[0];
      if (target !== undefined) {
        board[target] = pieceFor(id === '049' ? 'p' : 'n', mover);
        event.cells.push(target);
      }
    } else if (id === '106' || id === '999') {
      const direction = id === '106' ? 1 : -1;
      for (const from of targets(id === '106' ? 3 : 2, id === '106' ? enemy : ally)) {
        const y = row(from) + direction * Math.sign(row(index) - row(from));
        const x = file(from) + direction * Math.sign(file(index) - file(from));
        const to = geometry.at(y, x);
        if (!empty(to)) continue;
        relocate(from, to);
        break;
      }
    } else if (id === '294') {
      const target = choose([...board.keys()].filter(square => gap(square, index) === 1 && empty(square)));
      if (target !== undefined) {
        scp.blocked.add(target);
        event.cells.push(target);
      }
    } else if (id === '500') {
      if (captured && kind(captured) === 'p') {
        const candidates = geometry.pawnHomes(side(captured)).filter(empty);
        candidates.sort((a, b) => Math.abs(file(a) - file(capturedAt)) - Math.abs(file(b) - file(capturedAt)));
        if (candidates.length) {
          board[candidates[0]] = captured;
          event.cells.push(candidates[0]);
        }
      }
    } else if (id === '860') {
      const from = targets(1, () => true)[0];
      const to = choose([...board.keys()].filter(square => row(square) === row(index) && empty(square)));
      if (from !== undefined && to !== undefined) relocate(from, to);
    } else if (id === '682') {
      const candidates = targets(2, () => true);
      const value = index => pieceValue[kind(board[index])];
      candidates.sort((a, b) => value(b) - value(a) || order(a, b));
      if (candidates.length) remove(candidates[0]);
    }
    return event.cells.length ? event : null;
  }

  return { ids, catalog, start, nextTurn, act };
})();

if (typeof module !== 'undefined') module.exports = ChessScp;
