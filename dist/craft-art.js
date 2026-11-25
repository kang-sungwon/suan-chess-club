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
      outline: 'M14 50l13-17v-9q-9-4-8-13 2-9 15-7-8 3-8 9 2 8 10 6 5-1 7-7 3 10-6 14v7l13 17Z',
      detail: 'M31 27v17m-6-1 6-6 7 6m-16-31q1 6 6 8',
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
  const profiles = {
    p: {
      outline: 'M6 39 11 23 22 33 32 40 42 33 53 23 58 39 51 49H13Z',
      detail: 'm12 33 8 8m32-8-8 8', tint: '#5fb9a1', scale: [.82, 1.07], lean: 0,
    },
    n: {
      outline: 'M4 9 16 17l7 1 9 19 9-19 7-1 12-8-4 17-6 1 3 6-10 11-11 7-11-7L11 33l3-6-6-1Z',
      detail: 'm9 16 11 12m35-12L44 28m-29 3 8 7m26-7-8 7', tint: '#a7a5e1', scale: [.73, .99], lean: -.03,
    },
    b: {
      outline: 'M3 35 10 16l9 9 3-10 10 23 10-23 3 10 9-9 7 19-9 13H12Z',
      detail: 'm10 19 3 21m5-12 3 13m33-22-3 21m-5-12-3 13', tint: '#79bce0', scale: [.85, 1.02], lean: .03,
    },
    r: {
      outline: 'M4 27h6v-8h8v8h7v8h14v-8h7v-8h8v8h6v15l-9 7H13l-9-7Z',
      detail: 'M6 35h12m28 0h12m-47 8h9m24 0h9', tint: '#bd8c71', scale: [1.06, .85], lean: 0,
    },
    q: {
      outline: 'M8 42 6 13l12 9-4-17 13 17 5 13 5-13L50 5l-4 17 12-9-2 29-13 8H21Z',
      detail: 'm15 25 4 13m30-13-4 13M9 21l6 5m40-5-6 5', tint: '#e3b75d', scale: [.79, 1], lean: 0,
    },
    l: {
      outline: 'M4 45 10 26l10 8 9-4L49 10l1-7 10 4-1 14-5-3-9 21 14 3-8 8H12Z',
      detail: 'm13 35 6 6m32-26-8 16m10-23 3 7', tint: '#d7818a', scale: [.91, 1], lean: -.12,
    },
    s: {
      outline: 'M4 9 18 12l10 16 16 4 16-11-3 17-12 10H16L8 38Z',
      detail: 'm10 16 8 12m-7 4 9 8m29-5 7-6', tint: '#72bfc8', scale: [.95, .9], lean: .13,
    },
    m: {
      outline: 'M3 32 12 25l2-15 9 14 9 14 9-14 9-14 2 15 9 7-13 5 5 13-21-5-21 5 5-13Z',
      detail: 'm12 28 6 4m34-4-6 4m-2 10 5 3m-29-3-5 3', tint: '#c28fe0', scale: [.78, 1.05], lean: .05,
    },
    g: {
      outline: 'M5 21Q16 19 22 29l10 6 10-6q6-10 17-8v17L49 50H15L5 38Z',
      detail: 'M12 26v10l8 8m32-18v10l-8 8', tint: '#a2b875', scale: [1.05, .94], lean: -.04,
    },
    c: {
      outline: 'M6 5 23 12l-4 7 6 9 7 11 7-11 6-9-4-7 17-7-4 22 6 5-11 14H15L4 32l6-5Z',
      detail: 'm11 11 7 4m35-4-7 4m-32 19 6 6m30-6-6 6', tint: '#d49ac3', scale: [.84, 1.04], lean: .1,
    },
  };
  const bases = {
    p: 'M19 49h26q6 1 7 7l-3 4H15l-3-4q1-6 7-7Z',
    n: 'M17 49h31l5 7-4 4H9v-4Z',
    b: 'M20 49h24l6 5-5 7H19l-5-7Z',
    r: 'M15 48h34v5h6v8H9v-8h6Z',
    q: 'M16 48h32l7 7-7 6H16l-7-6Z',
    l: 'M19 49h33l-3 5 6 5H12l-4-4Z',
    s: 'M17 49h30l11 8-12 3-14-3-14 3-12-3Z',
    m: 'M19 48h26l7 7-8 7H20l-8-7Z',
    g: 'M14 48h36l5 7-2 6H11l-2-6Z',
    c: 'M18 48h28v4h6v4h5v5H7v-5h5v-4h6Z',
  };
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
    const profile = profiles[recipe.second];
    ctx.scale(2, 2);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    const shading = ctx.createLinearGradient(10, 7, 49, 57);
    const light = color === 'w';
    shading.addColorStop(0, light ? '#fff8e2' : '#786782');
    shading.addColorStop(.56, light ? '#e8cfab' : '#41354b');
    shading.addColorStop(1, light ? '#aa7e60' : '#271e31');
    const trim = ctx.createLinearGradient(0, 10, 0, 50);
    trim.addColorStop(0, profile.tint);
    trim.addColorStop(1, light ? '#a8786b' : '#31293b');
    const outer = new Path2D(profile.outline);
    ctx.fillStyle = trim;
    ctx.fill(outer);
    ctx.strokeStyle = light ? '#6e4c59' : '#f0d3bb';
    ctx.lineWidth = 1.35;
    ctx.stroke(new Path2D(profile.detail));

    ctx.save();
    ctx.translate(32, 49);
    ctx.transform(profile.scale[0], 0, profile.lean, profile.scale[1], 0, 0);
    ctx.translate(-32, -49);
    const core = new Path2D(body.outline);
    ctx.fillStyle = shading;
    ctx.fill(core);
    ctx.strokeStyle = light ? '#865b61' : '#e1b99f';
    ctx.lineWidth = 1.65;
    ctx.stroke(new Path2D(body.detail));
    ctx.restore();

    const plinth = new Path2D(bases[recipe.first]);
    ctx.fillStyle = shading;
    ctx.fill(plinth);
    ctx.strokeStyle = light ? '#865b61' : '#e1b99f';
    ctx.lineWidth = 1.65;
    ctx.stroke(new Path2D('M16 55h29'));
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
