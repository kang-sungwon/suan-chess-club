'use strict';

const ChessDuels = (() => {
  const arena = {
    width: 640, height: 340, floor: 316,
    platforms: [{ x: 68, width: 150, y: 236 }, { x: 422, width: 150, y: 236 }, { x: 245, width: 150, y: 162 }],
  };
  const weapons = {
    p: { name: '칼', kind: 'melee', damage: 10, cooldown: .42, range: 63, color: '#ecf7ff' },
    n: { name: '총', kind: 'bolt', damage: 9, cooldown: .4, speed: 610, color: '#7bdbff' },
    b: { name: '폭탄', kind: 'bomb', damage: 13, cooldown: .83, speed: 235, radius: 84, color: '#ffd47a' },
    r: { name: '방패 돌진', kind: 'melee', damage: 11, cooldown: .59, range: 65, dash: 37, color: '#a8f2af' },
    q: { name: '바주카', kind: 'rocket', damage: 15, cooldown: .88, speed: 340, radius: 62, color: '#ff966c' },
    k: { name: '신의 레이저', kind: 'beam', damage: 16, cooldown: .95, range: 410, color: '#f2aaff' },
  };
  const commands = {
    KeyW: 'wJump', KeyA: 'wLeft', KeyS: 'wDown', KeyD: 'wRight', KeyR: 'wAttack',
    ArrowUp: 'bJump', ArrowLeft: 'bLeft', ArrowDown: 'bDown', ArrowRight: 'bRight',
    Enter: 'bAttack', NumpadEnter: 'bAttack',
  };
  const aliases = { w: 'KeyW', a: 'KeyA', s: 'KeyS', d: 'KeyD', r: 'KeyR', ㅈ: 'KeyW', ㅁ: 'KeyA', ㄴ: 'KeyS', ㅇ: 'KeyD', ㄱ: 'KeyR' };
  const actions = ['left', 'right', 'jump', 'down', 'attack'];
  const maxHealth = 100;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const within = (x, platform, margin = 0) => x >= platform.x - margin && x <= platform.x + platform.width + margin;

  function commandFor({ code, key }) {
    return commands[code] ?? commands[aliases[key?.toLowerCase()] ?? key];
  }

  function fallingSurface(x, previous, next, drop) {
    if (drop) return arena.floor;
    const platform = arena.platforms.find(surface => within(x, surface, 8) && previous <= surface.y && next >= surface.y);
    return platform?.y ?? arena.floor;
  }

  function moveFighter(fighter, opponent, input, dt) {
    const direction = Number(Boolean(input.right)) - Number(Boolean(input.left));
    fighter.x = clamp(fighter.x + direction * 228 * dt, 22, arena.width - 22);
    fighter.facing = direction || Math.sign(opponent.x - fighter.x) || fighter.facing;
    fighter.cooldown = Math.max(0, fighter.cooldown - dt);
    fighter.drop = Math.max(0, fighter.drop - dt);

    if (input.down && fighter.grounded && fighter.y < arena.floor) {
      fighter.drop = .19;
      fighter.y += 2;
      fighter.grounded = false;
    } else if (input.jump && !fighter.jumpHeld && fighter.grounded) {
      fighter.vy = -450;
      fighter.grounded = false;
    }
    fighter.jumpHeld = Boolean(input.jump);

    const previous = fighter.y;
    fighter.vy += 1050 * dt;
    fighter.y += fighter.vy * dt;
    const surface = fallingSurface(fighter.x, previous, fighter.y, fighter.drop > 0);
    fighter.grounded = fighter.vy >= 0 && fighter.y >= surface;
    if (fighter.grounded) {
      fighter.y = surface;
      fighter.vy = 0;
    }
  }

  function hit(fighter, damage) {
    fighter.health = Math.max(0, fighter.health - damage);
  }

  class Duel {
    constructor(attacker, defender) {
      this.fighters = [attacker, defender].map(piece => {
        const white = piece === piece.toUpperCase();
        return {
          weapon: weapons[piece.toLowerCase()], x: white ? 126 : 514, y: arena.floor,
          facing: white ? 1 : -1, vy: 0, grounded: true, jumpHeld: false, drop: 0, cooldown: 0, health: maxHealth,
        };
      });
      this.shots = [];
      this.effects = [];
      this.time = 45;
      this.winner = null;
    }

    attack(index) {
      const fighter = this.fighters[index];
      const opponent = this.fighters[1 - index];
      const { weapon, facing } = fighter;
      fighter.cooldown = weapon.cooldown;
      if (weapon.dash) fighter.x = clamp(fighter.x + facing * weapon.dash, 22, arena.width - 22);

      const x = fighter.x;
      const y = fighter.y - 23;
      if (weapon.kind === 'melee' || weapon.kind === 'beam') {
        const length = weapon.range;
        this.effects.push({ x, y, end: x + facing * length, color: weapon.color, life: .2, kind: weapon.kind });
        const reach = (opponent.x - x) * facing;
        if (reach >= -8 && reach <= length && Math.abs(opponent.y - fighter.y) <= 32) hit(opponent, weapon.damage);
      } else {
        this.shots.push({ owner: index, weapon, x, y, vx: facing * weapon.speed, vy: weapon.kind === 'bomb' ? -200 : 0,
          life: weapon.kind === 'bomb' ? .79 : 1.65 });
      }
    }

    advanceShot(shot, dt) {
      const { weapon } = shot;
      const opponent = this.fighters[1 - shot.owner];
      const previous = shot.x;
      shot.x += shot.vx * dt;
      shot.life -= dt;
      const outside = shot.x < 0 || shot.x > arena.width;

      if (weapon.kind === 'bomb') {
        const oldY = shot.y;
        shot.vy += 720 * dt;
        shot.y += shot.vy * dt;
        const surface = fallingSurface(shot.x, oldY, shot.y + 6, false);
        if (shot.y >= surface - 6 && shot.vy > 0) {
          shot.y = surface - 6;
          shot.vy *= -.28;
          shot.vx *= .68;
        }
        if (outside) shot.vx *= -1;
        shot.x = clamp(shot.x, 3, arena.width - 3);
        if (shot.life > 0) return true;
      } else {
        const crossed = opponent.x >= Math.min(previous, shot.x) - 18 && opponent.x <= Math.max(previous, shot.x) + 18;
        const contact = crossed && Math.abs(shot.y - (opponent.y - 23)) <= 23;
        if (!contact && !outside && shot.life > 0) return true;
        if (contact && !weapon.radius) hit(opponent, weapon.damage);
      }

      if (weapon.radius) {
        const x = clamp(shot.x, 0, arena.width);
        this.effects.push({ x, y: shot.y, radius: weapon.radius, color: weapon.color, life: .28, kind: 'blast' });
        if (Math.hypot(opponent.x - x, opponent.y - 23 - shot.y) <= weapon.radius) hit(opponent, weapon.damage);
      }
      return false;
    }

    step(dt, inputs) {
      if (this.winner) return;
      this.time = Math.max(0, this.time - dt);
      this.effects = this.effects.filter(effect => (effect.life -= dt) > 0);
      this.fighters.forEach((fighter, index) => moveFighter(fighter, this.fighters[1 - index], inputs[index], dt));
      this.fighters.forEach((fighter, index) => {
        if (inputs[index].attack && fighter.cooldown === 0) this.attack(index);
      });
      this.shots = this.shots.filter(shot => this.advanceShot(shot, dt));
      const [attacker, defender] = this.fighters;
      if (!attacker.health || !defender.health || this.time === 0) {
        this.winner = attacker.health > defender.health ? 'attacker' : 'defender';
      }
    }
  }

  function computerInput(duel, index) {
    const fighter = duel.fighters[index];
    const opponent = duel.fighters[1 - index];
    const offset = opponent.x - fighter.x;
    const distance = Math.abs(offset);
    const height = fighter.y - opponent.y;
    const { weapon } = fighter;
    const targetRange = { melee: 39, bolt: 235, bomb: 128, rocket: 215, beam: 300 }[weapon.kind];
    const attackRange = weapon.kind === 'melee' ? weapon.range + (weapon.dash ?? 0) : targetRange + 45;

    if (height > 34) {
      const ledges = arena.platforms.filter(platform => fighter.y - platform.y >= 20 && fighter.y - platform.y <= 96);
      const approaches = ledges.map(platform => clamp(opponent.x, platform.x + 18, platform.x + platform.width - 18));
      const target = approaches.sort((a, b) => Math.abs(a - fighter.x) - Math.abs(b - fighter.x))[0] ?? opponent.x;
      return {
        left: target < fighter.x - 8,
        right: target > fighter.x + 8,
        jump: fighter.grounded && Math.abs(target - fighter.x) < 85,
      };
    }

    const retreat = weapon.kind === 'bomb' && distance < 72;
    const close = distance > targetRange && !retreat;
    const direction = (retreat ? -1 : 1) * Math.sign(offset);
    return {
      left: (close || retreat) && direction < 0,
      right: (close || retreat) && direction > 0,
      down: height < -34,
      attack: !retreat && distance <= attackRange && Math.abs(height) <= 31,
    };
  }

  function draw(ctx, duel) {
    const sky = ctx.createLinearGradient(0, 0, 0, arena.height);
    sky.addColorStop(0, '#172939');
    sky.addColorStop(1, '#102023');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, arena.width, arena.height);
    ctx.fillStyle = '#7eaab117';
    for (let x = 12; x < arena.width; x += 32) {
      for (let y = 13; y < arena.floor; y += 27) ctx.fillRect(x, y, 1, 1);
    }

    ctx.fillStyle = '#456363';
    ctx.fillRect(0, arena.floor, arena.width, arena.height - arena.floor);
    for (const platform of arena.platforms) {
      ctx.fillStyle = '#456363';
      ctx.fillRect(platform.x, platform.y, platform.width, 12);
      ctx.fillStyle = '#9cc6b6';
      ctx.fillRect(platform.x, platform.y, platform.width, 3);
    }

    for (const shot of duel.shots) {
      ctx.fillStyle = shot.weapon.color;
      ctx.beginPath();
      ctx.arc(shot.x, shot.y, shot.weapon.kind === 'bolt' ? 4 : 8, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const effect of duel.effects) {
      ctx.save();
      ctx.strokeStyle = effect.color;
      ctx.globalAlpha = Math.min(1, effect.life * 5);
      ctx.lineWidth = effect.kind === 'beam' ? 12 : 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (effect.radius) {
        ctx.arc(effect.x, effect.y, 15 + effect.radius * (1 - effect.life / .3), 0, Math.PI * 2);
      } else if (effect.kind === 'melee') {
        ctx.moveTo(effect.x, effect.y + 13);
        ctx.quadraticCurveTo(effect.end, effect.y + 18, effect.end, effect.y - 13);
      } else {
        ctx.moveTo(effect.x, effect.y);
        ctx.lineTo(effect.end, effect.y);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  function connect(dialog, { pieceNode, describe, colorOf }) {
    const find = selector => dialog.querySelector(selector);
    const cards = [...dialog.querySelectorAll('.duel-fighter')];
    const meters = cards.map(card => card.querySelector('progress'));
    meters.forEach(meter => { meter.max = maxHealth; });
    const actors = [...dialog.querySelectorAll('.duel-actor')];
    const field = find('#duel-field');
    const clock = find('#duel-clock');
    const context = find('#duel-canvas').getContext('2d');
    const next = find('#duel-next');
    const pause = find('#duel-pause');
    const prompt = find('#duel-prompt');
    const held = new Set();
    const pressed = new Set();
    let duel;
    let pieces;
    let finish;
    let computerSides;
    let autoReturn;
    let paused;
    let returnTimer;

    function render() {
      draw(context, duel);
      clock.textContent = Math.ceil(duel.time) + '초';
      duel.fighters.forEach((fighter, index) => {
        actors[index].style.left = fighter.x / arena.width * 100 + '%';
        actors[index].style.top = fighter.y / arena.height * 100 + '%';
        actors[index].classList.toggle('defeated', fighter.health === 0);
        meters[index].value = fighter.health;
        cards[index].querySelector('.duel-hp').textContent = fighter.health + ' / ' + maxHealth;
      });
    }

    function catchKey(event) {
      if (!dialog.open || duel.winner || paused) return;
      const command = commandFor(event);
      if (!command) return;
      event.preventDefault();
      if (computerSides.has(command[0])) return;
      if (event.type === 'keyup') {
        held.delete(command);
      } else {
        if (!held.has(command)) pressed.add(command);
        held.add(command);
      }
    }

    window.addEventListener('keydown', catchKey);
    window.addEventListener('keyup', catchKey);
    window.addEventListener('blur', () => { held.clear(); pressed.clear(); });
    dialog.addEventListener('cancel', event => event.preventDefault());
    function returnToBoard() {
      if (!dialog.open || !duel?.winner) return;
      clearTimeout(returnTimer);
      dialog.close();
      finish(duel.winner);
    }

    next.addEventListener('click', returnToBoard);
    pause.addEventListener('click', () => {
      paused = !paused;
      pause.textContent = paused ? '결투 계속 보기' : '결투 일시정지';
    });

    return function start(attacker, defender, onFinish, controlsSide, appearances) {
      pieces = [attacker, defender];
      duel = new Duel(attacker, defender);
      finish = onFinish;
      computerSides = new Set(pieces.map(colorOf).filter(controlsSide));
      autoReturn = computerSides.size === 2;
      paused = false;
      pause.hidden = !autoReturn;
      pause.textContent = '결투 일시정지';
      held.clear();
      pressed.clear();
      prompt.textContent = '';
      next.hidden = true;
      cards.forEach((card, index) => {
        const piece = pieces[index];
        const white = colorOf(piece) === 'w';
        card.style.order = white ? '0' : '1';
        card.querySelector('.duel-piece-name').textContent = appearances?.[index].label ?? describe(piece);
        card.querySelector('.duel-weapon').textContent = duel.fighters[index].weapon.name;
        card.querySelector('.duel-keys').textContent = computerSides.has(colorOf(piece))
          ? 'AI가 이동하고 공격해요.'
          : white ? 'ㅈ 점프 · ㅁ/ㅇ 이동 · ㄴ 내려가기 · ㄱ 공격' : '↑ 점프 · ←/→ 이동 · ↓ 내려가기 · Enter 공격';
        actors[index].replaceChildren(pieceNode(piece, appearances?.[index].color));
      });

      render();
      dialog.showModal();
      field.focus({ preventScroll: true });
      let last = null;
      function frame(now) {
        if (!dialog.open) return;
        const dt = last === null ? 0 : Math.min(.045, (now - last) / 1000);
        last = now;
        if (dt > 0 && !paused) {
          const inputs = pieces.map((piece, index) => {
            if (computerSides.has(colorOf(piece))) return computerInput(duel, index);
            return Object.fromEntries(actions.map(action => {
              const command = colorOf(piece) + action[0].toUpperCase() + action.slice(1);
              return [action, held.has(command) || pressed.has(command)];
            }));
          });
          pressed.clear();
          duel.step(dt, inputs);
          render();
        }
        if (!duel.winner) {
          requestAnimationFrame(frame);
          return;
        }
        const index = duel.winner === 'attacker' ? 0 : 1;
        prompt.textContent = (appearances?.[index].label ?? describe(pieces[index])) + ' 결투 승리!';
        pause.hidden = true;
        next.hidden = false;
        next.focus();
        if (autoReturn) returnTimer = setTimeout(returnToBoard, 1000);
      }
      requestAnimationFrame(frame);
    };
  }

  return { Duel, arena, commandFor, computerInput, connect };
})();

if (typeof module !== 'undefined') module.exports = ChessDuels;
