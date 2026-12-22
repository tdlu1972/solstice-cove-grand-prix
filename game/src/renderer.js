// WebGL2 renderer: shader programs (sunlit lit/fog, sky dome with clouds, animated sea, billboard
// particles and ground decals), mesh and texture upload, and the per-frame draw passes.

import { FLOATS_PER_VERTEX } from './mesh-builder.js';

const LIT_VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; layout(location=2) in vec2 aUV; layout(location=3) in vec4 aColor;
uniform mat4 uViewProj; uniform mat4 uModel; uniform vec2 uUVOffset;
out vec3 vWorld; out vec3 vNormal; out vec2 vUV; out vec4 vColor;
void main(){ vec4 w = uModel*vec4(aPos,1.0); vWorld=w.xyz; vNormal=mat3(uModel)*aNormal; vUV=aUV+uUVOffset; vColor=aColor; gl_Position=uViewProj*w; }`;

const LIT_FS = `#version 300 es
precision highp float;
in vec3 vWorld; in vec3 vNormal; in vec2 vUV; in vec4 vColor;
uniform sampler2D uTex; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uSkyAmb; uniform vec3 uGroundAmb;
uniform vec3 uFogColor; uniform vec3 uCamPos; uniform float uFogDensity; uniform float uEmissive; uniform float uAlpha; uniform vec4 uTint; uniform float uSpec;
out vec4 o;
void main(){
  vec3 n = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorld);
  if (dot(n, V) < 0.0) n = -n;
  vec4 base = vColor * texture(uTex, vUV) * uTint;
  float ndl = max(dot(n, uSunDir), 0.0);
  vec3 amb = mix(uGroundAmb, uSkyAmb, n.y * 0.5 + 0.5);
  vec3 lit = base.rgb * (amb + uSunColor * ndl);
  vec3 H = normalize(uSunDir + V);
  lit += uSunColor * pow(max(dot(n, H), 0.0), 36.0) * uSpec;
  lit = mix(lit, base.rgb * 1.2, uEmissive);
  if (vWorld.y < 0.0) { float k = clamp(-vWorld.y / 5.0, 0.0, 1.0); lit = mix(lit, lit * vec3(0.3, 0.78, 0.82), 0.45 + 0.45 * k); }
  float d = length(vWorld - uCamPos);
  float f = 1.0 - exp(-pow(d * uFogDensity, 1.55));
  o = vec4(mix(lit, uFogColor, f), base.a * uAlpha);
}`;

const SKY_VS = `#version 300 es
layout(location=0) in vec2 aPos; out vec2 vNdc;
void main(){ vNdc = aPos; gl_Position = vec4(aPos, 0.99999, 1.0); }`;

const SKY_FS = `#version 300 es
precision highp float;
in vec2 vNdc; uniform mat4 uInvViewProj; uniform vec3 uCamPos; uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uTime;
out vec4 o;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<5;i++){ s+=a*n2(p); p*=2.03; a*=0.5; } return s; }
void main(){
  vec4 p = uInvViewProj * vec4(vNdc, 1.0, 1.0);
  vec3 dir = normalize(p.xyz / p.w - uCamPos);
  float t = dir.y;
  vec3 col = mix(uHorizon, uTop, pow(clamp(t, 0.0, 1.0), 0.42));
  if (t < 0.0) col = mix(uHorizon, uHorizon * vec3(0.82, 0.9, 0.98), clamp(-t * 4.0, 0.0, 1.0));
  float s = max(dot(dir, uSunDir), 0.0);
  col += uSunColor * (pow(s, 1400.0) * 3.0 + pow(s, 60.0) * 0.35 + pow(s, 6.0) * 0.12);
  if (t > 0.015) {
    vec2 uv = dir.xz / (t + 0.08) * 0.55 + vec2(uTime * 0.006, uTime * 0.002);
    float c = fbm(uv * 1.1);
    float cover = smoothstep(0.52, 0.78, c) * smoothstep(0.015, 0.22, t);
    vec3 cc = mix(vec3(1.0, 0.97, 0.93), vec3(0.86, 0.9, 0.98), smoothstep(0.6, 0.9, c));
    col = mix(col, cc, cover * 0.9);
  }
  o = vec4(col, 1.0);
}`;

const WATER_VS = `#version 300 es
layout(location=0) in vec3 aPos; uniform mat4 uViewProj; out vec3 vWorld;
void main(){ vWorld = aPos; gl_Position = uViewProj * vec4(aPos, 1.0); }`;

const WATER_FS = `#version 300 es
precision highp float;
in vec3 vWorld; uniform vec3 uCamPos; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uShallow; uniform vec3 uDeep; uniform vec3 uFogColor; uniform float uFogDensity; uniform float uTime;
out vec4 o;
void main(){
  vec3 p = vWorld;
  float w1 = sin(p.x * 0.07 + uTime * 0.9) * cos(p.z * 0.06 - uTime * 0.7);
  float w2 = sin((p.x + p.z) * 0.17 - uTime * 1.7);
  float w3 = sin((p.x * 0.7 - p.z) * 0.41 + uTime * 2.4);
  vec3 n = normalize(vec3(w2 * 0.09 + w3 * 0.05, 1.0, w1 * 0.1 - w3 * 0.05));
  vec3 V = normalize(uCamPos - p);
  float fres = pow(1.0 - max(dot(n, V), 0.0), 3.0);
  float dist = length(uCamPos - p);
  vec3 col = mix(uShallow, uDeep, clamp(dist / 700.0, 0.0, 1.0) * 0.75 + fres * 0.25);
  float band = smoothstep(0.86, 0.97, sin(p.x * 0.05 + p.z * 0.034 + uTime * 0.55 + w1 * 1.4));
  col += band * vec3(0.1, 0.14, 0.14);
  vec3 R = reflect(-V, n);
  col += uSunColor * pow(max(dot(R, uSunDir), 0.0), 140.0) * 1.6;
  col = mix(col, vec3(0.85, 0.93, 1.0), fres * 0.35);
  float f = 1.0 - exp(-pow(dist * uFogDensity, 1.55));
  float a = mix(0.62, 0.96, clamp(fres * 1.5 + dist / 260.0, 0.0, 1.0));
  o = vec4(mix(col, uFogColor, f), mix(a, 1.0, f));
}`;

const FX_VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec2 aUV; layout(location=2) in vec4 aColor; layout(location=3) in float aShape;
uniform mat4 uViewProj; out vec2 vUV; out vec4 vColor; out float vShape; out vec3 vWorld;
void main(){ vUV = aUV; vColor = aColor; vShape = aShape; vWorld = aPos; gl_Position = uViewProj * vec4(aPos, 1.0); }`;

