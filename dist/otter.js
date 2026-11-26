'use strict';

const ChessOtter = (() => {
  const moves = [[-1, 0], [0, 1], [1, 0], [0, -1]];
  const entries = [
    ['throw', '수학 던지기', '∑', 'pieces', 3, ['strike'], '기물이 있는 세 칸에 수학 문제를 던집니다.'],
    ['addition', '더하기 발사', '+', 'cross', 6, ['push'], '+ 모양으로 발사해 기물을 바깥으로 밀어냅니다.'],
    ['subtraction', '빼기 발사', '−', 'row', 5, ['freeze'], '가로줄의 기물에서 한 차례 이동을 빼앗습니다.'],
    ['multiply', '곱하기 발사', '×', 'diagonal', 8, ['strike'], '대각선 × 모양으로 탄을 발사합니다.'],
    ['divide', '나누기 발사', '÷', 'parallel', 6, ['wall'], '두 줄로 판을 나누는 장벽을 세웁니다.'],
    ['remainder', '나머지 탄', '%', 'remainder', 6, ['freeze'], '좌표를 3으로 나눈 나머지가 같은 칸을 얼립니다.'],
    ['fraction', '분수 분할', '½', 'near', 6, ['split'], '왼쪽 절반의 기물은 당기고 오른쪽은 밀어냅니다.'],
    ['square', '제곱 격자', '²', 'ring', 8, ['wall'], '몸 바깥의 정사각형 둘레에 장벽을 세웁니다.'],
    ['prime', '소수 낙하', 'p', 'prime', 5, ['strike'], '번호가 소수인 칸에만 탄을 떨어뜨립니다.'],
    ['proof', '증명 방패', '∴', 'none', 0, ['shield'], '다음 공격의 피해를 흡수하는 방패를 얻습니다.'],
    ['sum', '누적 합 회복', 'Σ', 'none', 0, ['heal'], '수달의 체력을 회복합니다.'],
    ['root', '제곱근 흡인', '√', 'corners', 8, ['pull'], '네 모서리 방향에 있는 기물을 수달 쪽으로 당깁니다.'],
    ['zero', '영점 정지', '0', 'column', 6, ['freeze'], '세로 중심선에 놓인 기물을 잠시 멈춥니다.'],
    ['negative', '음수 반발', '−', 'left', 7, ['push'], '왼편의 기물을 바깥으로 밀어냅니다.'],
    ['sequence', '수열 군단', '…', 'sequence', 8, ['summon'], '일정 간격으로 표시한 빈칸에 군사를 부릅니다.'],
    ['dual', '이차 방정식', 'x²', 'parabola', 9, ['strike', 'chill'], '포물선 모양으로 공격하고, 인접 기물도 얼립니다.'],
    ['power', '거듭제곱 포격', 'ⁿ', 'exponents', 7, ['strike'], '바깥쪽까지 닿는 직선에 여러 탄을 발사합니다.'],
    ['inequality', '부등식 단절', '≠', 'right', 9, ['wall', 'freeze'], '오른쪽에 장벽을 세우고 그곳의 기물을 얼립니다.'],
    ['coordinates', '좌표 통째 이동', '(x,y)', 'move', 0, ['move', 'strike'], '5×5 몸 전체가 한 칸 이동하며 앞쪽 한 줄을 덮칩니다.'],
    ['army', '총합 군단', '∑', 'wideRing', 12, ['summon'], '넓은 둘레의 빈칸에 더 많은 군사를 부릅니다.'],
    ['inverse', '역수 거울', '⅟', 'none', 0, ['mirror'], '공격을 막고, 방패를 때린 기물의 이동을 멈춥니다.'],
    ['integral', '적분의 물결', '∫', 'wave', 9, ['heal', 'push'], '물결 모양으로 기물을 밀면서 체력을 회복합니다.'],
    ['derivative', '미분 정지', 'Δ', 'pieces', 8, ['freeze', 'chill'], '기물이 있는 칸과 그 주변의 기물을 얼립니다.'],
    ['absolute', '절댓값 고리', '|x|', 'wideRing', 9, ['strike'], '중심에서 같은 거리에 있는 바깥 고리를 공격합니다.'],
    ['vector', '벡터 횡이동', '→', 'parallel', 8, ['slide'], '표시된 기물을 오른쪽으로 한 칸씩 밀어냅니다.'],
    ['matrix', '행렬 봉인', '▦', 'matrix', 10, ['wall'], '격자에 맞춰 여러 개의 장벽을 세웁니다.'],
    ['permutation', '순열 뒤섞기', '↻', 'pieces', 6, ['swap'], '표시된 기물들의 자리를 서로 바꿉니다.'],
    ['modulo', '모듈러 반격', '≡', 'remainder', 7, ['shield', 'pull'], '나머지가 같은 칸의 기물을 끌어당기며 방패를 얻습니다.'],
    ['infinity', '무한 수열비', '∞', 'sequence', 11, ['strike', 'summon'], '수열 모양으로 탄을 떨어뜨린 뒤 빈칸에 군사를 부릅니다.'],
    ['final', '균열의 최종 정리', '∎', 'outerCross', 12, ['strike', 'wall', 'shield'], '십자와 대각선을 때리고, 장벽과 방패를 만듭니다.'],
  ];
  const skills = Object.fromEntries(entries.map(([id, title, glyph, pattern, limit, effects, description]) =>
    [id, { title, glyph, pattern, limit, effects, description }]
  ));
  const profile = {
    name: '균열의 수달', difficulty: '어나더 레벨', hp: 500,
    skills: entries.slice(0, 15).map(([id]) => id),
    phaseTwo: entries.slice(15).map(([id]) => id),
  };

  function footprint(game, center) {
    const cells = [];
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) cells.push(game.offset(center, dy, dx));
    }
    return cells;
  }

  function isPrime(number) {
    if (number < 2) return false;
    for (let divisor = 2; divisor * divisor <= number; divisor++) {
      if (number % divisor === 0) return false;
    }
    return true;
  }

  function selectTargets(game, boss, board, cycle, kind) {
    const { pattern, limit, effects } = skills[kind];
    const body = new Set(boss.cells);
    if (pattern === 'none') return { cells: [] };
    if (pattern === 'move') {
      const options = moves.map(([dy, dx]) => game.offset(boss.index, dy, dx))
        .filter(to => to !== -1)
        .map(to => ({ to, body: footprint(game, to) }))
        .filter(option => option.body.every(index => index !== -1 && !boss.spikes.has(index) && (body.has(index) || board[index]?.side !== 'boss')))
        .map(option => ({ ...option, cells: option.body.filter(index => !body.has(index)) }));
      if (!options.length) return { cells: [] };
      options.sort((a, b) => b.cells.filter(index => board[index]).length - a.cells.filter(index => board[index]).length);
      const { to, cells } = options[0];
      return { to, cells };
    }

    const y0 = Math.floor(boss.index / game.size);
    const x0 = boss.index % game.size;
    const blocked = effect => effects.includes(effect);
    const matches = ({ dy, dx, distance, radius, index, active }) => {
      switch (pattern) {
        case 'pieces': return active;
        case 'cross': return (!dy || !dx) && radius <= 5;
        case 'row': return Math.abs(dy) === 1;
        case 'diagonal': return Math.abs(dy) === Math.abs(dx) && radius <= 5;
        case 'parallel': return Math.abs(dy) === 3;
        case 'remainder': return (index + cycle) % 3 === 0;
        case 'near': return radius === 3 && Boolean(dx);
        case 'ring': return radius === 3;
        case 'prime': return isPrime(index + 1);
        case 'corners': return Math.abs(dx) === Math.abs(dy) && radius <= 5;
        case 'column': return dx === 0;
        case 'left': return dx < 0 && distance <= 8;
        case 'right': return dx > 0 && distance <= 10;
        case 'sequence': return (index + cycle) % 5 === 0;
        case 'parabola': return dy === (dx * dx % 7) - 3;
        case 'exponents': return (!dx || !dy) && radius % 2 === 0;
        case 'wideRing': return radius === 4;
        case 'wave': return (dy + (dx % 3) + 9) % 4 === 0 && radius <= 5;
        case 'matrix': return dy % 2 === 0 && dx % 2 === 0;
        case 'outerCross': return !dy || !dx || Math.abs(dy) === Math.abs(dx);
        default: return false;
      }
    };
    const units = board.flatMap((unit, index) => {
      const y = Math.floor(index / game.size);
      const x = index % game.size;
      if (body.has(index) || game.cell(y, x) === -1 || unit?.side === 'boss') return [];
      if (unit?.kind === 'k' && (blocked('strike') || blocked('swap'))) return [];
      const dy = y - y0;
      const dx = x - x0;
      return [{
        index, dy, dx, distance: Math.abs(dx) + Math.abs(dy), radius: Math.max(Math.abs(dx), Math.abs(dy)),
        active: unit && unit.kind !== 'k',
      }];
    }).filter(matches);
    const preferEmpty = (blocked('summon') && !blocked('strike')) || (blocked('wall') && !blocked('freeze') && !blocked('strike'));
    const turnOrder = target => (target.index + cycle * 17) % board.length;
    units.sort((a, b) => (preferEmpty ? Number(Boolean(a.active)) - Number(Boolean(b.active)) : Number(Boolean(b.active)) - Number(Boolean(a.active)))
      || a.distance - b.distance || turnOrder(a) - turnOrder(b));
    return { cells: units.slice(0, limit).map(target => target.index) };
  }

  return { profile, skills, footprint, selectTargets };
})();

if (typeof module !== 'undefined') module.exports = ChessOtter;
