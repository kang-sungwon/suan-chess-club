'use strict';

const ChessCraft = (() => {
  const families = {
    p: { name: '폰', form: 'l', movement: '폰처럼 한 칸 전진하거나 전방 대각선의 기물을 잡음', trait: '전방 질주', detail: '앞으로 두 칸 도약해 빈칸에 착지' },
    n: { name: '나이트', form: 's', movement: '나이트처럼 ㄱ자 도약', trait: '대각 도약', detail: '대각선으로 두 칸 도약' },
    b: { name: '비숍', form: 'm', movement: '비숍처럼 대각선으로 이동', trait: '측면 도약', detail: '좌우로 두 칸 도약' },
    r: { name: '룩', form: 'g', movement: '룩처럼 가로·세로로 이동', trait: '후방 도약', detail: '뒤로 두 칸 도약' },
    q: { name: '퀸', form: 'c', movement: '퀸처럼 가로·세로·대각선으로 이동', trait: '직선 돌파', detail: '가로·세로로 세 칸 도약' },
    l: { name: '창병', glyph: '창', movement: '앞으로 최대 세 칸 이동', trait: '창 돌파', detail: '앞으로 세 칸, 옆으로 두 칸 떨어진 곳으로 도약' },
    s: { name: '척후', glyph: '척', movement: '모든 방향으로 한 칸 이동', trait: '장거리 정찰', detail: '세 칸과 한 칸을 조합한 긴 ㄱ자 도약' },
    m: { name: '마도사', glyph: '마', movement: '대각선 두 칸 또는 가로·세로 한 칸 이동', trait: '마력 도약', detail: '대각선으로 세 칸 도약' },
    g: { name: '수호자', glyph: '수', movement: '가로·세로 두 칸 또는 대각선 한 칸 이동', trait: '수호 반격', detail: '뒤로 세 칸, 옆으로 두 칸 떨어진 곳으로 도약' },
    c: { name: '지휘관', glyph: '지', movement: '대각선 세 칸 또는 가로·세로 두 칸 이동', trait: '전술 도약', detail: '가로·세로로 네 칸 도약' },
  };
  const ids = Object.keys(families);
  const recipes = new Map(ids.flatMap(first => ids.map(second => {
    const id = first + second;
    const family = families[first].form ?? first;
    return [id, {
      id, first, second, family, glyph: families[family].glyph,
      name: families[first].name + '형 ' + families[second].trait,
      movement: families[first].movement,
      technique: families[second].detail,
    }];
  })));

  const diagonal = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const straight = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const around = [...diagonal, ...straight];
  const scale = (vectors, factor) => vectors.map(([dy, dx]) => [dy * factor, dx * factor]);
  const elbow = long => diagonal.flatMap(([dy, dx]) => [[dy * long, dx], [dy, dx * long]]);
  const white = piece => piece === piece.toUpperCase();

  function targets(board, from, recipe, side) {
    const isWhite = side === 'w';
    const forward = isWhite ? -1 : 1;
    const row = Math.floor(from / 8);
    const file = from % 8;
    const result = new Set();

    function indexAt(dy, dx) {
      const y = row + dy;
      const x = file + dx;
      return y >= 0 && y < 8 && x >= 0 && x < 8 ? y * 8 + x : -1;
    }

    function jump(vectors, condition = () => true) {
      for (const [dy, dx] of vectors) {
        const index = indexAt(dy, dx);
        const piece = board[index];
        if (index !== -1 && (!piece || white(piece) !== isWhite) && condition(piece)) result.add(index);
      }
    }

    function slide(vectors, distance) {
      for (const [dy, dx] of vectors) {
        for (let step = 1; step <= distance; step++) {
          const index = indexAt(dy * step, dx * step);
          if (index === -1) break;
          const piece = board[index];
          if (!piece || white(piece) !== isWhite) result.add(index);
          if (piece) break;
        }
      }
    }

    switch (recipe.first) {
      case 'p': jump([[forward, 0]], piece => !piece); jump([[forward, -1], [forward, 1]], Boolean); break;
      case 'n': jump(elbow(2)); break;
      case 'b': slide(diagonal, 7); break;
      case 'r': slide(straight, 7); break;
      case 'q': slide(around, 7); break;
      case 'l': slide([[forward, 0]], 3); break;
      case 's': jump(around); break;
      case 'm': slide(diagonal, 2); jump(straight); break;
      case 'g': slide(straight, 2); jump(diagonal); break;
      case 'c': slide(diagonal, 3); slide(straight, 2); break;
    }

    const techniques = {
      p: [[forward * 2, 0]], n: scale(diagonal, 2), b: [[0, -2], [0, 2]], r: [[-forward * 2, 0]],
      q: scale(straight, 3), l: [[forward * 3, -2], [forward * 3, 2]], s: elbow(3),
      m: scale(diagonal, 3), g: [[-forward * 3, -2], [-forward * 3, 2]], c: scale(straight, 4),
    };
    jump(techniques[recipe.second], piece => recipe.second !== 'p' || !piece);
    return result;
  }

  return { families, recipes, targets };
})();

if (typeof module !== 'undefined') module.exports = ChessCraft;