const FX_FS = `#version 300 es
precision highp float;
in vec2 vUV; in vec4 vColor; in float vShape; in vec3 vWorld; uniform vec3 uCamPos; uniform vec3 uFogColor; uniform float uFogDensity; uniform float uTime;
out vec4 o;
void main(){
  vec2 q = vUV * 2.0 - 1.0; float r = length(q); float a = 1.0; vec3 c = vColor.rgb;
  int s = int(vShape + 0.5);
  if (s == 0) a = pow(max(0.0, 1.0 - r), 1.7);
  else if (s == 1) a = 1.0;
  else if (s == 2) { float ang = atan(q.y, q.x) + 1.5708; float k = 0.36 + 0.6 * pow(abs(cos(2.5 * ang)), 5.0); a = smoothstep(k + 0.05, k - 0.05, r); c = mix(c, vec3(1.0), smoothstep(0.32, 0.0, r) * 0.7); }
  else if (s == 3) { a = smoothstep(0.12, 0.0, abs(r - 0.84)) + 0.18 * smoothstep(0.85, 0.3, r); }
  else if (s == 4) { float band = smoothstep(0.17, 0.12, abs(r - 0.8)); float st = step(0.5, fract(atan(q.y, q.x) / 6.2831 * 18.0 + uTime * 0.6)); c = mix(c, vec3(0.08, 0.06, 0.06), st); a = band + 0.15 * smoothstep(0.8, 0.2, r); }
  else if (s == 5) a = smoothstep(1.0, 0.25, r);
  else if (s == 6) a = step(abs(q.x) + abs(q.y), 0.92) * (0.85 + 0.15 * step(abs(q.x) + abs(q.y), 0.6));
  else if (s == 7) { a = smoothstep(1.0, 0.7, abs(q.x)) * smoothstep(1.0, 0.0, abs(q.y)); }
  float d = length(vWorld - uCamPos);
  float f = 1.0 - exp(-pow(d * uFogDensity, 1.55));
  if (a * vColor.a < 0.004) discard;
  o = vec4(mix(c, uFogColor, f * 0.8), a * vColor.a * (1.0 - f * 0.6));
}`;

function compile(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    u[info.name] = gl.getUniformLocation(p, info.name);
  }
  return { p, u };
}

const IDENTITY = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

