// Minimal WebGL renderer: shader program, mesh buffers, matrix math.
'use strict';
const R = {};

R.mat4 = {
  create() { return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]); },
  mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      o[c*4+r] = a[r]*b[c*4] + a[4+r]*b[c*4+1] + a[8+r]*b[c*4+2] + a[12+r]*b[c*4+3];
    }
    return o;
  },
  perspective(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    return new Float32Array([f/aspect,0,0,0, 0,f,0,0, 0,0,(far+near)*nf,-1, 0,0,2*far*near*nf,0]);
  },
  // lookAt: eye, target, up (arrays)
  lookAt(e, t, u) {
    let zx = e[0]-t[0], zy = e[1]-t[1], zz = e[2]-t[2];
    let l = Math.hypot(zx, zy, zz) || 1; zx/=l; zy/=l; zz/=l;
    let xx = u[1]*zz - u[2]*zy, xy = u[2]*zx - u[0]*zz, xz = u[0]*zy - u[1]*zx;
    l = Math.hypot(xx, xy, xz) || 1; xx/=l; xy/=l; xz/=l;
    const yx = zy*xz - zz*xy, yy = zz*xx - zx*xz, yz = zx*xy - zy*xx;
    return new Float32Array([
      xx, yx, zx, 0,
      xy, yy, zy, 0,
      xz, yz, zz, 0,
      -(xx*e[0]+xy*e[1]+xz*e[2]), -(yx*e[0]+yy*e[1]+yz*e[2]), -(zx*e[0]+zy*e[1]+zz*e[2]), 1
    ]);
  },
  // Model matrix from position, yaw (Y axis), pitch (X), roll (Z), scale
  trs(p, yaw, pitch, roll, s) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cx = Math.cos(pitch), sx = Math.sin(pitch), cz = Math.cos(roll), sz = Math.sin(roll);
    // R = Ry * Rx * Rz
    const r00 = cy*cz + sy*sx*sz, r01 = -cy*sz + sy*sx*cz, r02 = sy*cx;
    const r10 = cx*sz, r11 = cx*cz, r12 = -sx;
    const r20 = -sy*cz + cy*sx*sz, r21 = sy*sz + cy*sx*cz, r22 = cy*cx;
    return new Float32Array([
      r00*s, r10*s, r20*s, 0,
      r01*s, r11*s, r21*s, 0,
      r02*s, r12*s, r22*s, 0,
      p[0], p[1], p[2], 1
    ]);
  },
  invert(m) {
    const o = new Float32Array(16);
    const a00=m[0],a01=m[1],a02=m[2],a03=m[3],a10=m[4],a11=m[5],a12=m[6],a13=m[7],
      a20=m[8],a21=m[9],a22=m[10],a23=m[11],a30=m[12],a31=m[13],a32=m[14],a33=m[15];
    const b00=a00*a11-a01*a10,b01=a00*a12-a02*a10,b02=a00*a13-a03*a10,b03=a01*a12-a02*a11,
      b04=a01*a13-a03*a11,b05=a02*a13-a03*a12,b06=a20*a31-a21*a30,b07=a20*a32-a22*a30,
      b08=a20*a33-a23*a30,b09=a21*a32-a22*a31,b10=a21*a33-a23*a31,b11=a22*a33-a23*a32;
    let det = b00*b11-b01*b10+b02*b09+b03*b08-b04*b07+b05*b06;
    if (!det) return R.mat4.create();
    det = 1/det;
    o[0]=(a11*b11-a12*b10+a13*b09)*det; o[1]=(a02*b10-a01*b11-a03*b09)*det;
    o[2]=(a31*b05-a32*b04+a33*b03)*det; o[3]=(a22*b04-a21*b05-a23*b03)*det;
    o[4]=(a12*b08-a10*b11-a13*b07)*det; o[5]=(a00*b11-a02*b08+a03*b07)*det;
    o[6]=(a32*b02-a30*b05-a33*b01)*det; o[7]=(a20*b05-a22*b02+a23*b01)*det;
    o[8]=(a10*b10-a11*b08+a13*b06)*det; o[9]=(a01*b08-a00*b10-a03*b06)*det;
    o[10]=(a30*b04-a31*b02+a33*b00)*det; o[11]=(a21*b02-a20*b04-a23*b00)*det;
    o[12]=(a11*b07-a10*b09-a12*b06)*det; o[13]=(a00*b09-a01*b07+a02*b06)*det;
    o[14]=(a31*b01-a30*b03-a32*b00)*det; o[15]=(a20*b03-a21*b01+a22*b00)*det;
    return o;
  }
};

