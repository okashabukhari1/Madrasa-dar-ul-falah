/*
 * Taruf Nama flipbook — WebGL page curl, read right-to-left (Urdu).
 *
 * World units: one page is 1 wide and RATIO tall; the spine is at x = 0.
 * Unread pages lie on the LEFT (x -1..0) and turn over to the RIGHT (x 0..1).
 * A sheet has two faces: its front is seen while it lies on the left,
 * its back once it has turned over to the right.
 */
(() => {
  'use strict';

  const PAGES = [
    { src: 'images/taruf-nama/page-1.jpg', alt: 'تعارف نامہ — سرورق' },
    { src: 'images/taruf-nama/page-2.jpg', alt: 'تعارفِ ادارہ، تاسیس و بانی، تعمیرِ جدید و توسیع' },
    { src: 'images/taruf-nama/page-3.jpg', alt: 'روحانی نسبت، مقاصدِ قیام، زکوٰۃ و صدقات و عطیات' },
    { src: 'images/taruf-nama/page-4.jpg', alt: 'تعلیمی شعبہ جات' },
    { src: 'images/taruf-nama/page-5.jpg', alt: 'دیگر غیر تعلیمی شعبہ جات' },
    { src: 'images/taruf-nama/page-6.jpg', alt: 'رفاہی و فلاحی خدمات' },
    { src: 'images/taruf-nama/page-7.jpg', alt: 'مستقبل کے اہداف' },
    { src: 'images/taruf-nama/page-8.jpg', alt: 'مستقل مالی تعاون کی دعوت، اختتامی پیغام، رابطہ و معلومات' },
  ];
  const RATIO = 1.349;          // page height / width (from the PDF)
  const CAM_D = 5;              // camera distance, in page widths
  const NX = 40, NY = 12;       // mesh resolution of a page
  const PAPER = [243, 240, 232];

  const $ = id => document.getElementById(id);
  const canvas = $('bookCanvas'), shadowEl = $('bookShadow');
  const prevBtn = $('prevBtn'), nextBtn = $('nextBtn');
  const pageNow = $('pageNow'), pageTotal = $('pageTotal'), statusEl = $('status');
  const mq = matchMedia('(max-width:760px)');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

  const urdu = n => String(n).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const smooth = k => k * k * (3 - 2 * k);
  const easeInOut = k => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
  const easeOut = k => 1 - Math.pow(1 - k, 3);

  /* ---------------- loading screen ---------------- */
  const started = Date.now();
  let loaded = 0;
  function loadedOne() {
    $('loaderBar').style.width = (++loaded / PAGES.length * 100) + '%';
    if (loaded === PAGES.length) {
      setTimeout(() => {
        $('loader').classList.add('done');
        document.body.classList.remove('is-loading');
      }, Math.max(0, 1200 - (Date.now() - started)));
    }
  }

  /* ---------------- WebGL ---------------- */
  const opts = { alpha: true, antialias: true, premultipliedAlpha: true };
  let gl = canvas.getContext('webgl2', opts);
  const isGL2 = !!gl;
  if (!gl) gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);

  // No usable WebGL: show the pages as a simple scrolling list.
  // countLoads is false when the book's own image loading already drives the loader.
  let fellBack = false;
  function showFallback(countLoads = true) {
    if (fellBack) return;
    fellBack = true;
    document.body.classList.add('no-webgl');
    const fb = $('fallback');
    fb.hidden = false;
    PAGES.forEach(p => {
      const im = new Image();
      im.src = p.src; im.alt = p.alt;
      if (countLoads) im.onload = im.onerror = loadedOne;
      fb.appendChild(im);
    });
  }
  if (!gl) { showFallback(); return; }

  const VS = `
    attribute vec3 aPos; attribute vec3 aNrm; attribute vec2 aUV;
    uniform vec2 uScale; uniform float uOff;
    varying vec3 vPos; varying vec3 vN; varying vec2 vUV;
    void main(){
      vPos = aPos; vN = aNrm; vUV = aUV;
      float w = (${CAM_D.toFixed(1)} - aPos.z) / ${CAM_D.toFixed(1)};
      gl_Position = vec4((aPos.x + uOff) * uScale.x, aPos.y * uScale.y, (0.5 - aPos.z * 0.3) * w, w);
    }`;
  const FS = `
    precision mediump float;
    uniform sampler2D uFront; uniform sampler2D uBack;
    uniform vec3 uCam; uniform float uShadow; uniform vec2 uCover; uniform float uSpec;
    varying vec3 vPos; varying vec3 vN; varying vec2 vUV;
    void main(){
      vec3 V = normalize(uCam - vPos);
      vec3 n = normalize(vN);
      bool front = dot(n, V) > 0.0;
      if (!front) n = -n;
      // front face: the spine (s = 0) is the image's right edge; back face: its left edge
      vec4 c = front ? texture2D(uFront, vec2(1.0 - vUV.x, 1.0 - vUV.y))
                     : texture2D(uBack,  vec2(vUV.x,       1.0 - vUV.y));
      vec3 L = normalize(vec3(-0.35, 0.45, 1.0));
      float diff = max(dot(n, L), 0.0) / 0.87;
      float shade = clamp(0.42 + 0.58 * diff, 0.0, 1.06);
      float gutter = 1.0 - 0.20 * exp(-vUV.x * 18.0) - 0.06 * exp(-vUV.x * 4.0);
      float d = max(max(uCover.x - vPos.x, vPos.x - uCover.y), 0.0);
      float shadowAmt = uShadow * 0.38 * exp(-d * 5.0);
      vec3 H = normalize(L + V);
      float spec = uSpec * pow(max(dot(n, H), 0.0), 60.0) * 0.16 * (1.0 - n.z);
      gl_FragColor = vec4(c.rgb * shade * gutter * (1.0 - shadowAmt) + spec, 1.0);
    }`;

  function shader(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  const prog = gl.createProgram();
  try {
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  } catch (err) {
    console.error(err);
    showFallback();
    return;
  }
  gl.useProgram(prog);
  const A = n => gl.getAttribLocation(prog, n), U = n => gl.getUniformLocation(prog, n);
  const loc = {
    pos: A('aPos'), nrm: A('aNrm'), uv: A('aUV'),
    scale: U('uScale'), off: U('uOff'), cam: U('uCam'), shadow: U('uShadow'),
    cover: U('uCover'), spec: U('uSpec'), front: U('uFront'), back: U('uBack'),
  };
  gl.uniform1i(loc.front, 0);
  gl.uniform1i(loc.back, 1);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.clearColor(0, 0, 0, 0);

  /* ---- textures ---- */
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic') ||
                gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
  function makeTexture(rgb) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([...rgb, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return t;
  }
  function upload(tex, img) {
    let src = img;
    if (!isGL2) {   // WebGL1 needs power-of-two sizes for mipmaps
      src = document.createElement('canvas');
      src.width = src.height = 1024;
      src.getContext('2d').drawImage(img, 0, 0, 1024, 1024);
    }
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT,
      Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    requestFrame();
  }
  const paperTex = makeTexture(PAPER);
  const pageTex = PAGES.map(() => makeTexture(PAPER));

  function loadPages(srcs) {
    pageTex.forEach((t, i) => {
      const im = new Image();
      im.onload = () => {
        try { upload(t, im); }
        catch (err) {   // the browser refused the image for WebGL (e.g. cross-origin)
          console.warn('Page texture blocked, showing plain pages instead:', err);
          showFallback(false);
        } finally { loadedOne(); }
      };
      im.onerror = loadedOne;
      im.src = srcs[i];
    });
  }

  // Opened straight from disk (file://)? Browsers block local images in WebGL,
  // so use the embedded copies in pages-data.js. Online the normal JPGs are used.
  if (location.protocol === 'file:') {
    const tag = document.createElement('script');
    tag.src = 'images/taruf-nama/pages-data.js';
    tag.onload = () => loadPages(window.TARUF_NAMA_PAGES || PAGES.map(p => p.src));
    tag.onerror = () => loadPages(PAGES.map(p => p.src));
    document.head.appendChild(tag);
  } else {
    loadPages(PAGES.map(p => p.src));
  }

  /* ---- meshes ---- */
  const VCOUNT = (NX + 1) * (NY + 1);
  const idx = [];
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const a = j * (NX + 1) + i, b = a + 1, c = a + NX + 1, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  const ibo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);

  /*
   * Bend a page. Each row is a curve leaving the spine at angle aSpine and
   * reaching the outer edge at angle aTip (PI = lying flat on the left,
   * 0 = lying flat on the right). skew > 0 lets the top corner lead.
   * Returns the x range the page covers, for the shadow it casts.
   */
  function fillPage(arr, aSpine, aTip, skew) {
    const ds = 1 / NX;
    let minX = 0, maxX = 0;
    const alpha = (s, k) => clamp(aSpine + (aTip - aSpine) * Math.pow(s, 1.25) * k, 0, Math.PI);
    for (let j = 0; j <= NY; j++) {
      const v = j / NY, k = 1 + skew * (v - .5) * 1.6;
      let x = 0, z = 0;
      for (let i = 0; i <= NX; i++) {
        const s = i / NX;
        if (i > 0) { const am = alpha(s - ds / 2, k); x += Math.cos(am) * ds; z += Math.sin(am) * ds; }
        const a = alpha(s, k), o = (j * (NX + 1) + i) * 8;
        arr[o] = x; arr[o + 1] = (v - .5) * RATIO; arr[o + 2] = z;
        arr[o + 3] = Math.sin(a); arr[o + 4] = 0; arr[o + 5] = -Math.cos(a);
        arr[o + 6] = s; arr[o + 7] = v;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
    }
    return [minX, maxX];
  }
  function makeMesh(aSpine, aTip, dynamic) {
    const data = new Float32Array(VCOUNT * 8);
    fillPage(data, aSpine, aTip, 0);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    return { data, vbo };
  }
  const leftMesh = makeMesh(Math.PI, Math.PI);
  const rightMesh = makeMesh(0, 0);
  const turnMesh = makeMesh(Math.PI, Math.PI, true);

  function drawMesh(mesh, front, back) {
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
    gl.vertexAttribPointer(loc.pos, 3, gl.FLOAT, false, 32, 0);
    gl.vertexAttribPointer(loc.nrm, 3, gl.FLOAT, false, 32, 12);
    gl.vertexAttribPointer(loc.uv, 2, gl.FLOAT, false, 32, 24);
    gl.enableVertexAttribArray(loc.pos);
    gl.enableVertexAttribArray(loc.nrm);
    gl.enableVertexAttribArray(loc.uv);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, front);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, back);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
  }

  /* ---------------- book state ---------------- */
  let single = mq.matches;       // phones: one page at a time
  let sheets = [];
  let pos = 0;                   // how many sheets have turned over
  let turn = null;               // { sheet, dir, t, skew, peek }  t: 0 = on the left, 1 = on the right
  let anim = null;
  let view = { S: 1, off: 0, w: 1, h: 1 };

  function buildSheets() {
    sheets = single
      ? pageTex.map(t => ({ front: t, back: paperTex }))
      : [0, 1, 2, 3].map(k => ({ front: pageTex[2 * k], back: pageTex[2 * k + 1] }));
  }
  buildSheets();
  const maxPos = () => single ? sheets.length - 1 : sheets.length;
  const canTurn = dir => dir > 0 ? pos < maxPos() : pos > 0;
  const progressOf = tr => tr.dir > 0 ? tr.t : 1 - tr.t;

  // Closed book: centre the single visible cover
  const offsetFor = p => single ? .5 : p === 0 ? .5 : p === maxPos() ? -.5 : 0;

  function bendAngles(tr) {
    const p = progressOf(tr);
    const spine = Math.pow(p, 1.7);           // the spine follows…
    const tip = 1 - Math.pow(1 - p, 1.7);     // …the outer edge, which leads
    const ang = q => tr.dir > 0 ? Math.PI * (1 - q) : Math.PI * q;
    return [ang(spine), ang(tip)];
  }

  /* ---------------- rendering ---------------- */
  let raf = 0;
  function requestFrame() { if (!raf) raf = requestAnimationFrame(frame); }

  function frame(now) {
    raf = 0;
    if (anim) {
      const k = Math.min(1, (now - anim.start) / anim.dur);
      turn.t = lerp(anim.from, anim.to, anim.ease(k));
      if (k >= 1) { const done = anim.done; anim = null; done && done(); }
    }
    draw();
    if (anim) requestFrame();
  }

  function draw() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const side = w > 1000 ? 120 : 84;  // room for the round arrow buttons
    const S = single ? Math.min(w * .92, h * .94 / RATIO) : Math.min((w - 2 * side) / 2, h * .9 / RATIO);
    let off = offsetFor(pos);
    if (turn) off = lerp(off, offsetFor(pos + turn.dir), smooth(progressOf(turn)));
    view = { S, off, w, h };

    gl.uniform2f(loc.scale, 2 * S / w, 2 * S / h);
    gl.uniform1f(loc.off, off);
    gl.uniform3f(loc.cam, -off, 0, CAM_D);

    let cover = [0, 0], lift = 0;
    if (turn) {
      const [aS, aT] = bendAngles(turn);
      cover = fillPage(turnMesh.data, aS, aT, turn.skew);
      lift = Math.sin(Math.PI * progressOf(turn));
    }

    // pages lying flat
    const L = turn && turn.dir > 0 ? pos + 1 : pos;
    const R = turn && turn.dir < 0 ? pos - 2 : pos - 1;
    gl.uniform1f(loc.spec, 0);
    gl.uniform1f(loc.shadow, lift);
    gl.uniform2f(loc.cover, cover[0], cover[1]);
    // contact shadow follows the pages actually on the table plus the turning page
    const rect = single ? [-1, 0] : [L < sheets.length ? -1 : 0, R >= 0 ? 1 : 0];
    if (turn && !single) { rect[0] = Math.min(rect[0], cover[0]); rect[1] = Math.max(rect[1], cover[1]); }
    if (L < sheets.length) drawMesh(leftMesh, sheets[L].front, sheets[L].back);
    if (R >= 0) drawMesh(rightMesh, sheets[R].front, sheets[R].back);

    // the page being turned
    if (turn) {
      gl.bindBuffer(gl.ARRAY_BUFFER, turnMesh.vbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, turnMesh.data);
      gl.uniform1f(loc.shadow, 0);
      gl.uniform1f(loc.spec, 1);
      const sh = sheets[turn.sheet];
      drawMesh(turnMesh, sh.front, sh.back);
    }

    // contact shadow under the book
    const x0 = w / 2 + (rect[0] + off) * S, x1 = w / 2 + (rect[1] + off) * S;
    Object.assign(shadowEl.style, {
      left: x0 + 'px', width: Math.max(0, x1 - x0) + 'px',
      top: (h / 2 - RATIO / 2 * S) + 'px', height: RATIO * S + 'px',
    });
  }

  /* ---------------- turning ---------------- */
  function startTurn(dir, peek) {
    turn = { sheet: dir > 0 ? pos : pos - 1, dir, t: dir > 0 ? 0 : 1, skew: .18, peek: !!peek };
  }
  function animateTo(to, dur, ease, done) {
    anim = { from: turn.t, to, start: performance.now(), dur: reduceMotion.matches ? 1 : dur, ease, done };
    requestFrame();
  }
  function finish() { pos += turn.dir; turn = null; updateUI(true); }
  function cancel() { turn = null; requestFrame(); }
  const busy = () => !!anim && !(turn && turn.peek);

  function go(dir) {
    if (busy() || drag) return;
    if (turn && turn.dir !== dir) { anim = null; turn = null; }
    if (!turn) { if (!canTurn(dir)) return; startTurn(dir); }
    turn.peek = false;
    const to = dir > 0 ? 1 : 0;
    const fresh = Math.abs(turn.t - (1 - to)) < 1e-3;
    animateTo(to, 150 + 950 * Math.abs(to - turn.t), fresh ? easeInOut : easeOut, finish);
  }
  function jump(p) {
    anim = null; turn = null;
    pos = clamp(p, 0, maxPos());
    updateUI(true); requestFrame();
  }

  /* ---------------- labels ---------------- */
  function visiblePages() {
    if (single) return [pos];
    if (pos === 0) return [0];
    if (pos === sheets.length) return [PAGES.length - 1];
    return [2 * pos - 1, 2 * pos];   // right page, then left page
  }
  function updateUI(announce) {
    const vis = visiblePages();
    pageNow.textContent = vis.map(i => urdu(i + 1)).join('–');
    pageTotal.textContent = urdu(PAGES.length);
    prevBtn.disabled = pos === 0;
    nextBtn.disabled = pos === maxPos();
    const label = (vis.length > 1 ? 'صفحات ' : 'صفحہ ') + vis.map(i => urdu(i + 1)).join(' اور ') +
      ': ' + vis.map(i => PAGES[i].alt).join('؛ ');
    canvas.setAttribute('aria-label', label);
    if (announce) statusEl.textContent = label;
  }

  /* ---------------- input ---------------- */
  nextBtn.addEventListener('click', () => go(1));
  prevBtn.addEventListener('click', () => go(-1));

  document.addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowLeft') { go(1); e.preventDefault(); }       // Urdu: next page is to the left
    else if (e.key === 'ArrowRight') { go(-1); e.preventDefault(); }
    else if (e.key === 'Home') { jump(0); e.preventDefault(); }
    else if (e.key === 'End') { jump(maxPos()); e.preventDefault(); }
  });

  function toWorld(e) {
    const r = canvas.getBoundingClientRect();
    const x = (e.clientX - r.left - view.w / 2) / view.S - view.off;
    const y = (view.h / 2 - (e.clientY - r.top)) / view.S;
    return { x, y, v: y / RATIO + .5, onPage: Math.abs(y) <= RATIO / 2 };
  }

  let drag = null;
  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    drag = { x: e.clientX, lastX: e.clientX, lastT: performance.now(), vx: 0, moved: false };
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* pointer already gone */ }
  });

  canvas.addEventListener('pointermove', e => {
    if (!drag) { hoverPeek(e); return; }
    const dx = e.clientX - drag.x;
    if (!drag.moved) {
      if (Math.abs(dx) < 6) return;
      if (busy()) { drag = null; return; }
      const dir = dx > 0 ? 1 : -1;          // drag to the right = next page
      if (turn && turn.dir !== dir) { anim = null; turn = null; }
      if (!turn) { if (!canTurn(dir)) { drag = null; return; } startTurn(dir); }
      anim = null;
      turn.peek = false;
      turn.skew = clamp((toWorld(e).v - .5) * 1.4, -.7, .7);
      drag.moved = true;
      drag.t0 = turn.t;
      canvas.classList.add('dragging');
    }
    const now = performance.now();
    drag.vx = (e.clientX - drag.lastX) / Math.max(1, now - drag.lastT);
    drag.lastX = e.clientX; drag.lastT = now;
    turn.t = clamp(drag.t0 + dx / view.S / (single ? 1 : 1.7), 0, 1);
    requestFrame();
  });

  function endDrag(e, cancelled) {
    if (!drag) return;
    const d = drag; drag = null;
    canvas.classList.remove('dragging');
    if (d.moved && turn) {
      const flick = d.vx * turn.dir > .5;
      const done = !cancelled && (progressOf(turn) > .35 || flick);
      const to = done === (turn.dir > 0) ? 1 : 0;
      animateTo(to, 120 + 700 * Math.abs(to - turn.t), easeOut, done ? finish : cancel);
    } else if (!d.moved && !cancelled) {
      const p = toWorld(e);
      if (!p.onPage) return;
      if (single) go(p.x < -.35 ? 1 : -1);
      else if (p.x >= -1 && p.x < 0) go(1);
      else if (p.x > 0 && p.x <= 1) go(-1);
    }
  }
  canvas.addEventListener('pointerup', e => endDrag(e, false));
  canvas.addEventListener('pointercancel', e => endDrag(e, true));

  // Mouse near a page's outer edge lifts its corner a little
  function hoverPeek(e) {
    if (e.pointerType !== 'mouse' || single) return;
    const p = toWorld(e);
    let want = 0;
    if (p.onPage && p.x > -1 && p.x < -.8 && canTurn(1)) want = 1;
    else if (p.onPage && p.x < 1 && p.x > .8 && canTurn(-1)) want = -1;
    const overPage = p.onPage && ((p.x > -1 && p.x < 0 && canTurn(1)) || (p.x > 0 && p.x < 1 && canTurn(-1)));
    canvas.style.cursor = overPage ? 'pointer' : '';
    if (busy()) return;
    if (want && !turn) {
      startTurn(want, true);
      turn.skew = clamp((p.v - .5) * 1.4, -.7, .7);
      animateTo(want > 0 ? .055 : .945, 380, easeOut);
    } else if (!want && turn && turn.peek && !(anim && anim.done === cancel)) {
      animateTo(turn.dir > 0 ? 0 : 1, 300, easeOut, cancel);
    }
  }
  canvas.addEventListener('pointerleave', () => {
    if (!drag && turn && turn.peek && !busy()) animateTo(turn.dir > 0 ? 0 : 1, 300, easeOut, cancel);
  });

  // Switch between the two-page spread and single pages, keeping the reader's place
  mq.addEventListener('change', () => {
    const wasSingle = single;
    single = mq.matches;
    if (wasSingle === single) return;
    anim = null; turn = null;
    buildSheets();
    pos = single ? Math.max(0, 2 * pos - 1) : Math.floor((pos + 1) / 2);
    pos = clamp(pos, 0, maxPos());
    updateUI(false); requestFrame();
  });

  new ResizeObserver(requestFrame).observe(canvas);
  updateUI(false);
  requestFrame();
})();