export class Renderer {
  constructor(canvas, { preserve = false } = {}) {
    const gl = canvas.getContext('webgl2', { antialias: true, preserveDrawingBuffer: preserve, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    this.gl = gl;
    this.canvas = canvas;
    this.lit = compile(gl, LIT_VS, LIT_FS);
    this.sky = compile(gl, SKY_VS, SKY_FS);
    this.water = compile(gl, WATER_VS, WATER_FS);
    this.fx = compile(gl, FX_VS, FX_FS);
    this.textures = new Map();
    this.white = null;
    // Sky: one big triangle.
    this.skyVao = gl.createVertexArray();
    gl.bindVertexArray(this.skyVao);
    const sb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, sb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    // Water: big quad.
    this.waterVao = gl.createVertexArray();
    gl.bindVertexArray(this.waterVao);
    const wb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, wb);
    const W = 5000;
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-W, 0, -W, W, 0, -W, W, 0, W, -W, 0, -W, W, 0, W, -W, 0, W]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    // FX dynamic buffer.
    this.fxVao = gl.createVertexArray();
    gl.bindVertexArray(this.fxVao);
    this.fxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.fxBuf);
    const stride = 10 * 4;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 20);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 36);
    gl.bindVertexArray(null);
    this.env = null;
  }

  resize(w, h) {
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.gl.viewport(0, 0, w, h);
  }

  texture(key, source, { repeat = true, mip = true } = {}) {
    if (this.textures.has(key)) return this.textures.get(key);
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (mip) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      const ext = gl.getExtension('EXT_texture_filter_anisotropic');
      if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    } else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    this.textures.set(key, t);
    return t;
  }

  mesh(builder) {
    const gl = this.gl;
    const { vertices, indices } = builder.build();
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    const stride = FLOATS_PER_VERTEX * 4;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 24);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 32);
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: indices.length, vb, ib };
  }

  freeMesh(m) {
    const gl = this.gl;
    gl.deleteBuffer(m.vb); gl.deleteBuffer(m.ib); gl.deleteVertexArray(m.vao);
  }

  /** Start a frame: camera {viewProj, invViewProj, pos}, env {sunDir, sunColor, skyTop, horizon, ...}. */
  begin(cam, env, time) {
    const gl = this.gl;
    this.cam = cam; this.env = env; this.time = time;
    gl.clearColor(env.horizon[0], env.horizon[1], env.horizon[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.CULL_FACE);
    // Sky.
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.useProgram(this.sky.p);
    const su = this.sky.u;
    gl.uniformMatrix4fv(su.uInvViewProj, false, cam.invViewProj);
    gl.uniform3fv(su.uCamPos, cam.pos);
    gl.uniform3fv(su.uTop, env.skyTop);
    gl.uniform3fv(su.uHorizon, env.horizon);
    gl.uniform3fv(su.uSunDir, env.sunDir);
    gl.uniform3fv(su.uSunColor, env.sunColor);
    gl.uniform1f(su.uTime, time);
    gl.bindVertexArray(this.skyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.depthFunc(gl.LEQUAL);
    // Lit program defaults.
    gl.useProgram(this.lit.p);
    const u = this.lit.u;
    gl.uniformMatrix4fv(u.uViewProj, false, cam.viewProj);
    gl.uniform3fv(u.uCamPos, cam.pos);
    gl.uniform3fv(u.uSunDir, env.sunDir);
    gl.uniform3fv(u.uSunColor, env.sunColor);
    gl.uniform3fv(u.uSkyAmb, env.skyAmb);
    gl.uniform3fv(u.uGroundAmb, env.groundAmb);
    gl.uniform3fv(u.uFogColor, env.horizon);
    gl.uniform1f(u.uFogDensity, env.fogDensity);
    gl.uniform1i(u.uTex, 0);
    gl.activeTexture(gl.TEXTURE0);
    this.blend(false);
  }

  blend(mode) {
    const gl = this.gl;
    if (!mode) { gl.disable(gl.BLEND); gl.depthMask(true); return; }
    gl.enable(gl.BLEND);
    gl.depthMask(mode === 'alpha-write');
    if (mode === 'add') gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    else gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  useLit() {
    this.gl.useProgram(this.lit.p);
  }

  /** Draw a mesh with the lit program. mat: {tex, tint, emissive, alpha, uv, spec, decal}. */
  draw(mesh, model, mat = {}) {
    const gl = this.gl;
    const u = this.lit.u;
    gl.uniformMatrix4fv(u.uModel, false, model ?? IDENTITY);
    gl.bindTexture(gl.TEXTURE_2D, mat.tex ?? this.white);
    gl.uniform4fv(u.uTint, mat.tint ?? [1, 1, 1, 1]);
    gl.uniform1f(u.uEmissive, mat.emissive ?? 0);
    gl.uniform1f(u.uAlpha, mat.alpha ?? 1);
    gl.uniform1f(u.uSpec, mat.spec ?? 0.12);
    gl.uniform2fv(u.uUVOffset, mat.uv ?? [0, 0]);
    if (mat.decal) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1.5, -3); }
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
    if (mat.decal) gl.disable(gl.POLYGON_OFFSET_FILL);
  }

  drawWater(colors) {
    const gl = this.gl;
    const { cam, env } = this;
    gl.useProgram(this.water.p);
    const u = this.water.u;
    gl.uniformMatrix4fv(u.uViewProj, false, cam.viewProj);
    gl.uniform3fv(u.uCamPos, cam.pos);
    gl.uniform3fv(u.uSunDir, env.sunDir);
    gl.uniform3fv(u.uSunColor, env.sunColor);
    gl.uniform3fv(u.uShallow, colors.shallow);
    gl.uniform3fv(u.uDeep, colors.deep);
    gl.uniform3fv(u.uFogColor, env.horizon);
    gl.uniform1f(u.uFogDensity, env.fogDensity);
    gl.uniform1f(u.uTime, this.time);
    this.blend('alpha-write');
    gl.bindVertexArray(this.waterVao);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    this.blend(false);
    gl.useProgram(this.lit.p);
  }

  /** Draw a batch of FX vertices (Float32Array of 10-float vertices, triangles). */
  drawFx(data, count, mode, offset = false) {
    if (!count) return;
    const gl = this.gl;
    const { cam, env } = this;
    gl.useProgram(this.fx.p);
    const u = this.fx.u;
    gl.uniformMatrix4fv(u.uViewProj, false, cam.viewProj);
    gl.uniform3fv(u.uCamPos, cam.pos);
    gl.uniform3fv(u.uFogColor, env.horizon);
    gl.uniform1f(u.uFogDensity, env.fogDensity);
    gl.uniform1f(u.uTime, this.time);
    gl.bindVertexArray(this.fxVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.fxBuf);
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * 10), gl.STREAM_DRAW);
    this.blend(mode);
    if (offset) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-2, -6); }
    gl.drawArrays(gl.TRIANGLES, 0, count);
    if (offset) gl.disable(gl.POLYGON_OFFSET_FILL);
    this.blend(false);
    gl.useProgram(this.lit.p);
  }
}