// Shader: per-vertex color + simple directional lighting + fog + optional wind sway.
R.VS = `
attribute vec3 aPos;
attribute vec3 aNor;
attribute vec3 aCol;
attribute float aSway;
uniform mat4 uVP;
uniform mat4 uM;
uniform float uTime;
uniform float uWind;
uniform vec3 uCamPos;
varying vec3 vCol;
varying vec3 vNor;
varying float vFog;
varying float vSpec;
void main(){
  vec3 p = aPos;
  if (aSway > 0.0) {
    float ph = dot(p.xz, vec2(0.37, 0.53));
    p.x += sin(uTime*1.7 + ph) * aSway * uWind;
    p.z += cos(uTime*1.3 + ph*0.7) * aSway * uWind * 0.6;
  }
  vec4 wp = uM * vec4(p,1.0);
  gl_Position = uVP * wp;
  vNor = mat3(uM) * aNor;
  vCol = aCol;
  float d = distance(wp.xyz, uCamPos);
  vFog = clamp((d - 260.0) / 1100.0, 0.0, 1.0);
  vec3 vdir = normalize(wp.xyz - uCamPos);
  vSpec = 0.0;
}
`;
R.FS = `
precision mediump float;
varying vec3 vCol;
varying vec3 vNor;
varying float vFog;
varying float vSpec;
uniform vec3 uSunDir;
uniform vec3 uFogCol;
uniform float uAmbient;
uniform float uBright;
void main(){
  vec3 n = normalize(vNor);
  float diff = max(dot(n, uSunDir), 0.0);
  float hemi = 0.5 + 0.5 * n.y;
  vec3 lit = vCol * (uAmbient * (0.55 + 0.45*hemi) + diff * 0.75) * uBright;
  lit = mix(lit, uFogCol, vFog);
  gl_FragColor = vec4(lit, 1.0);
}
`;

R.compile = function (gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
};
R.createProgram = function (gl) {
  const p = gl.createProgram();
  gl.attachShader(p, R.compile(gl, gl.VERTEX_SHADER, R.VS));
  gl.attachShader(p, R.compile(gl, gl.FRAGMENT_SHADER, R.FS));
  gl.bindAttribLocation(p, 0, 'aPos');
  gl.bindAttribLocation(p, 1, 'aNor');
  gl.bindAttribLocation(p, 2, 'aCol');
  gl.bindAttribLocation(p, 3, 'aSway');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
};

