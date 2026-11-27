'use strict';

const ChessDog = (() => {
  const width = 7;
  const height = 5;
  const cells = Array.from({ length: width * height }, (_, index) => index);
  const weapons = {
    p: ['♟', '폰 · 돌격', 17],
    n: ['♞', '나이트 · 점프 킥', 22],
    b: ['♝', '비숍 · 대각선 파동', 23],
    r: ['♜', '룩 · 성벽 포격', 24],
    q: ['♛', '퀸 · 왕관 섬광', 30],
    k: ['♚', '킹 · 왕실 반격', 25],
  };
  const directions = {
    ArrowUp: [0, -1], KeyW: [0, -1],
    ArrowLeft: [-1, 0], KeyA: [-1, 0],
    ArrowDown: [0, 1], KeyS: [0, 1],
    ArrowRight: [1, 0], KeyD: [1, 0],
  };
  const x = (cell, columns = width) => cell % columns;
  const y = (cell, columns = width) => Math.floor(cell / columns);
  const distance = (a, b) => Math.abs(x(a) - x(b)) + Math.abs(y(a) - y(b));
  const patterns = [
    ['앞발 찍기', (cell, target) => x(cell) === x(target)],
    ['가로 질주', (cell, target) => y(cell) === y(target)],
    ['목걸이 파동', (cell, target) => Math.max(Math.abs(x(cell) - x(target)), Math.abs(y(cell) - y(target))) === 1],
    ['쌍발 교차', (cell, target) => x(cell) === x(target) || y(cell) === y(target)],
    ['균열 발자국', (cell, target) => (x(cell) + y(cell)) % 2 === (x(target) + y(target)) % 2],
  ];
  const capturePatterns = [
    patterns[0], patterns[1],
    ['지면 강타', (cell, target) => distance(cell, target) <= 1],
    patterns[3], patterns[4],
    ['세로 돌진', (cell, target) => Math.abs(x(cell) - x(target)) <= 1],
    ['가로 돌진', (cell, target) => Math.abs(y(cell) - y(target)) <= 1],
    ['대각선 습격', (cell, target) => Math.abs(x(cell) - x(target)) === Math.abs(y(cell) - y(target))],
  ];
  const waveCount = state => state.animal?.waves[state.phase - 1] ?? 1;

  function follow(game, move, availableMoves) {
    const { history, position } = game;
    const previous = history.at(-2);
    if (previous?.dogSquare === move.to) {
      move.dogCaptured = true;
      return;
    }
    if (history.length < 2 || history.some(record => record.dogCaptured)) return;
    if (previous?.dogSquare !== undefined && history.length - previous.dogSince < 4) {
      move.dogSquare = previous.dogSquare;
      move.dogSince = previous.dogSince;
      return;
    }
    if (game.status().type !== 'active') return;
    const size = game.size ?? 8;
    const middle = (size - 1) / 2;
    const centerDistance = cell => Math.abs(x(cell, size) - middle) + Math.abs(y(cell, size) - middle);
    const targets = availableMoves().filter(option => !position.board[option.to] && option.capturedAt === undefined);
    targets.sort((a, b) => centerDistance(a.to) - centerDistance(b.to));
    if (!targets.length) return;
    move.dogSquare = targets[0].to;
    move.dogSince = history.length;
  }

  function create(board, animal) {
    const kinds = new Set(board.filter(Boolean).map(unit => typeof unit === 'string' ? unit.toLowerCase() : unit.kind));
    const roster = Object.entries(weapons).filter(([id]) => kinds.has(id)).map(([id, [icon, name, damage]]) => ({ id, icon, name, damage }));
    if (!roster.length) roster.push({ id: 'k', icon: '♚', name: '킹 · 왕실 반격', damage: 25 });
    const hp = animal?.hp ?? 145;
    const state = { roster, fighter: 0, health: 100, maxHp: hp, hp, cell: 17, attack: 0, wave: 1, phase: 1, animal };
    warn(state);
    return state;
  }

  function warn(state) {
    const { animal, phase } = state;
    const pool = animal ? Math.min(capturePatterns.length, 3 + animal.tier + (phase - 1) * 2) : phase === 1 ? 3 : patterns.length;
    const offset = animal?.id.charCodeAt(0) ?? 0;
    const [name, hits] = (animal ? capturePatterns : patterns)[(state.attack++ + offset) % pool];
    state.stage = 'warning';
    state.name = name;
    state.hazards = cells.filter(cell => hits(cell, state.cell));
    state.countered = false;
  }

  function advance(state) {
    if (state.stage === 'warning') {
      const damage = (state.animal?.damage ?? 17) + (state.phase === 2 ? 6 : 0);
      if (state.hazards.includes(state.cell)) state.health = Math.max(0, state.health - damage);
      state.stage = state.health ? 'impact' : 'lost';
    } else if (state.stage === 'impact') {
      if (state.wave < waveCount(state)) {
        state.wave++;
        warn(state);
      } else {
        state.stage = 'counter';
      }
    } else if (state.stage === 'counter') {
      state.wave = 1;
      warn(state);
    }
  }

  function strike(state) {
    if (state.stage !== 'counter' || state.countered) return false;
    state.hp = Math.max(0, state.hp - state.roster[state.fighter].damage);
    state.countered = true;
    state.fighter = (state.fighter + 1) % state.roster.length;
    if (state.hp <= state.maxHp / 2) state.phase = 2;
    if (!state.hp) state.stage = 'won';
    return true;
  }

  function step(state, [dx, dy]) {
    const col = x(state.cell) + dx;
    const row = y(state.cell) + dy;
    if (col >= 0 && col < width && row >= 0 && row < height) state.cell = row * width + col;
  }

  function dodge(state) {
    if (!state.hazards.includes(state.cell)) return;
    const safe = cells.filter(cell => !state.hazards.includes(cell));
    state.cell = safe.reduce((best, cell) => distance(state.cell, cell) < distance(state.cell, best) ? cell : best);
  }

  function connect(dialog, { reducedMotion, onClose }) {
    const find = id => dialog.querySelector('#' + id);
    const field = find('dog-field');
    const status = find('dog-status');
    const bossHp = find('dog-boss-hp');
    const teamHp = find('dog-team-hp');
    const phase = find('dog-phase');
    const dogPortrait = find('dog-portrait');
    const animalPortrait = find('animal-portrait');
    const attack = find('dog-counter');
    const end = find('dog-exit');
    const tiles = cells.map(() => field.appendChild(document.createElement('span')));
    const actor = document.createElement('span');
    actor.className = 'dog-fighter';
    let state;
    let automatic;
    let timer;
    let owner;

    function render() {
      const finished = state.stage === 'won' || state.stage === 'lost';
      const fighter = state.roster[state.fighter];
      bossHp.value = state.hp;
      bossHp.max = state.maxHp;
      teamHp.value = state.health;
      find('dog-boss-score').textContent = state.hp + '/' + state.maxHp;
      find('dog-team-score').textContent = state.health + '/100';
      phase.textContent = state.phase + '페이즈';
      dialog.dataset.stage = state.stage;
      dialog.dataset.phase = state.phase;
      attack.textContent = fighter.name;
      attack.disabled = automatic || state.stage !== 'counter' || state.countered;
      end.textContent = finished ? '체스판으로 돌아가기' : '기권하고 돌아가기';
      for (const [index, tile] of tiles.entries()) {
        const marked = state.hazards.includes(index);
        tile.className = marked && state.stage === 'warning' ? 'dog-warning'
          : marked && state.stage === 'impact' ? 'dog-impact' : '';
      }
      actor.textContent = fighter.icon;
      tiles[state.cell].append(actor);
    }

    function showStage() {
      clearTimeout(timer);
      const { animal, phase } = state;
      const chain = animal ? '연속 공격 ' + state.wave + '/' + waveCount(state) + ' · ' : '';
      const counterTime = animal ? animal.counter - (phase === 2 ? 100 : 0) : 1450;
      const messages = {
        warning: chain + state.name + ' 예고 · 표시된 칸을 피하세요!',
        impact: chain + state.name + '!',
        counter: animal ? '지금 반격! ' + counterTime / 1000 + '초' : '지금 반격하세요!',
        won: state.animal ? owner + ' 팀이 새 동료를 얻었어요!' : '연합 승리! 거대한 강아지가 진정했어요.',
        lost: state.animal ? '동물이 달아났어요. 체스 대국을 이어가세요.' : '연합 패배. 체스판으로 돌아갈 수 있어요.',
      };
      status.textContent = messages[state.stage];
      render();
      if (state.stage === 'won' || state.stage === 'lost') {
        end.focus();
        return;
      }
      const warning = (animal?.warning ?? 1150) - (phase === 2 ? animal ? 130 : 300 : 0);
      const duration = ({ warning, impact: animal ? 230 : 330, counter: counterTime })[state.stage];
      timer = setTimeout(() => {
        if (automatic && state.stage === 'warning' && (!animal || Math.random() >= .04 + animal.tier * .025)) dodge(state);
        if (automatic && state.stage === 'counter' && counter()) return;
        advance(state);
        showStage();
      }, automatic && animal ? duration * .55 : duration);
    }

    function counter() {
      const fighter = state.roster[state.fighter];
      const phaseBefore = state.phase;
      if (!strike(state)) return false;
      if (!reducedMotion.matches) {
        const boss = state.animal ? animalPortrait : dogPortrait;
        const from = actor.getBoundingClientRect();
        const to = boss.getBoundingClientRect();
        const startX = from.left + from.width / 2;
        const startY = from.top + from.height / 2;
        const dx = to.left + to.width / 2 - startX;
        const dy = to.top + to.height / 2 - startY;
        const shot = document.createElement('span');
        shot.className = 'dog-shot';
        shot.setAttribute('aria-hidden', 'true');
        shot.textContent = fighter.icon;
        shot.style.left = startX + 'px';
        shot.style.top = startY + 'px';
        dialog.append(shot);
        shot.animate([
          { transform: 'translate(-50%, -50%) scale(.75)' },
          { transform: 'translate(calc(-50% + ' + dx + 'px), calc(-50% + ' + dy + 'px)) scale(1.65)' },
        ], { duration: 240, easing: 'ease-in' }).onfinish = () => {
          shot.remove();
          if (dialog.open) boss.animate([{ transform: 'translateX(-9px)', filter: 'brightness(1.9)' }, { transform: 'none', filter: 'none' }], 300);
        };
      }
      if (state.stage === 'won') {
        showStage();
        return true;
      }
      status.textContent = fighter.name + ' · 피해 ' + fighter.damage + (state.phase > phaseBefore ? ' · 2페이즈 돌입!' : '');
      render();
      return false;
    }

    function move(direction) {
      if (automatic || !['warning', 'counter'].includes(state.stage)) return;
      step(state, direction);
      tiles[state.cell].append(actor);
    }

    dialog.addEventListener('keydown', event => {
      if (directions[event.code]) {
        event.preventDefault();
        move(directions[event.code]);
      } else if (event.code === 'Space' && event.target === field && !automatic) {
        event.preventDefault();
        if (!state.animal || !event.repeat) counter();
      }
    });
    dialog.addEventListener('click', event => {
      const direction = event.target.closest('[data-dog-direction]')?.dataset.dogDirection;
      if (direction) {
        move(directions[direction]);
        field.focus({ preventScroll: true });
      }
    });
    attack.addEventListener('click', () => {
      if (!counter()) field.focus({ preventScroll: true });
    });
    end.addEventListener('click', () => dialog.close(state.stage === 'won' ? 'won' : state.stage === 'lost' ? 'lost' : 'left'));
    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      end.focus();
    });
    dialog.addEventListener('close', () => {
      clearTimeout(timer);
      onClose(dialog.returnValue);
    });

    return (board, watch, encounter) => {
      const animal = encounter?.animal;
      state = create(board, animal);
      automatic = watch;
      owner = encounter?.owner;
      dialog.classList.toggle('animal-arena', Boolean(animal));
      dialog.style.setProperty('--animal-color', animal?.color ?? '');
      find('dog-title').textContent = animal ? owner + ' 단독 보스전 · ' + animal.name : '균열의 거대 강아지';
      find('dog-boss-name').textContent = animal ? animal.rarity + ' · HP' : '거대 강아지';
      find('dog-team-name').textContent = animal ? owner + ' 팀' : '기물 연합';
      dogPortrait.hidden = Boolean(animal);
      animalPortrait.hidden = !animal;
      animalPortrait.textContent = animal?.icon ?? '';
      find('dog-controls').hidden = automatic;
      find('dog-instructions').textContent = automatic ? 'AI가 기물을 조종하고 있어요.'
        : animal ? '방향키·WASD로 연속 공격을 피하세요. 반격 신호가 뜨면 스페이스바를 누르세요.'
          : '방향키·WASD로 피하고, 스페이스바로 반격하세요.';
      dialog.showModal();
      field.focus();
      showStage();
    };
  }

  return { follow, create, advance, strike, dodge, connect };
})();

if (typeof module !== 'undefined') module.exports = ChessDog;
