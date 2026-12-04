/*
 * Live, slowly drifting sea of cumulus behind the hero, ray-marched in WebGL2.
 *
 * The cloud noise, cloud shaping and lighting model are adapted from Nightscape by Weeb Labs
 * (https://github.com/WeebLabs/Nightscape), MIT License, Copyright (c) 2026 Weeb Labs.
 * See THIRD_PARTY_NOTICES.md in this folder.
 *
 * A still frame (images/hero-sky.webp) paints first; the live render fades in over it once
 * it's ready. Reduced motion, Save-Data or no WebGL2 keeps the still frame.
 * Plain script (no modules) so the page also works when opened straight from disk.
 */
(function () {
  "use strict";

  var NOISE_SIZE = 32;
  var SPEED = 1.1;
  var CAM_Y = 11.5;
  var FRAME_MS = 1000 / 60;
  var SCALE_MIN = 0.4;
  var GPU_BUDGET_MS = 7;

  // Self-contained so it can run in a Blob worker (its source is copied as text).
  function buildCloudNoise(N) {
    function mulberry32(seed) {
      var a = seed;
      return function () {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        var t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }
    var f32 = new Float32Array(1);
    var u32 = new Uint32Array(f32.buffer);
    function toHalf(v) {
      f32[0] = v;
      var x = u32[0];
      var sign = (x >>> 16) & 0x8000;
      var exp = ((x >>> 23) & 0xff) - 112;
      if (exp <= 0) return sign;
      return (sign | (exp << 10)) + ((x >>> 13) & 0x3ff) + ((x >>> 12) & 1);
    }

    var rnd = mulberry32(90210);
    var gradCache = new Map();
    var ptCache = new Map();

    function grads(P) {
      var g = gradCache.get(P);
      if (g) return g;
      g = new Float32Array(P * P * P * 3);
      for (var i = 0; i < P * P * P; i++) {
        var x, y, z, l;
        do {
          x = rnd() * 2 - 1;
          y = rnd() * 2 - 1;
          z = rnd() * 2 - 1;
          l = x * x + y * y + z * z;
        } while (l > 1 || l < 1e-4);
        l = Math.sqrt(l);
        g[i * 3] = x / l;
        g[i * 3 + 1] = y / l;
        g[i * 3 + 2] = z / l;
      }
      gradCache.set(P, g);
      return g;
    }
    function points(P) {
      var p = ptCache.get(P);
      if (p) return p;
      p = new Float32Array(P * P * P * 3);
      for (var i = 0; i < p.length; i++) p[i] = rnd();
      ptCache.set(P, p);
      return p;
    }
    function fade(t) {
      return t * t * t * (t * (t * 6 - 15) + 10);
    }
    function perlin(x, y, z, P) {
      var g = grads(P);
      var xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
      var xf = x - xi, yf = y - yi, zf = z - zi;
      var x0 = ((xi % P) + P) % P, y0 = ((yi % P) + P) % P, z0 = ((zi % P) + P) % P;
      var x1 = (x0 + 1) % P, y1 = (y0 + 1) % P, z1 = (z0 + 1) % P;
      var u = fade(xf), v = fade(yf), w = fade(zf);
      function d(a, b, c, dx, dy, dz) {
        var k = 3 * (a + P * (b + P * c));
        return g[k] * dx + g[k + 1] * dy + g[k + 2] * dz;
      }
      var n000 = d(x0, y0, z0, xf, yf, zf), n100 = d(x1, y0, z0, xf - 1, yf, zf);
      var n010 = d(x0, y1, z0, xf, yf - 1, zf), n110 = d(x1, y1, z0, xf - 1, yf - 1, zf);
      var n001 = d(x0, y0, z1, xf, yf, zf - 1), n101 = d(x1, y0, z1, xf - 1, yf, zf - 1);
      var n011 = d(x0, y1, z1, xf, yf - 1, zf - 1), n111 = d(x1, y1, z1, xf - 1, yf - 1, zf - 1);
      var nx00 = n000 + u * (n100 - n000), nx10 = n010 + u * (n110 - n010);
      var nx01 = n001 + u * (n101 - n001), nx11 = n011 + u * (n111 - n011);
      var nxy0 = nx00 + v * (nx10 - nx00), nxy1 = nx01 + v * (nx11 - nx01);
      return nxy0 + w * (nxy1 - nxy0);
    }
    function worley(x, y, z, P) {
      var pts = points(P);
      var xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
      var md = 1e9;
      for (var dz = -1; dz <= 1; dz++) {
        var cz = zi + dz, wz = ((cz % P) + P) % P;
        for (var dy = -1; dy <= 1; dy++) {
          var cy = yi + dy, wy = ((cy % P) + P) % P;
          for (var dx = -1; dx <= 1; dx++) {
            var cx = xi + dx, wx = ((cx % P) + P) % P;
            var k = 3 * (wx + P * (wy + P * wz));
            var px = cx + pts[k] - x, py = cy + pts[k + 1] - y, pz = cz + pts[k + 2] - z;
            var d2 = px * px + py * py + pz * pz;
            if (d2 < md) md = d2;
          }
        }
      }
      return Math.min(Math.sqrt(md), 1);
    }

    var T = N * N * N;
    var R = new Float32Array(T), G = new Float32Array(T), B = new Float32Array(T), A = new Float32Array(T);
    var idx = 0;
    for (var iz = 0; iz < N; iz++)
      for (var iy = 0; iy < N; iy++)
        for (var ix = 0; ix < N; ix++, idx++) {
          var x = (ix + 0.5) / N, y = (iy + 0.5) / N, z = (iz + 0.5) / N;
          var p = (perlin(x * 4, y * 4, z * 4, 4) + 0.5 * perlin(x * 8, y * 8, z * 8, 8) + 0.25 * perlin(x * 16, y * 16, z * 16, 16)) / 1.75;
          var w4 = 1 - worley(x * 4, y * 4, z * 4, 4);
          var w8 = 1 - worley(x * 8, y * 8, z * 8, 8);
          var w16 = 1 - worley(x * 16, y * 16, z * 16, 16);
          var w32 = 1 - worley(x * 32, y * 32, z * 32, 32);
          R[idx] = 0.6 * (0.625 * w4 + 0.25 * w8 + 0.125 * w16) + 0.4 * (p * 0.5 + 0.5);
          G[idx] = 0.5 * w8 + 0.3 * w16 + 0.2 * w32;
          B[idx] = perlin(x * 2, y * 2, z * 2, 2) + 0.5 * perlin(x * 4, y * 4, z * 4, 4) + 0.25 * perlin(x * 8, y * 8, z * 8, 8) + 0.125 * perlin(x * 16, y * 16, z * 16, 16);
          A[idx] = perlin(x * 2, y * 2, z * 2, 2) + 0.3 * perlin(x * 4, y * 4, z * 4, 4);
        }

    function range(a) {
      var s = Float32Array.from(a).sort();
      return [s[Math.floor(s.length * 0.005)], s[Math.floor(s.length * 0.995)]];
    }
    var rr = range(R), gr = range(G), br = range(B), ar = range(A);
    function q(v, r) {
      return toHalf(Math.max(0, Math.min(1, (v - r[0]) / (r[1] - r[0]))));
    }
    var data = new Uint16Array(T * 4);
    for (var i = 0; i < T; i++) {
      data[i * 4] = q(R[i], rr);
      data[i * 4 + 1] = q(G[i], gr);
      data[i * 4 + 2] = q(B[i], br);
      data[i * 4 + 3] = q(A[i], ar);
    }
    return data;
  }

  // Off the main thread when possible; a Blob worker works from file:// too.
  function buildNoise() {
    return new Promise(function (resolve) {
      var url;
      try {
        var src =
          buildCloudNoise.toString() +
          "\nself.onmessage=function(e){var d=buildCloudNoise(e.data);self.postMessage(d,[d.buffer]);};";
        url = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
        var worker = new Worker(url);
        worker.onmessage = function (e) {
          resolve(e.data);
          worker.terminate();
          URL.revokeObjectURL(url);
        };
        worker.onerror = function () {
          worker.terminate();
          URL.revokeObjectURL(url);
          resolve(buildCloudNoise(NOISE_SIZE));
        };
        worker.postMessage(NOISE_SIZE);
      } catch (_) {
        if (url) URL.revokeObjectURL(url);
        resolve(buildCloudNoise(NOISE_SIZE));
      }
    });
  }

  var VERT = [
    "#version 300 es",
    "in vec2 aPos;",
    "void main() { gl_Position = vec4(aPos, 0.0, 1.0); }",
  ].join("\n");

  var FRAG = `#version 300 es
precision highp float;
precision mediump sampler3D;

uniform sampler3D uNoise;
uniform vec2 uRes;
uniform vec3 uCam;
uniform float uFrame;

out vec4 outColor;

const vec3 SUN = vec3(-0.42, 0.58, 0.70);
const vec3 SUN_COL = vec3(1.0, 0.975, 0.94);
const vec3 SKY_TOP = vec3(0.035, 0.27, 0.78);
const vec3 SKY_HOR = vec3(0.30, 0.60, 0.97);
const vec3 HAZE = vec3(0.50, 0.70, 0.98);
const vec3 AMB_LO = vec3(0.30, 0.45, 0.78);
const vec3 AMB_HI = vec3(0.70, 0.80, 0.97);
const float SIG = 1.7;
const float Y_LO = -5.0;
const float Y_HI = 17.0;
const float T_FAR = 150.0;

vec4 N(vec3 p) { return textureLod(uNoise, p, 0.0); }

float deckTop(vec2 xz, out float heap) {
  float a = N(vec3(xz * (1.0 / 90.0), 0.137)).a;
  float b = N(vec3(xz.yx * (1.0 / 28.0) + 0.31, 0.583)).b;
  float h = N(vec3(xz * (1.0 / 45.0) + 0.47, 0.391)).a;
  heap = smoothstep(0.52, 0.92, h);
  return -1.6 + a * 3.2 + b * 1.3 + heap * 8.5;
}

float field(vec3 p, float t) {
  float heap;
  float top = deckTop(p.xz, heap);
  float sd = top - p.y;
  if (sd < -6.0) return sd;
  float lob = 0.62 * N(p * (1.0 / 24.0) + vec3(0.53, 0.11, 0.29)).r
            + 0.38 * N(p * (1.0 / 12.0) + vec3(0.17, 0.71, 0.41)).r;
  float bilAmt = smoothstep(110.0, 40.0, t);
  float bil = 0.5;
  if (bilAmt > 0.0) {
    bil = N(p * (1.0 / 7.5)).r;
    float fine = smoothstep(40.0, 16.0, t);
    if (fine > 0.0) bil = mix(bil, 0.64 * bil + 0.36 * N(p * (1.0 / 3.75) + 0.37).r, fine);
    bil = mix(0.5, bil, bilAmt);
  }
  sd += (lob - 0.5) * mix(2.6, 7.0, heap) + (bil - 0.5) * 2.4;
  float det = smoothstep(16.0, 6.0, t);
  if (det > 0.0 && sd > -0.4 && sd < 0.8) sd -= (1.0 - N(p * (1.0 / 2.6)).g) * 0.3 * det;
  return sd;
}

float coarse(vec3 p) {
  float heap;
  float top = deckTop(p.xz, heap);
  float lob = N(p * (1.0 / 24.0) + vec3(0.53, 0.11, 0.29)).r;
  return top - p.y + (lob - 0.5) * mix(2.6, 7.0, heap);
}

float dens(float sd) { return clamp((sd + 0.1) * 1.3, 0.0, 1.0); }
float hg(float c, float g) { float g2 = g * g; return (1.0 - g2) / (12.566 * pow(1.0 + g2 - 2.0 * g * c, 1.5)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

vec3 sky(vec3 rd, vec3 sun) {
  vec3 c = mix(SKY_HOR, SKY_TOP, smoothstep(-0.02, 0.55, rd.y));
  c += vec3(0.9, 0.95, 1.0) * 0.12 * pow(max(dot(rd, sun), 0.0), 6.0);
  return c;
}

void main() {
  vec2 ndc = (gl_FragCoord.xy / uRes) * 2.0 - 1.0;
  float aspect = uRes.x / uRes.y;
  vec3 sun = normalize(SUN);
  const float PITCH = 0.12;
  const float TAN_HALF = 0.42;
  vec3 fw = vec3(0.0, sin(PITCH), -cos(PITCH));
  vec3 rt = vec3(1.0, 0.0, 0.0);
  vec3 up = cross(rt, fw);
  vec3 rd = normalize(fw + rt * ndc.x * TAN_HALF * aspect + up * ndc.y * TAN_HALF);
  vec3 ro = uCam;

  vec3 bg = sky(rd, sun);
  float tMax = T_FAR;
  if (rd.y > 0.0) tMax = min(tMax, (Y_HI - ro.y) / rd.y);
  else tMax = min(tMax, (Y_LO - ro.y) / rd.y);

  float mu = dot(rd, sun);
  float ph = mix(hg(mu, 0.55), hg(mu, -0.25), 0.65) * 12.566;
  vec3 S = vec3(0.0);
  float T = 1.0;
  vec2 fc = gl_FragCoord.xy + 5.588238 * uFrame;
  float jit = fract(52.9829189 * fract(dot(fc, vec2(0.06711056, 0.00583715))));
  float t = 0.05 + 0.15 * jit;

  for (int i = 0; i < 128; i++) {
    if (t > tMax || T < 0.03) break;
    vec3 p = ro + rd * t;
    float sj = fract(jit + float(i) * 0.618034);
    float dt = min(0.12 + t * 0.012, 0.95) * (0.55 + 0.9 * sj);
    float sd = field(p, t);
    if (sd < -0.35) {
      t += max(dt, -sd * 0.3);
      continue;
    }
    float ramp = 1.1 / max(1.0, 0.1 * t);
    float d = clamp((sd + 0.2) * ramp, 0.0, 1.0);
    if (d > 0.004) {
      float od = dens(field(p + sun * 0.6, 200.0)) * 0.6 + dens(coarse(p + sun * 2.2)) * 1.8;
      float e = ph * (exp(-od * SIG) + 0.34 * exp(-od * SIG * 0.40) + 0.14 * exp(-od * SIG * 0.17));
      float powder = 1.0 - exp(-max(sd, 0.0) * 2.6 - d * 0.5);
      float pf = mix(0.55, 1.0, powder);
      float hgt = clamp((p.y + 4.0) / 14.0, 0.0, 1.0);
      float occ = exp(-max(sd, 0.0) * 0.35);
      vec3 amb = mix(AMB_LO, AMB_HI, sqrt(hgt)) * (0.35 + 0.65 * occ);
      vec3 L = SUN_COL * e * pf * 1.45 + amb * 0.5;
      L = mix(L, HAZE, 1.0 - exp(-t * 0.0055));
      float tr = exp(-d * SIG * dt);
      S += T * L * (1.0 - tr);
      T *= tr;
    }
    t += dt;
  }

  float a = 1.0 - T;
  vec3 c = a > 0.0 ? S / a : vec3(0.0);
  c = c / (1.0 + max(c - 0.85, 0.0) * 0.9);
  vec3 col = c * a + bg * T;
  col += (hash(gl_FragCoord.xy + 7.0) - 0.5) / 255.0;
  outColor = vec4(col, 1.0);
}
`;

  function compile(gl, type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  }

  function nextFrame() {
    return new Promise(function (r) {
      requestAnimationFrame(r);
    });
  }

  async function createSky(canvas, noise) {
    var gl = canvas.getContext("webgl2", { antialias: false, alpha: false, depth: false, stencil: false });
    if (!gl) return null;

    var prog = gl.createProgram();
    var vs = compile(gl, gl.VERTEX_SHADER, VERT);
    var fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);

    var par = gl.getExtension("KHR_parallel_shader_compile");
    if (par) {
      while (!gl.getProgramParameter(prog, par.COMPLETION_STATUS_KHR)) await nextFrame();
    }
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn(gl.getShaderInfoLog(fs) || gl.getProgramInfoLog(prog));
      return null;
    }
    gl.useProgram(prog);

    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, "aPos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    var tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_3D, tex);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, NOISE_SIZE, NOISE_SIZE, NOISE_SIZE, 0, gl.RGBA, gl.HALF_FLOAT, noise);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R].forEach(function (w) {
      gl.texParameteri(gl.TEXTURE_3D, w, gl.REPEAT);
    });
    gl.uniform1i(gl.getUniformLocation(prog, "uNoise"), 0);

    var uRes = gl.getUniformLocation(prog, "uRes");
    var uCam = gl.getUniformLocation(prog, "uCam");
    var uFrame = gl.getUniformLocation(prog, "uFrame");

    // History buffer: each frame blends ~14% into the last so sampling noise averages away.
    var fbo = gl.createFramebuffer();
    var rb = gl.createRenderbuffer();
    var hw = 0, hh = 0, frame = 0, fresh = true;

    var timer = gl.getExtension("EXT_disjoint_timer_query_webgl2");
    var pending = [];
    var gpu = null;

    return {
      resize: function (scale) {
        var w = Math.max(1, Math.round(canvas.clientWidth * scale));
        var h = Math.max(1, Math.round(canvas.clientHeight * scale));
        if (w === hw && h === hh) return;
        var nfbo = gl.createFramebuffer();
        var nrb = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, nrb);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, w, h);
        gl.bindFramebuffer(gl.FRAMEBUFFER, nfbo);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, nrb);
        if (hw && !fresh) {
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fbo);
          gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, nfbo);
          gl.blitFramebuffer(0, 0, hw, hh, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.LINEAR);
        } else {
          fresh = true;
        }
        gl.deleteFramebuffer(fbo);
        gl.deleteRenderbuffer(rb);
        fbo = nfbo;
        rb = nrb;
        hw = canvas.width = w;
        hh = canvas.height = h;
        gl.viewport(0, 0, w, h);
        gl.uniform2f(uRes, w, h);
      },
      gpuMs: function () {
        return gpu;
      },
      draw: function (time) {
        if (timer) {
          while (pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) {
            var done = pending.shift();
            var ns = gl.getQueryParameter(done, gl.QUERY_RESULT);
            gl.deleteQuery(done);
            if (gl.getParameter(timer.GPU_DISJOINT_EXT)) continue;
            gpu = gpu === null ? ns / 1e6 : gpu * 0.85 + (ns / 1e6) * 0.15;
          }
        }
        var q = timer && pending.length < 4 ? gl.createQuery() : null;
        if (q) gl.beginQuery(timer.TIME_ELAPSED_EXT, q);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.uniform3f(uCam, 0, CAM_Y, -time * SPEED);
        gl.uniform1f(uFrame, frame++ % 64);
        if (fresh) {
          gl.disable(gl.BLEND);
          fresh = false;
        } else {
          gl.enable(gl.BLEND);
          gl.blendColor(0, 0, 0, 0.14);
          gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
        }
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fbo);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
        gl.blitFramebuffer(0, 0, hw, hh, 0, 0, hw, hh, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        if (q) {
          gl.endQuery(timer.TIME_ELAPSED_EXT);
          pending.push(q);
        }
      },
    };
  }

  function mount(canvas) {
    var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var conn = navigator.connection;
    if (reduced || (conn && conn.saveData)) return;

    var sky = null;
    var visible = true;
    var coarsePointer = window.matchMedia("(pointer: coarse)").matches;
    var scaleMax = Math.min(window.devicePixelRatio || 1, 1.5);
    var scale = Math.min(scaleMax, coarsePointer ? 0.7 : 1);
    var clock = 0, last = 0, lastDraw = 0, ema = FRAME_MS, lastAdjust = 0, canGrow = true;

    function loop(now) {
      requestAnimationFrame(loop);
      if (!sky || !visible) return;
      if (lastDraw && now - lastDraw < FRAME_MS - 2) return;
      if (last) clock += Math.min(now - last, 100) / 1000;
      last = now;
      if (lastDraw) ema = ema * 0.9 + (now - lastDraw) * 0.1;
      lastDraw = now;

      // Pick the sharpest resolution the GPU can hold at 60fps.
      if (!lastAdjust) lastAdjust = now;
      if (now - lastAdjust > 1500) {
        var g = sky.gpuMs();
        var next = scale;
        if (g !== null) {
          if (g > GPU_BUDGET_MS * 1.25) next = scale * Math.max(0.7, Math.sqrt(GPU_BUDGET_MS / g));
          else if (g < GPU_BUDGET_MS * 0.6) next = scale * 1.15;
        } else if (ema > FRAME_MS * 1.3) {
          next = scale * 0.8;
          canGrow = false;
        } else if (canGrow && ema < FRAME_MS * 1.08) {
          next = scale * 1.1;
        }
        next = Math.min(scaleMax, Math.max(SCALE_MIN, next));
        if (Math.abs(next - scale) > 0.02) {
          scale = next;
          sky.resize(scale);
          lastAdjust = now;
        }
      }
      sky.draw(clock);
      canvas.dataset.ready = "true";
    }

    var noisePromise = buildNoise();

    async function start() {
      try {
        var noise = await noisePromise;
        sky = await createSky(canvas, noise);
      } catch (_) {
        sky = null;
      }
      if (!sky) return;
      sky.resize(scale);
      new ResizeObserver(function () {
        if (sky) sky.resize(scale);
      }).observe(canvas);
      new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
        last = 0;
        lastDraw = 0;
      }).observe(canvas);
      requestAnimationFrame(loop);
    }

    var idle = window.requestIdleCallback || function (cb) { return setTimeout(cb, 200); };
    idle(function () { start(); }, { timeout: 500 });
  }

  document.querySelectorAll("canvas[data-sky]").forEach(mount);
})();
