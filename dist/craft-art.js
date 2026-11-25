'use strict';

const ChessCraftArt = (() => {
  const bodies = {
    p: {
      outline: 'M32 7a10 10 0 0 1 7 17l-3 3c1 9 5 16 10 21H18c5-5 9-12 10-21l-3-3a10 10 0 0 1 7-17Z',
      detail: 'M27 30h10m-14 13h18M28 14q3-4 7-2',
    },
    n: {
      outline: 'M17 50c0-12 5-20 15-28l-9 3-7-4 7-8 7-2 4-7 5 7 5-1c8 7 11 21 7 40Z',
      detail: 'M29 16h2m11 1c6 8 7 19 4 27M22 24l4-3',
    },
    b: {
      outline: 'M32 6c-6 8-15 15-15 25a15 15 0 0 0 11 14l-7 5h22l-7-5a15 15 0 0 0 11-14C47 21 38 14 32 6Z',
      detail: 'm28 31 10-12M23 36q9 7 18 0',
    },
    r: {
      outline: 'M15 9h8v9h5V9h8v9h5V9h8v15l-7 6 3 20H19l3-20-7-6Z',
      detail: 'M22 27h20m-18 14h16M32 32v5',
    },
    q: {
      outline: 'M13 17l10 13 2-17 8 12 9-15 1 20 10-12-7 31H18Z',
      detail: 'M20 43h24m-15-8 4-4 4 4-4 4Z',
    },
    l: {
      outline: 'm36 4 11 6-6 17-7 4-9 19H15l12-23-2-8Z',
      detail: 'm36 11-5 13m-7 18 9-18',
    },
    s: {
      outline: 'M12 12l17 12 3-15 4 15 16-12-4 16-9 10-1 12H26l-1-12-9-10Z',
      detail: 'm17 21 11 10m19-10L36 31m-7 13h6',
    },
    m: {
      outline: 'M32 6l11 12-2 13-5 5 9 14H19l9-14-5-5-2-13Z',
      detail: 'm32 13 6 8-6 8-6-8Zm0 20v10',
    },
    g: {
      outline: 'M32 8 51 16l-2 18c-3 7-9 12-17 17-8-5-14-10-17-17l-2-18Z',
      detail: 'M32 16v26m-10-14h20m-15-7 5-5 5 5',
    },
    c: {
      outline: 'M19 50l7-12V7l26 1-7 10 7 10-17 1v9l9 12Z',
      detail: 'M31 13h13m-13 9h13m-12 8v12',
    },
  };
  const sigils = {
    p: ['#226652', 'm-5 2 5-5 5 5m-10 4 5-5 5 5'],
    n: ['#63449a', 'm0-6 6 6-6 6-6-6Z'],
    b: ['#205f91', 'm-2-4-4 4 4 4m4-8 4 4-4 4'],
    r: ['#91493a', 'm-5-2 5 5 5-5m-10-4 5 5 5-5'],
    q: ['#80601d', 'm-2 6 4-12m-7 0H5'],
    l: ['#a04454', 'M-5 5 4-4m-5 0h5v5'],
    s: ['#226d77', 'm-5-4 4 4-4 4m5-8 4 4-4 4'],
    m: ['#633d76', 'M0-6v12m-6-6h12m-10-4 8 8m0-8-8 8'],
    g: ['#4d6430', 'M-5-4h10v5Q2 5 0 6-2 5-5 1Z'],
    c: ['#873f69', 'M-5 5-1 0-5-5m5 10 5-5-5-5'],
  };
  const base = 'M15 49h34l4 8v3H11v-3Z';
  const cache = new Map();
  const size = 128;

  function canvas() {
    const icon = document.createElement('canvas');
    icon.width = icon.height = size;
    icon.className = 'craft-artwork';
    icon.setAttribute('aria-hidden', 'true');
    return icon;
  }

  function draw(recipe, color) {
    const icon = canvas();
    const ctx = icon.getContext('2d');
    const body = bodies[recipe.first];
    const [badgeColor, sigil] = sigils[recipe.second];
    ctx.scale(2, 2);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    const shading = ctx.createLinearGradient(10, 7, 49, 57);
    const light = color === 'w';
    shading.addColorStop(0, light ? '#fff8e2' : '#786782');
    shading.addColorStop(.56, light ? '#e8cfab' : '#41354b');
    shading.addColorStop(1, light ? '#aa7e60' : '#271e31');
    ctx.fillStyle = shading;
    ctx.strokeStyle = light ? '#4b3446' : '#ead4bd';
    ctx.lineWidth = 2.2;
    for (const outline of [body.outline, base]) {
      const shape = new Path2D(outline);
      ctx.fill(shape);
      ctx.stroke(shape);
    }

    ctx.strokeStyle = light ? '#865b61' : '#e1b99f';
    ctx.lineWidth = 1.65;
    ctx.stroke(new Path2D(body.detail));
    ctx.stroke(new Path2D('M16 55h29'));

    ctx.translate(51, 47);
    ctx.beginPath();
    ctx.arc(0, 0, 9.7, 0, Math.PI * 2);
    ctx.fillStyle = badgeColor;
    ctx.fill();
    ctx.strokeStyle = '#fff0da';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.stroke(new Path2D(sigil));
    return icon;
  }

  function create(recipe, color) {
    const key = recipe.id + color;
    if (!cache.has(key)) cache.set(key, draw(recipe, color));
    const icon = canvas();
    icon.getContext('2d').drawImage(cache.get(key), 0, 0);
    return icon;
  }

  return { create };
})();
