// ---- Minimal math + mesh utilities -------------------------------------
const M = {
  identity() { return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]); },
  mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      o[c*4+r] = a[r]*b[c*4] + a[4+r]*b[c*4+1] + a[8+r]*b[c*4+2] + a[12+r]*b[c*4+3];
    }
    return o;
  },
  persp(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    return new Float32Array([f/aspect,0,0,0, 0,f,0,0, 0,0,(far+near)*nf,-1, 0,0,2*far*near*nf,0]);
  },
  lookAt(eye, target, up) {
    let zx = eye[0]-target[0], zy = eye[1]-target[1], zz = eye[2]-target[2];
    let l = Math.hypot(zx, zy, zz); zx/=l; zy/=l; zz/=l;
    let xx = up[1]*zz - up[2]*zy, xy = up[2]*zx - up[0]*zz, xz = up[0]*zy - up[1]*zx;
    l = Math.hypot(xx, xy, xz) || 1; xx/=l; xy/=l; xz/=l;
    const yx = zy*xz - zz*xy, yy = zz*xx - zx*xz, yz = zx*xy - zy*xx;
    return new Float32Array([
      xx, yx, zx, 0,  xy, yy, zy, 0,  xz, yz, zz, 0,
      -(xx*eye[0]+xy*eye[1]+xz*eye[2]),
      -(yx*eye[0]+yy*eye[1]+yz*eye[2]),
      -(zx*eye[0]+zy*eye[1]+zz*eye[2]), 1]);
  },
  // Transform: translate(p) * rotY(yaw) * rotX(pitch) * rotZ(roll) * scale(s)
  trs(px, py, pz, yaw, pitch = 0, roll = 0, sx = 1, sy = 1, sz = 1) {
    const cy = Math.cos(yaw), sy_ = Math.sin(yaw);
    const cx = Math.cos(pitch), sx_ = Math.sin(pitch);
    const cz = Math.cos(roll), sz_ = Math.sin(roll);
    // R = Ry * Rx * Rz
    const r00 = cy*cz + sy_*sx_*sz_, r01 = -cy*sz_ + sy_*sx_*cz, r02 = sy_*cx;
    const r10 = cx*sz_, r11 = cx*cz, r12 = -sx_;
    const r20 = -sy_*cz + cy*sx_*sz_, r21 = sy_*sz_ + cy*sx_*cz, r22 = cy*cx;
    return new Float32Array([
      r00*sx, r10*sx, r20*sx, 0,
      r01*sy, r11*sy, r21*sy, 0,
      r02*sz, r12*sz, r22*sz, 0,
      px, py, pz, 1]);
  },
  // Mesh builder: collects vertices (pos, normal, color) + indices
  MB() {
    return {
      p: [], n: [], c: [], i: [],
      v(x, y, z, nx, ny, nz, r, g, b) {
        this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(r, g, b);
        return this.p.length / 3 - 1;
      },
      tri(a, b, c) { this.i.push(a, b, c); },
      quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); },
      // Box centred at (cx,cy,cz) with half sizes, colour
      box(cx, cy, cz, hx, hy, hz, r, g, b) {
        const F = [
          [[0,0,1],[[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]]],
          [[0,0,-1],[[1,-1,-1],[-1,-1,-1],[-1,1,-1],[1,1,-1]]],
          [[1,0,0],[[1,-1,1],[1,-1,-1],[1,1,-1],[1,1,1]]],
          [[-1,0,0],[[-1,-1,-1],[-1,-1,1],[-1,1,1],[-1,1,-1]]],
          [[0,1,0],[[-1,1,1],[1,1,1],[1,1,-1],[-1,1,-1]]],
          [[0,-1,0],[[-1,-1,-1],[1,-1,-1],[1,-1,1],[-1,-1,1]]],
        ];
        for (const [n, vs] of F) {
          const base = this.p.length / 3;
          for (const q of vs) this.v(cx+q[0]*hx, cy+q[1]*hy, cz+q[2]*hz, n[0], n[1], n[2], r, g, b);
          this.quad(base, base+1, base+2, base+3);
        }
      },
      // Generic: ring-based solid of revolution / lofted surface from grid rows
      // rows: array of arrays of [x,y,z]; builds smooth-shaded strip between rows
      loft(rows, r, g, b, closed = false) {
        const R = rows.length, C = rows[0].length;
        const base = this.p.length / 3;
        // compute normals by finite differences
        const at = (i, j) => rows[Math.min(R-1, Math.max(0, i))][(j + C) % C];
        for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) {
          const p = rows[i][j];
          const du = [0,0,0], dv = [0,0,0];
          const a = i > 0 ? rows[i-1][j] : p, bq = i < R-1 ? rows[i+1][j] : p;
          const cc = rows[i][(j+C-1)%C], d = rows[i][(j+1)%C];
          for (let k = 0; k < 3; k++) { du[k] = bq[k]-a[k]; dv[k] = d[k]-cc[k]; }
          let nx = dv[1]*du[2]-dv[2]*du[1], ny = dv[2]*du[0]-dv[0]*du[2], nz = dv[0]*du[1]-dv[1]*du[0];
          const l = Math.hypot(nx,ny,nz) || 1; nx/=l; ny/=l; nz/=l;
          this.v(p[0], p[1], p[2], nx, ny, nz, r, g, b);
        }
        const jmax = closed ? C : C-1;
        for (let i = 0; i < R-1; i++) for (let j = 0; j < jmax; j++) {
          const j2 = (j+1) % C;
          const a = base + i*C + j, bb = base + i*C + j2, c = base + (i+1)*C + j2, d = base + (i+1)*C + j;
          this.quad(a, d, c, bb);
        }
        return base;
      },
      // Flat-ish ground grid with normals from heights function
      done() {
        return {
          p: new Float32Array(this.p), n: new Float32Array(this.n),
          c: new Float32Array(this.c), i: new Uint32Array(this.i)
        };
      }
    };
  }
};

// Tiny deterministic PRNG so the world is identical every load
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
