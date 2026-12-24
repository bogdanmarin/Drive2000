// ---- WebGL renderer: one lit, fogged vertex-colour shader ---------------
const VS = `
attribute vec3 aP; attribute vec3 aN; attribute vec3 aC;
uniform mat4 uVP; uniform mat4 uM; uniform float uWind; uniform float uTime; uniform float uSway;
varying vec3 vN; varying vec3 vC; varying vec3 vW; varying float vD;
void main(){
  vec3 p = aP;
  // wind sway: top of plants (sway bit encoded in colour alpha is not available; use height)
  if (uSway > 0.0) {
    float h = max(p.y, 0.0);
    float w = sin(uTime*1.7 + p.x*0.37 + p.z*0.29) * 0.5 + sin(uTime*3.1 + p.x*0.9) * 0.25;
    p.x += w * uSway * h * uWind;
    p.z += w * 0.6 * uSway * h * uWind;
  }
  vec4 wp = uM * vec4(p,1.0);
  vW = wp.xyz;
  vN = mat3(uM) * aN;
  vC = aC;
  vec4 cp = uVP * wp;
  vD = cp.w;
  gl_Position = cp;
}`;
const FS = `
precision mediump float;
uniform vec3 uSun; uniform vec3 uFogCol; uniform float uFogDen; uniform float uAlpha; uniform float uSpec;
uniform vec3 uCamPos; uniform float uLow;
varying vec3 vN; varying vec3 vC; varying vec3 vW; varying float vD;
void main(){
  vec3 n = normalize(vN);
  float dif = max(dot(n, uSun), 0.0);
  float amb = 0.42 + 0.22 * max(n.y, 0.0) + 0.1*(1.0-n.y);
  vec3 col = vC * (amb + 0.85 * dif);
  // subtle sheen for glossy parts (uSpec)
  if (uSpec > 0.0) {
    vec3 v = normalize(uCamPos - vW);
    vec3 h = normalize(uSun + v);
    col += uSpec * pow(max(dot(n,h),0.0), 40.0);
  }
  float f = 1.0 - exp(-uFogDen * vD * vD);
  col = mix(col, uFogCol, clamp(f, 0.0, 1.0));
  gl_FragColor = vec4(col, uAlpha);
}`;

class Renderer {
  constructor(canvas, opts = {}) {
    const gl = canvas.getContext('webgl', { antialias: !opts.low, alpha: false, depth: true, powerPreference: 'high-performance' })
      || canvas.getContext('experimental-webgl');
    if (!gl) throw new Error('WebGL unavailable');
    this.gl = gl; this.canvas = canvas;
    this.prog = this.compile(VS, FS);
    this.loc = {};
    for (const a of ['aP','aN','aC']) this.loc[a] = gl.getAttribLocation(this.prog, a);
    for (const u of ['uVP','uM','uWind','uTime','uSway','uSun','uFogCol','uFogDen','uAlpha','uSpec','uCamPos','uLow'])
      this.loc[u] = gl.getUniformLocation(this.prog, u);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    this.meshes = [];
  }
  compile(vs, fs) {
    const gl = this.gl;
    const mk = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }
  // Upload geometry -> GPU handle
  upload(g) {
    const gl = this.gl;
    const buf = (data) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; };
    const h = { p: buf(g.p), n: buf(g.n), c: buf(g.c), count: g.i.length };
    h.idx = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, h.idx);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, g.i, gl.STATIC_DRAW);
    this.meshes.push(h);
    return h;
  }
  resize(w, h, pr) {
    this.canvas.width = Math.floor(w * pr); this.canvas.height = Math.floor(h * pr);
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }
  begin(vp, env) {
    const gl = this.gl;
    gl.clearColor(env.fog[0], env.fog[1], env.fog[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.prog);
    gl.uniformMatrix4fv(this.loc.uVP, false, vp);
    gl.uniform3fv(this.loc.uSun, env.sun);
    gl.uniform3fv(this.loc.uFogCol, env.fog);
    gl.uniform1f(this.loc.uFogDen, env.fogDen);
    gl.uniform3fv(this.loc.uCamPos, env.camPos);
    gl.uniform1f(this.loc.uTime, env.time);
    gl.uniform1f(this.loc.uWind, env.wind);
    gl.uniform1f(this.loc.uLow, env.low ? 1 : 0);
    this.env = env;
  }
  // Draw a mesh handle with model matrix and options
  draw(h, model, o = {}) {
    const gl = this.gl, L = this.loc;
    gl.bindBuffer(gl.ARRAY_BUFFER, h.p); gl.enableVertexAttribArray(L.aP); gl.vertexAttribPointer(L.aP, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, h.n); gl.enableVertexAttribArray(L.aN); gl.vertexAttribPointer(L.aN, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, h.c); gl.enableVertexAttribArray(L.aC); gl.vertexAttribPointer(L.aC, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, h.idx);
    gl.uniformMatrix4fv(L.uM, false, model);
    gl.uniform1f(L.uSway, o.sway || 0);
    gl.uniform1f(L.uAlpha, o.alpha === undefined ? 1 : o.alpha);
    gl.uniform1f(L.uSpec, o.spec || 0);
    gl.drawElements(gl.TRIANGLES, h.count, gl.UNSIGNED_INT, 0);
  }
}
