'use strict';

const ChessDuels = (() => {
  const weapons = {
    p: { name: '칼', icon: '⚔', effect: 'slash', damage: 10 },
    n: { name: '총', icon: '✷', effect: 'shot', damage: 12 },
    b: { name: '폭탄', icon: '●', effect: 'blast', damage: 13 },
    r: { name: '방패 돌진', icon: '⬟', effect: 'rush', damage: 11 },
    q: { name: '바주카', icon: '▲', effect: 'rocket', damage: 15 },
    k: { name: '신의 레이저', icon: '✦', effect: 'laser', damage: 16 },
  };
  const beats = { attack: 'feint', guard: 'attack', feint: 'guard' };
  const actions = { attack: '공격', guard: '방어', feint: '속임수' };
  const sides = ['attacker', 'defender'];
  const maxHealth = 30;
  const maxRounds = 5;

  class Duel {
    constructor(attacker, defender) {
      this.gear = [attacker, defender].map(piece => weapons[piece.toLowerCase()]);
      this.health = [maxHealth, maxHealth];
      this.choices = [];
      this.round = 1;
      this.damage = [0, 0];
      this.winner = null;
    }

    choose(action) {
      if (this.winner || this.choices.length === 2 || !Object.hasOwn(beats, action)) return false;
      this.choices.push(action);
      if (this.choices.length !== 2) return true;

      const [first, second] = this.choices;
      if (first === second) {
        this.damage = this.gear.map((_, index) => Math.ceil(this.gear[1 - index].damage / 2));
      } else {
        const winner = beats[first] === second ? 0 : 1;
        this.damage[1 - winner] = this.gear[winner].damage;
      }
      this.health = this.health.map((hp, index) => Math.max(0, hp - this.damage[index]));
      if (this.health.includes(0) || this.round === maxRounds) {
        this.winner = this.health[0] > this.health[1] ? 'attacker' : 'defender';
      }
      return true;
    }

    nextRound() {
      if (this.winner || this.choices.length !== 2) return false;
      this.choices = [];
      this.damage = [0, 0];
      this.round++;
      return true;
    }
  }

  function connect(dialog, { pieceNode, describe, colorName, colorOf }) {
    const find = selector => dialog.querySelector(selector);
    const cards = [...dialog.querySelectorAll('.duel-fighter')];
    const controls = find('.duel-actions');
    const next = find('#duel-next');
    const prompt = find('#duel-prompt');
    let match;
    let pieces;
    let finish;

    function render() {
      const resolved = match.choices.length === 2;
      const choosing = match.choices.length;
      find('#duel-round').textContent = match.round + ' / ' + maxRounds + ' 라운드';
      cards.forEach((card, index) => {
        card.classList.toggle('choosing', !resolved && index === choosing);
        card.querySelector('progress').value = match.health[index];
        card.querySelector('.duel-hp').textContent = match.health[index] + ' / ' + maxHealth;
        card.querySelector('.duel-choice').textContent = resolved ? actions[match.choices[index]] : '';
        const fx = card.querySelector('.duel-effect');
        fx.hidden = !resolved || !match.damage[1 - index];
      });

      controls.hidden = resolved;
      next.hidden = !resolved;
      if (!resolved) {
        prompt.textContent = colorName(colorOf(pieces[choosing])) + ', 이번 라운드의 행동을 고르세요.';
      } else if (match.winner) {
        const winner = sides.indexOf(match.winner);
        prompt.textContent = describe(pieces[winner]) + ' 결투 승리!';
      } else {
        prompt.textContent = '피해 · 공격 측 ' + match.damage[0] + ', 방어 측 ' + match.damage[1];
      }
      next.textContent = match.winner ? '체스판으로 돌아가기' : '다음 라운드';
    }

    dialog.addEventListener('cancel', event => event.preventDefault());
    controls.addEventListener('click', event => {
      const button = event.target.closest('[data-duel-action]');
      if (!button) return;
      const resolved = match.choices.length === 1;
      if (!match.choose(button.dataset.duelAction)) return;
      render();
      if (resolved) next.focus();
    });
    next.addEventListener('click', () => {
      if (!match.winner) {
        if (match.nextRound()) {
          render();
          controls.querySelector('button').focus();
        }
        return;
      }
      const result = match.winner;
      dialog.close();
      finish(result);
    });

    return function start(attacker, defender, onFinish) {
      pieces = [attacker, defender];
      match = new Duel(attacker, defender);
      finish = onFinish;
      cards.forEach((card, index) => {
        const gear = match.gear[index];
        card.querySelector('.duel-piece').replaceChildren(pieceNode(pieces[index]));
        card.querySelector('.duel-piece-name').textContent = describe(pieces[index]);
        card.querySelector('.duel-weapon').textContent = gear.icon + ' ' + gear.name;
        const effect = card.querySelector('.duel-effect');
        effect.dataset.effect = gear.effect;
        effect.textContent = gear.icon;
      });
      render();
      dialog.showModal();
      controls.querySelector('button').focus();
    };
  }

  return { Duel, connect };
})();

if (typeof module !== 'undefined') module.exports = ChessDuels;