/** Growable FX vertex batch with helpers for billboards and ground quads. */
export class FxBatch {
  constructor(cap = 60000) {
    this.data = new Float32Array(cap * 10);
    this.count = 0;
    this.cap = cap;
  }
  reset() { this.count = 0; }
  v(x, y, z, u, w, c, shape) {
    if (this.count >= this.cap) return;
    const o = this.count * 10;
    const d = this.data;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = u; d[o + 4] = w;
    d[o + 5] = c[0]; d[o + 6] = c[1]; d[o + 7] = c[2]; d[o + 8] = c[3]; d[o + 9] = shape;
    this.count++;
  }
  quad(p0, p1, p2, p3, c, shape) {
    if (this.count + 6 > this.cap) return;
    this.v(...p0, 0, 0, c, shape); this.v(...p1, 1, 0, c, shape); this.v(...p2, 1, 1, c, shape);
    this.v(...p0, 0, 0, c, shape); this.v(...p2, 1, 1, c, shape); this.v(...p3, 0, 1, c, shape);
  }
  /** Camera-facing sprite; right/up are camera basis vectors; rot rotates in screen plane. */
  billboard(x, y, z, size, c, shape, right, up, rot = 0, stretch = 1) {
    const cr = Math.cos(rot), sr = Math.sin(rot);
    const rx = (right[0] * cr + up[0] * sr) * size, ry = (right[1] * cr + up[1] * sr) * size, rz = (right[2] * cr + up[2] * sr) * size;
    const ux = (up[0] * cr - right[0] * sr) * size * stretch, uy = (up[1] * cr - right[1] * sr) * size * stretch, uz = (up[2] * cr - right[2] * sr) * size * stretch;
    this.quad([x - rx - ux, y - ry - uy, z - rz - uz], [x + rx - ux, y + ry - uy, z + rz - uz], [x + rx + ux, y + ry + uy, z + rz + uz], [x - rx + ux, y - ry + uy, z - rz + uz], c, shape);
  }
  /** Flat square on the ground plane at height y. */
  ground(x, y, z, size, c, shape, yaw = 0, sizeZ = size) {
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    const ax = cs * size, az = sn * size, bx = -sn * sizeZ, bz = cs * sizeZ;
    this.quad([x - ax - bx, y, z - az - bz], [x + ax - bx, y, z + az - bz], [x + ax + bx, y, z + az + bz], [x - ax + bx, y, z - az + bz], c, shape);
  }
}
