import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export class Batcher {
  constructor() { this.buckets = new Map(); }
  add(geo, mat, matrix) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal' && k !== 'uv' && k !== 'color') g.deleteAttribute(k);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (mat.vertexColors && !g.attributes.color) {
      const n = g.attributes.position.count;
      const arr = new Float32Array(n * 3).fill(1);
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    }
    if (!mat.vertexColors && g.attributes.color) g.deleteAttribute('color');
    if (matrix) g.applyMatrix4(matrix);
    let arr = this.buckets.get(mat);
    if (!arr) { arr = []; this.buckets.set(mat, arr); }
    arr.push(g);
  }
  bakeGroup(obj) {
    obj.updateMatrixWorld(true);
    obj.traverse(o => {
      if (o.isMesh && o.geometry) this.add(o.geometry, o.material, o.matrixWorld);
    });
  }
  flush(parent) {
    for (const [mat, arr] of this.buckets) {
      if (!arr.length) continue;
      const g = mergeGeometries(arr, false);
      if (g) parent.add(new THREE.Mesh(g, mat));
      for (const a of arr) a.dispose();
    }
    this.buckets.clear();
  }
}