// Mesh builder: accumulates triangles with per-vertex color, normals, sway.
// Each vertex: pos(3) nor(3) col(3) sway(1) = 10 floats.
R.Mesh = class {
  constructor() { this.v = []; }
  // push triangle with uniform normal computed from points (flat) or given
  tri(a, b, c, col, sway = 0) {
    const ux = b[0]-a[0], uy = b[1]-a[1], uz = b[2]-a[2];
    const vx = c[0]-a[0], vy = c[1]-a[1], vz = c[2]-a[2];
    let nx = uy*vz - uz*vy, ny = uz*vx - ux*vz, nz = ux*vy - uy*vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx/=l; ny/=l; nz/=l;
    for (const p of [a, b, c]) this.v.push(p[0],p[1],p[2], nx,ny,nz, col[0],col[1],col[2], sway);
  }
  quad(a, b, c, d, col, sway = 0) { this.tri(a, b, c, col, sway); this.tri(a, c, d, col, sway); }
  // smooth-shaded triangle with explicit normals per vertex
  triN(a, na, b, nb, c, nc, col, sway = 0) {
    for (const [p, n] of [[a, na], [b, nb], [c, nc]])
      this.v.push(p[0],p[1],p[2], n[0],n[1],n[2], col[0],col[1],col[2], sway);
  }
  // Axis-aligned box centred at c with half-size h; col can be array of 6 or single
  box(c, h, col, sway = 0) {
    const [x,y,z] = c, [hx,hy,hz] = h;
    const P = (sx,sy,sz) => [x+sx*hx, y+sy*hy, z+sz*hz];
    const cc = (i) => Array.isArray(col[0]) ? col[i] : col;
    this.quad(P(1,-1,-1),P(1,1,-1),P(1,1,1),P(1,-1,1), cc(0), sway);   // +x
    this.quad(P(-1,-1,1),P(-1,1,1),P(-1,1,-1),P(-1,-1,-1), cc(1), sway); // -x
    this.quad(P(-1,1,-1),P(-1,1,1),P(1,1,1),P(1,1,-1), cc(2), sway);   // +y
    this.quad(P(-1,-1,1),P(-1,-1,-1),P(1,-1,-1),P(1,-1,1), cc(3), sway); // -y
    this.quad(P(-1,-1,1),P(1,-1,1),P(1,1,1),P(-1,1,1), cc(4), sway);   // +z
    this.quad(P(1,-1,-1),P(-1,-1,-1),P(-1,1,-1),P(1,1,-1), cc(5), sway); // -z
  }
  // Ellipsoid-ish UV sphere, scaled by r (array), centred c
  ellipsoid(c, r, col, seg = 8, rings = 6, sway = 0) {
    const pt = (i, j) => {
      const th = Math.PI * i / rings, ph = 2 * Math.PI * j / seg;
      const nx = Math.sin(th)*Math.cos(ph), ny = Math.cos(th), nz = Math.sin(th)*Math.sin(ph);
      return { p: [c[0]+nx*r[0], c[1]+ny*r[1], c[2]+nz*r[2]], n: [nx/r[0], ny/r[1], nz/r[2]] };
    };
    const cc = col;
    for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) {
      const a = pt(i,j), b = pt(i+1,j), cq = pt(i+1,j+1), d = pt(i,j+1);
      const nrm = (q) => { const l = Math.hypot(...q.n) || 1; return [q.n[0]/l,q.n[1]/l,q.n[2]/l]; };
      this.triN(a.p, nrm(a), b.p, nrm(b), cq.p, nrm(cq), cc, sway);
      this.triN(a.p, nrm(a), cq.p, nrm(cq), d.p, nrm(d), cc, sway);
    }
  }
  // Cylinder along Y, centre c, radius r, half-height h
  cylinder(c, r, h, col, seg = 8, sway = 0, capCol = null) {
    const [x,y,z] = c;
    const cap = capCol || col;
    for (let j = 0; j < seg; j++) {
      const a0 = 2*Math.PI*j/seg, a1 = 2*Math.PI*(j+1)/seg;
      const n0 = [Math.cos(a0),0,Math.sin(a0)], n1 = [Math.cos(a1),0,Math.sin(a1)];
      const p = (a, yy) => [x+Math.cos(a)*r, y+yy, z+Math.sin(a)*r];
      this.triN(p(a0,-h), n0, p(a1,-h), n1, p(a1,h), n1, col, sway);
      this.triN(p(a0,-h), n0, p(a1,h), n1, p(a0,h), n0, col, sway);
      this.tri([x,y+h,z], [p(a0,h)[0],y+h,p(a0,h)[2]], [p(a1,h)[0],y+h,p(a1,h)[2]], cap, sway);
      this.tri([x,y-h,z], [p(a1,-h)[0],y-h,p(a1,-h)[2]], [p(a0,-h)[0],y-h,p(a0,-h)[2]], cap, sway);
    }
  }
  // Cone along Y
  cone(c, r, h, col, seg = 8, sway = 0) {
    const [x,y,z] = c;
    for (let j = 0; j < seg; j++) {
      const a0 = 2*Math.PI*j/seg, a1 = 2*Math.PI*(j+1)/seg;
      const p0 = [x+Math.cos(a0)*r, y-h, z+Math.sin(a0)*r], p1 = [x+Math.cos(a1)*r, y-h, z+Math.sin(a1)*r];
      const apex = [x, y+h, z];
      this.tri(p0, p1, apex, col, sway);
      this.tri([x,y-h,z], p1, p0, col, sway);
    }
  }
  // Wheel: disc (tyre torus approximated by ring of boxes) - we use a cylinder tyre + rim cylinder
  build(gl) {
    const data = new Float32Array(this.v);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return { buf, count: data.length / 10 };
  }
};

R.Renderer = class {
  constructor(canvas, opts = {}) {
    const gl = canvas.getContext('webgl', { antialias: !opts.lowfx, alpha: false, powerPreference: 'high-performance' })
      || canvas.getContext('experimental-webgl');
    if (!gl) throw new Error('WebGL unavailable');
    this.gl = gl;
    this.canvas = canvas;
    this.prog = R.createProgram(gl);
    gl.useProgram(this.prog);
    this.u = {};
    for (const n of ['uVP','uM','uTime','uWind','uCamPos','uSunDir','uFogCol','uAmbient','uBright'])
      this.u[n] = gl.getUniformLocation(this.prog, n);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    this.identity = R.mat4.create();
  }
  // mesh: {buf, count}; m: model matrix Float32Array
  draw(mesh, m, opts) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buf);
    const stride = 40;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 24);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 36);
    gl.uniformMatrix4fv(this.u.uM, false, m || this.identity);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  }
};

// Track simple resources: meshes created for cleanup not needed in this game.
// Exposed as global.
window.R = R;
