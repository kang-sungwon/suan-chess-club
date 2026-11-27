'use strict';

const ChessCaptureBall = (() => {
  const width = 360;
  const height = 410;
  const home = { x: 180, y: 343 };
  const ballsPerEncounter = 4;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const curve = spin => clamp(spin / (Math.PI * 1.5), -1, 1);

  function rotate(spin, previous, point) {
    const nearby = point => distance(point, home) >= 13 && distance(point, home) <= 74;
    if (!nearby(previous) || !nearby(point)) return spin;
    const angle = point => Math.atan2(point.y - home.y, point.x - home.x);
    const delta = angle(point) - angle(previous);
    const rotation = Math.atan2(Math.sin(delta), Math.cos(delta));
    return Math.abs(rotation) <= Math.PI / 2 + .01 ? clamp(spin + rotation, -2 * Math.PI, 2 * Math.PI) : spin;
  }

  function path(release, spin) {
    const lift = home.y - release.y;
    if (lift < 49) return null;
    const bend = curve(spin);
    const end = { x: 2 * release.x - home.x + bend * 48, y: release.y - lift * 1.4 };
    return t => ({
      x: release.x + (end.x - release.x) * t + Math.sin(t * Math.PI) * bend * 25,
      y: release.y + (end.y - release.y) * t,
    });
  }

  function score(trajectory, target, animal, spin) {
    let gap = Infinity;
    let time = 1;
    for (let step = 0; step <= 36; step++) {
      const t = step / 36;
      const near = distance(trajectory(t), target);
      if (near < gap) {
        gap = near;
        time = t;
      }
    }
    const hit = gap <= target.radius;
    const precise = gap <= target.ring;
    const spinning = Math.abs(curve(spin)) >= .55;
    const chance = hit ? Math.min(.98, animal.chance + (precise ? .20 : .07) + Math.abs(curve(spin)) * .26) : 0;
    return { hit, precise, spinning, chance, time: hit ? time : 1 };
  }

  function connect(dialog, onClose) {
    const find = id => dialog.querySelector('#' + id);
    const field = find('capture-field');
    const drawing = field.getContext('2d');
    const status = find('throw-status');
    const counter = find('throw-balls');
    const powerBar = find('throw-spin');
    const buttonGroup = find('throw-buttons');
    const launchButton = find('throw-launch');
    const exit = find('throw-exit');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let encounter;
    let frame;

    function targetAt(now) {
      const { animal, started } = encounter;
      const time = (now - started) / 1000 * animal.speed;
      const mirrored = animal.motion === 'mirror' && Math.floor(time / 1.5) % 2;
      const jitter = animal.motion === 'static' ? Math.sin(time * 9) * 13 : 0;
      return {
        x: width / 2 + Math.sin(time) * animal.range * (mirrored ? -1 : 1) + jitter,
        y: 136 + Math.sin(time * 1.6) * 15,
        radius: animal.error ? 41 : 46,
        ring: 13 + (Math.cos(time * 1.7) + 1) * 12,
      };
    }

    function drawBall(point, spin, now, scale = 1) {
      const { x, y } = point;
      drawing.save();
      drawing.translate(x, y);
      drawing.rotate(curve(spin) * now / 100);
      drawing.scale(scale, scale);
      drawing.lineWidth = 4;
      drawing.beginPath();
      drawing.arc(0, 0, 21, 0, Math.PI * 2);
      const fill = drawing.createLinearGradient(-18, -17, 19, 19);
      fill.addColorStop(0, '#fff5bc');
      fill.addColorStop(.38, '#f3b661');
      fill.addColorStop(1, '#704741');
      drawing.fillStyle = fill;
      drawing.fill();
      drawing.strokeStyle = '#332327';
      drawing.stroke();
      drawing.strokeStyle = '#fff6cf';
      drawing.lineWidth = 3;
      drawing.beginPath();
      drawing.roundRect(-10, -8, 20, 16, 6);
      drawing.stroke();
      drawing.restore();
    }

    function draw(now) {
      const { animal, mode, drag, spin, aim, shot, heldTarget } = encounter;
      drawing.clearRect(0, 0, width, height);
      const target = heldTarget ?? targetAt(now);
      drawing.lineWidth = 1;
      drawing.strokeStyle = '#f3e5c940';
      drawing.beginPath();
      drawing.ellipse(target.x, target.y + 34, 55, 17, 0, 0, Math.PI * 2);
      drawing.stroke();
      if (mode !== 'won') {
        drawing.textAlign = 'center';
        drawing.textBaseline = 'middle';
        drawing.font = animal.error ? 'bold 70px system-ui' : '61px system-ui';
        drawing.fillStyle = animal.color;
        drawing.fillText(animal.icon, target.x, target.y);
      }
      if (mode === 'aim') {
        drawing.strokeStyle = animal.color;
        drawing.lineWidth = 2;
        drawing.beginPath();
        drawing.arc(target.x, target.y, target.ring, 0, Math.PI * 2);
        drawing.stroke();
        drawing.strokeStyle = '#efc78660';
        drawing.setLineDash([4, 5]);
        drawing.beginPath();
        drawing.arc(home.x, home.y, 42, 0, Math.PI * 2);
        drawing.stroke();
        const trajectory = path(drag?.point ?? aim, spin);
        if (trajectory) {
          drawing.beginPath();
          for (let i = 0; i <= 18; i++) {
            const point = trajectory(i / 18);
            if (i) drawing.lineTo(point.x, point.y);
            else drawing.moveTo(point.x, point.y);
          }
          drawing.stroke();
        }
        drawing.setLineDash([]);
        drawBall(drag?.point ?? home, spin, now);
      } else if (mode === 'flight') {
        const progress = clamp((now - shot.started) / shot.duration, 0, 1);
        drawBall(shot.trajectory(progress * shot.rating.time), spin, now, 1 - progress * .38);
      } else if (mode === 'won') {
        drawBall(target, 0, now);
      }
    }

    function update(message) {
      status.textContent = message;
      counter.textContent = '남은 공 ' + encounter.balls + '개';
      powerBar.value = Math.abs(curve(encounter.spin));
      launchButton.disabled = encounter.mode !== 'aim';
      exit.textContent = ['won', 'lost'].includes(encounter.mode) ? '체스판으로 돌아가기' : '포기하고 돌아가기';
    }

    function launch(release, now = performance.now()) {
      if (encounter.mode !== 'aim') return;
      const trajectory = path(release, encounter.spin);
      if (!trajectory) {
        update('공을 더 위로 끌어 올린 뒤 놓으세요.');
        return;
      }
      const target = targetAt(now);
      const rating = score(trajectory, target, encounter.animal, encounter.spin);
      encounter.drag = null;
      encounter.balls--;
      encounter.heldTarget = target;
      encounter.mode = 'flight';
      encounter.shot = { trajectory, rating, started: now, duration: reducedMotion.matches ? 190 : 460 };
      update(rating.spinning ? '커브볼을 던졌어요!' : '캡처 볼을 던졌어요!');
    }

    function land(now) {
      const { rating } = encounter.shot;
      const quality = rating.precise ? '정확한 명중! ' : rating.hit ? '명중! ' : '';
      if (rating.hit && Math.random() < rating.chance) {
        encounter.mode = 'won';
        update(quality + encounter.animal.name + ' 포획 성공! 이제 동료가 됐어요.');
        encounter.autoAt = now + 1450;
        exit.focus();
        return;
      }
      if (!encounter.balls) {
        encounter.mode = 'lost';
        update((rating.hit ? quality + '동물이 공에서 빠져나왔어요. ' : '공이 빗나갔어요. ') + '남은 공이 없어요.');
        encounter.autoAt = now + 1450;
        exit.focus();
        return;
      }
      encounter.mode = 'aim';
      encounter.heldTarget = null;
      encounter.spin = 0;
      encounter.autoAt = now + 1200;
      update(rating.hit ? quality + '동물이 공에서 빠져나왔어요. 다시 던지세요.' : '공이 빗나갔어요. 궤적을 보고 다시 던지세요.');
    }

    function tick(now) {
      if (encounter.mode === 'flight' && now >= encounter.shot.started + encounter.shot.duration) land(now);
      if (encounter.auto && now >= encounter.autoAt) {
        if (encounter.mode === 'aim') {
          const target = targetAt(now);
          const lift = (home.y - target.y + 19) / 2.4;
          const t = (home.y - lift - target.y) / (lift * 1.4);
          encounter.spin = Math.PI * 1.65;
          const dx = (target.x - home.x - t * 48 - Math.sin(t * Math.PI) * 25) / (1 + t);
          launch({ x: home.x + dx + (Math.random() - .5) * 17, y: home.y - lift }, now);
        } else if (encounter.mode === 'won' || encounter.mode === 'lost') {
          dialog.close(encounter.mode);
          return;
        }
      }
      draw(now);
      frame = requestAnimationFrame(tick);
    }

    function pointer(event) {
      const box = field.getBoundingClientRect();
      return { x: (event.clientX - box.left) * width / box.width, y: (event.clientY - box.top) * height / box.height };
    }
    field.addEventListener('pointerdown', event => {
      if (encounter.auto || encounter.mode !== 'aim' || encounter.drag) return;
      const point = pointer(event);
      if (distance(point, home) > 37) return;
      field.focus({ preventScroll: true });
      field.setPointerCapture(event.pointerId);
      encounter.drag = { id: event.pointerId, point };
    });
    field.addEventListener('pointermove', event => {
      const drag = encounter.drag;
      if (drag?.id !== event.pointerId) return;
      const point = pointer(event);
      encounter.spin = rotate(encounter.spin, drag.point, point);
      drag.point = point;
      powerBar.value = Math.abs(curve(encounter.spin));
    });
    field.addEventListener('pointerup', event => {
      if (encounter.drag?.id !== event.pointerId) return;
      encounter.drag = null;
      launch(pointer(event));
    });
    field.addEventListener('lostpointercapture', event => {
      if (encounter.drag?.id === event.pointerId) encounter.drag = null;
    });

    const actions = {
      left: () => { encounter.aim.x = clamp(encounter.aim.x - 14, 48, width - 48); },
      right: () => { encounter.aim.x = clamp(encounter.aim.x + 14, 48, width - 48); },
      spin: () => { encounter.spin = Math.min(1.5 * Math.PI, encounter.spin + Math.PI / 2); update('회전을 모아 커브볼을 던질 수 있어요.'); },
      launch: () => launch(encounter.aim),
    };
    function act(action) {
      if (!encounter.auto && encounter.mode === 'aim') actions[action]();
    }
    dialog.addEventListener('keydown', event => {
      const action = ({ ArrowLeft: 'left', ArrowRight: 'right', KeyC: 'spin', Space: 'launch' })[event.code];
      if (!action || event.code === 'Space' && event.target !== field) return;
      event.preventDefault();
      act(action);
    });
    buttonGroup.addEventListener('click', event => {
      const action = event.target.closest('button[data-throw]')?.dataset.throw;
      if (action) act(action);
    });
    exit.addEventListener('click', () => dialog.close(['won', 'lost'].includes(encounter.mode) ? encounter.mode : 'left'));
    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      exit.focus();
    });
    dialog.addEventListener('close', () => {
      cancelAnimationFrame(frame);
      onClose(dialog.returnValue);
    });

    return (animal, owner, auto) => {
      const now = performance.now();
      encounter = { animal, auto, autoAt: now + 1400, started: now, mode: 'aim', balls: ballsPerEncounter, spin: 0,
        aim: { x: home.x, y: home.y - 106 }, drag: null };
      dialog.style.setProperty('--throw-accent', animal.color);
      dialog.classList.toggle('error-encounter', Boolean(animal.error));
      find('throw-title').textContent = animal.rarity + ' · ' + animal.name;
      find('throw-owner').textContent = owner + '의 포획';
      buttonGroup.hidden = auto;
      find('throw-help').hidden = auto;
      update(auto ? 'AI가 캡처 볼을 준비하고 있어요.' : '공 주위를 돌린 뒤 위로 끌어 올려 놓으세요.');
      dialog.showModal();
      field.focus({ preventScroll: true });
      frame = requestAnimationFrame(tick);
    };
  }

  return { rotate, path, score, connect };
})();

if (typeof module !== 'undefined') module.exports = ChessCaptureBall;
