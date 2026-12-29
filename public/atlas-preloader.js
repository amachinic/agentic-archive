(function () {
  "use strict";

  var root = document.documentElement;
  var overlay = document.querySelector("[data-atlas-preloader]");
  if (root.dataset.atlasBoot !== "loading" || !overlay || overlay.dataset.initialized === "true") return;
  overlay.dataset.initialized = "true";

  var canvas = overlay.querySelector("[data-atlas-preloader-canvas]");
  var pctEl = overlay.querySelector("[data-atlas-preloader-progress]");
  var veil = overlay.querySelector("[data-atlas-preloader-veil]");
  if (!(canvas instanceof HTMLCanvasElement) || !pctEl || !veil) return;

  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var actualProgress = Math.max(5, Number(root.dataset.atlasBootProgress) || 0);
  var appReady = root.dataset.atlasBootReady === "true";
  var leaving = false;
  var raf = 0;
  var fallbackTimer = 0;
  var reducedTimer = 0;

  function clampProgress(value) {
    return Math.max(0, Math.min(100, Number(value) || 0));
  }

  function acceptProgress(value, ready) {
    actualProgress = Math.max(actualProgress, clampProgress(value));
    if (ready) {
      appReady = true;
      actualProgress = 100;
    }
    root.dataset.atlasBootProgress = String(Math.floor(actualProgress));
  }

  function onProgress(event) {
    var detail = event && event.detail;
    acceptProgress(typeof detail === "number" ? detail : detail && detail.progress, false);
  }

  function onReady() {
    acceptProgress(100, true);
  }

  window.addEventListener("atlas:boot-progress", onProgress);
  window.addEventListener("atlas:boot-ready", onReady);
  acceptProgress(actualProgress, appReady);

  function lockApp() {
    if (root.dataset.atlasBoot !== "loading") return;
    var app = document.querySelector(".app");
    if (app) {
      app.setAttribute("inert", "");
      app.setAttribute("aria-hidden", "true");
    }
    overlay.focus({ preventScroll: true });
    acceptProgress(15, false);
  }

  function unlockApp() {
    var app = document.querySelector(".app");
    if (app) {
      app.removeAttribute("inert");
      app.removeAttribute("aria-hidden");
    }
  }

  var appLockObserver;
  if (document.querySelector(".app")) {
    lockApp();
  } else if (document.readyState === "loading") {
    appLockObserver = new MutationObserver(function () {
      if (!document.querySelector(".app")) return;
      appLockObserver.disconnect();
      lockApp();
    });
    appLockObserver.observe(document.body || document.documentElement, { childList: true, subtree: true });
    document.addEventListener("DOMContentLoaded", function () {
      appLockObserver.disconnect();
      lockApp();
    }, { once: true });
  } else {
    lockApp();
  }

  /* A failed image or client chunk must not strand the user behind a cover.
     This is only a release backstop; normal completion comes from GraphView. */
  fallbackTimer = window.setTimeout(function () {
    root.dataset.atlasBootFallback = "timeout";
    acceptProgress(100, true);
  }, 12000);

  /* The Atlas mark. */
  var MARK = [
    "M48.38,104.3c18.97-19.86,30.51-46.8,32.49-75.87.46-6.75.34-13.84.23-20.71-.03-1.96-.06-3.9-.08-5.82l-.02-1.98H17.06C7.56-.07-.14,7.63-.14,17.13v117.07c18.58-5.7,35.06-15.81,48.52-29.9Z",
    "M157.38,137.46c-18.57-15.1-47.48-25.24-71.93-25.24-3.58,0-7.06.21-10.26.63-29.09,2.27-54.39,14.27-75.33,35.7v6.18c0,9.5,7.7,17.21,17.21,17.21h137.59c9.5,0,17.21-7.7,17.21-17.21v-3.77c-4.22-4.56-9.01-9.04-14.48-13.49Z",
    "M154.65-.07h-73.66l6.27.08s-.03,4.89-.04,6.37c-.07,9.19-.13,18.7.74,27.44,2.61,27.12,14.68,52.65,33.97,71.88,13.83,13.98,31.16,24.07,49.91,29.42V17.13C171.86,7.63,164.15-.07,154.65-.07Z"
  ];
  var CUT = "M87.97,33.82c-.88-8.75-.81-18.25-.74-27.44.01-1.48.04-6.37.04-6.37l-6.27-.08.02,1.98c.02,1.92.05,3.86.08,5.82.11,6.86.23,13.96-.23,20.71-1.98,29.07-13.51,56.01-32.49,75.87-13.46,14.09-29.94,24.2-48.52,29.9v14.34c20.94-21.43,46.24-33.43,75.33-35.7,3.2-.41,6.68-.63,10.26-.63,24.45,0,53.36,10.15,71.93,25.24,5.47,4.45,10.26,8.93,14.48,13.49v-15.84c-18.75-5.35-36.08-15.44-49.91-29.42-19.29-19.22-31.36-44.75-33.97-71.88Z";

  var GRID = 80;
  var SIZE = 240;
  var STEP = 190;
  var dpr = (window.devicePixelRatio || 1) >= 1.5 ? 2 : 1;
  /* The mark is drawn on a sheet of its own, with room round it for the blur
     to fall off in, and shown through the lens below. */
  var PAD = 48;
  var FULL = (SIZE + PAD * 2) * dpr;
  var sheet = document.createElement("canvas");
  sheet.width = FULL;
  sheet.height = FULL;
  var ctx = sheet.getContext("2d");
  if (!ctx) return;
  ctx.scale(dpr, dpr);
  ctx.translate(PAD, PAD);

  function fit(el) {
    el.width = FULL;
    el.height = FULL;
    el.style.width = el.style.height = FULL / dpr + "px";
  }
  fit(canvas);

  /* ---- the lens ----
     A gaussian blur in two passes, across then down. It is a little stronger
     away from the middle, so the mark comes into focus from its centre out.
     Where WebGL is missing or lost the sheet is shown as it is. */
  function makeLens() {
    var gl = canvas.getContext("webgl", { alpha: true, antialias: false, premultipliedAlpha: true });
    if (!gl) return null;
    var program = gl.createProgram();
    [[gl.VERTEX_SHADER,
      "attribute vec2 p; varying vec2 uv; void main(){ uv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }"],
    [gl.FRAGMENT_SHADER,
      "precision highp float; varying vec2 uv; uniform sampler2D t; uniform vec2 d; uniform float s;" +
      "void main(){" +
      "  float w = s * (.75 + .9 * smoothstep(0., .5, distance(uv, vec2(.5))));" +
      "  if (w < .2) { gl_FragColor = texture2D(t, uv); return; }" +
      "  vec4 sum = vec4(0.); float all = 0.;" +
      "  for (int i = -12; i <= 12; i++) {" +
      "    float x = float(i) / 12. * 2.6; float g = exp(-.5 * x * x);" +
      "    sum += texture2D(t, uv + d * x * w) * g; all += g;" +
      "  }" +
      "  gl_FragColor = sum / all;" +
      "}"]].forEach(function (part) {
      var shader = gl.createShader(part[0]);
      gl.shaderSource(shader, part[1]);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    });
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var at = gl.getAttribLocation(program, "p");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    var dir = gl.getUniformLocation(program, "d");
    var strength = gl.getUniformLocation(program, "s");
    function texture() {
      var tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      return tex;
    }
    var source = texture();
    var half = texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, FULL, FULL, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    var buffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, half, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) return null;
    gl.viewport(0, 0, FULL, FULL);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    return function (blur) {
      gl.bindTexture(gl.TEXTURE_2D, source);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
      gl.uniform1f(strength, blur * dpr);
      gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
      gl.uniform2f(dir, 1 / FULL, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindTexture(gl.TEXTURE_2D, half);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.uniform2f(dir, 0, 1 / FULL);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
  }

  /* a canvas that has held WebGL can never be drawn on flat: swap it */
  function flat() {
    var next = canvas.cloneNode(false);
    fit(next);
    canvas.replaceWith(next);
    canvas = next;
    var out = canvas.getContext("2d");
    return function () {
      if (!out) return;
      out.clearRect(0, 0, FULL, FULL);
      out.drawImage(sheet, 0, 0);
    };
  }
  var lens = null;
  if (!reduced) {
    try { lens = makeLens(); } catch (error) { lens = null; }
    if (lens) canvas.addEventListener("webglcontextlost", function () { show = flat(); show(0); }, { once: true });
  }
  root.dataset.atlasLens = lens ? "webgl" : "flat";
  var show = lens || flat();

  function markCanvas(resolution) {
    var mark = document.createElement("canvas");
    mark.width = resolution;
    mark.height = resolution;
    var markCtx = mark.getContext("2d");
    markCtx.scale(resolution / 172, resolution / 172);
    markCtx.fillStyle = "#f0f0f0";
    MARK.forEach(function (path) { markCtx.fill(new Path2D(path)); });
    markCtx.globalCompositeOperation = "destination-out";
    markCtx.fill(new Path2D(CUT));
    return mark;
  }

  var HIRES = SIZE * dpr;
  var hi = markCanvas(HIRES);
  var LADDER = [8, 10, 12, 16, 20, 24, 30, 40, 48, 60, 80];
  var targetsByGrid = {};
  LADDER.forEach(function (grid) {
    var mip = document.createElement("canvas");
    mip.width = grid;
    mip.height = grid;
    var mipCtx = mip.getContext("2d", { willReadFrequently: true });
    mipCtx.imageSmoothingEnabled = true;
    mipCtx.drawImage(hi, 0, 0, grid, grid);
    var data = mipCtx.getImageData(0, 0, grid, grid).data;
    var targets = new Float32Array(grid * grid);
    for (var i = 0; i < grid * grid; i += 1) targets[i] = data[i * 4 + 3] / 255;
    targetsByGrid[grid] = targets;
  });

  function hash(a, b) {
    var h = (a * 374761393 + b * 668265263) >>> 0;
    h = (h ^ (h >>> 13)) * 1274126177;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function drawCellsLayer(progress, step, closeT, introT, grid, layerAlpha) {
    var targets = targetsByGrid[grid];
    var cell = SIZE / grid;
    /* the same share of every cell, or the finer grids come out darker */
    var gap = cell * 0.18 * (1 - closeT);
    var radius = cell * 0.22 * (1 - closeT);
    ctx.fillStyle = "#f0f0f0";
    for (var i = 0; i < grid * grid; i += 1) {
      var row = Math.floor(i / grid);
      var col = i % grid;
      /* each cell glides to its next value instead of jumping to it */
      var beat = Math.floor(step);
      var glide = easeInOut(step - beat);
      var noise = reduced ? 0
        : (0.05 + (hash(i, beat) * (1 - glide) + hash(i, beat + 1) * glide) * 0.62) * (1 - 0.35 * progress);
      var alpha = noise + (targets[i] - noise) * progress;
      if (introT < 1) {
        var coarse = LADDER[0];
        var key = Math.floor(row * coarse / grid) * coarse + Math.floor(col * coarse / grid);
        alpha *= Math.min(1, Math.max(0, (introT - hash(key, 7777) * 0.72) / 0.28));
      }
      alpha *= layerAlpha;
      if (alpha < 0.015) continue;
      ctx.globalAlpha = alpha;
      var x = col * cell + gap / 2;
      var y = row * cell + gap / 2;
      var size = cell - gap;
      if (radius > 0.1 && ctx.roundRect) {
        ctx.beginPath();
        ctx.roundRect(x, y, size, size, radius);
        ctx.fill();
      } else {
        ctx.fillRect(x, y, size, size);
      }
    }
    ctx.globalAlpha = 1;
  }

  var tmp = document.createElement("canvas");
  /* over: how much of it lies over what is already drawn; none clears first */
  function drawResolution(amount, over) {
    var resolution = Math.min(HIRES, Math.round(GRID * Math.pow(HIRES / GRID, amount)));
    tmp.width = resolution;
    tmp.height = resolution;
    var tmpCtx = tmp.getContext("2d");
    tmpCtx.imageSmoothingEnabled = true;
    tmpCtx.drawImage(hi, 0, 0, resolution, resolution);
    if (over === undefined) ctx.clearRect(0, 0, SIZE, SIZE);
    else ctx.globalAlpha = over;
    /* through the lens the edge sharpens softly; shown flat, it steps */
    ctx.imageSmoothingEnabled = !!lens || resolution >= HIRES;
    ctx.drawImage(tmp, 0, 0, SIZE, SIZE);
    ctx.globalAlpha = 1;
  }

  var easeOutCubic = function (x) { return 1 - Math.pow(1 - x, 3); };
  var easeInOut = function (x) {
    return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
  };
  var LAND_MS = 80;
  var CLOSE_MS = 480;
  var REFINE_MS = 420;
  var HOLD_MS = 600;
  var INTRO_MS = 700;
  var COUNT_MS = reduced ? 0 : 2100;
  var TRAN_MS = 220;
  /* the blur, in pixels: how soft it arrives, and how soft it stays while
     the cells gather. It lifts a little at each finer grid, to hide the
     change, and is gone once the mark is whole. */
  var BLUR_IN = 13;
  var BLUR_HELD = 3.2;
  var BLUR_LIFT = 1.6;
  var heldBlur = BLUR_HELD;
  var shownPct = 0;
  var doneAt = null;
  var bornAt = null;
  var rungIdx = 0;
  var rungFrom = 0;
  var rungT0 = null;

  function finish() {
    if (leaving || root.dataset.atlasBoot !== "loading") return;
    leaving = true;
    window.clearTimeout(fallbackTimer);
    window.clearInterval(reducedTimer);
    try { sessionStorage.setItem("atlas-booted", "1"); } catch (error) {}
    veil.classList.add("is-on");
    root.dataset.atlasBoot = "leaving";
    window.setTimeout(function () {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("atlas:boot-progress", onProgress);
      window.removeEventListener("atlas:boot-ready", onReady);
      if (appLockObserver) appLockObserver.disconnect();
      unlockApp();
      root.dataset.atlasBoot = "ready";
      root.removeAttribute("aria-busy");
      delete root.dataset.atlasOverlay;
    }, reduced ? 130 : 510);
  }

  function frame(now) {
    if (root.dataset.atlasBoot !== "loading") return;
    raf = window.requestAnimationFrame(frame);
    if (bornAt === null) bornAt = now;
    paint(now);
    show(blurAt(now));
  }

  function blurAt(now) {
    if (doneAt === null) {
      var arrive = easeOutCubic(Math.min(1, (now - bornAt) / (INTRO_MS * 1.5)));
      var lift = rungT0 === null ? 0 : Math.sin(Math.PI * Math.min(1, (now - rungT0) / TRAN_MS));
      heldBlur = BLUR_IN + (BLUR_HELD * (1 - 0.35 * shownPct / 100) - BLUR_IN) * arrive + BLUR_LIFT * lift;
      return heldBlur;
    }
    /* one long pull into focus, across the cells closing up and the edge
       sharpening, so neither is seen as a step */
    var focus = Math.min(1, (now - doneAt) / (LAND_MS + CLOSE_MS + REFINE_MS));
    return heldBlur * (1 - easeInOut(focus));
  }

  function paint(now) {
    var introT = reduced ? 1 : Math.min(1, (now - bornAt) / INTRO_MS);

    if (doneAt === null) {
      var timeCap = COUNT_MS === 0 ? 100 : Math.min(100, ((now - bornAt) / COUNT_MS) * 100);
      var target = Math.min(timeCap, actualProgress);
      var gain = target >= 100 ? 0.12 : 0.07;
      var floor = target >= 100 ? 0.9 : 0.5;
      shownPct = Math.min(target, shownPct + Math.max(floor, (target - shownPct) * gain));
      if (shownPct >= 99.5 && appReady) {
        shownPct = 100;
        pctEl.textContent = "100%";
        doneAt = now;
      } else {
        pctEl.textContent = String(Math.floor(shownPct)).padStart(2, "0") + "%";
      }

      if (reduced) {
        drawResolution(1);
        return;
      }

      var wantedRung = Math.min(LADDER.length - 1, Math.floor((shownPct / 100) * LADDER.length));
      if (wantedRung > rungIdx && rungT0 === null) {
        rungFrom = rungIdx;
        rungIdx = wantedRung;
        rungT0 = now;
      }
      var p = shownPct / 100;
      var step = (now - bornAt) / STEP;
      ctx.clearRect(0, 0, SIZE, SIZE);
      if (rungT0 !== null) {
        var transition = easeInOut(Math.min(1, (now - rungT0) / TRAN_MS));
        drawCellsLayer(p, step, 0, introT, LADDER[rungFrom], 1 - transition);
        drawCellsLayer(p, step, 0, introT, LADDER[rungIdx], transition);
        if (now - rungT0 >= TRAN_MS) rungT0 = null;
      } else {
        drawCellsLayer(p, step, 0, introT, LADDER[rungIdx], 1);
      }
      return;
    }

    var elapsed = now - doneAt;
    if (reduced) {
      drawResolution(1);
      if (elapsed > 100) finish();
    } else if (elapsed < LAND_MS) {
      ctx.clearRect(0, 0, SIZE, SIZE);
      drawCellsLayer(1, 0, 0, 1, GRID, 1);
    } else if (elapsed < LAND_MS + CLOSE_MS) {
      ctx.clearRect(0, 0, SIZE, SIZE);
      /* the whole mark fades in over its cells. Closing the gaps themselves
         ended in a visible step, where rounded cells became square ones. */
      drawCellsLayer(1, 0, 0, 1, GRID, 1);
      drawResolution(0, easeInOut((elapsed - LAND_MS) / CLOSE_MS));
    } else if (elapsed < LAND_MS + CLOSE_MS + REFINE_MS) {
      drawResolution(easeInOut((elapsed - LAND_MS - CLOSE_MS) / REFINE_MS));
    } else {
      drawResolution(1);
      if (elapsed > LAND_MS + CLOSE_MS + REFINE_MS + HOLD_MS) finish();
    }
  }

  if (reduced) {
    drawResolution(1);
    show(0);
    reducedTimer = window.setInterval(function () {
      if (root.dataset.atlasBoot !== "loading") {
        window.clearInterval(reducedTimer);
        return;
      }
      pctEl.textContent = String(Math.floor(actualProgress)).padStart(2, "0") + "%";
      if (!appReady) return;
      pctEl.textContent = "100%";
      window.clearInterval(reducedTimer);
      window.setTimeout(finish, 100);
    }, 100);
  } else {
    raf = window.requestAnimationFrame(frame);
  }
})();
