import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { groups, stationInfo } from '../src/catalog.js';
import { transform, pose } from '../src/motion.js';

const file = path => readFileSync(new URL('../' + path, import.meta.url));
const raw = file('assets/wheel6.glb');
const end = 20 + raw.readUInt32LE(12);
const doc = JSON.parse(raw.subarray(20, end));
const byRole = role => doc.nodes.filter(n => n.extras.role === role);
const one = role => byRole(role)[0];
const radians = d => d * Math.PI / 180;
const near = (x, y, tol = 1e-6) => assert.ok(Math.abs(x-y) <= tol, x + ' vs ' + y);
const avg = a => a.reduce((s, n) => s+n, 0)/a.length;
const cache = new Map();
function vertices(n) {
  if (cache.has(n)) return cache.get(n);
  const p = doc.meshes[n.mesh].primitives[0];
  const a = doc.accessors[p.attributes.POSITION];
  const v = doc.bufferViews[a.bufferView];
  assert.equal(a.type, 'VEC3');
  assert.equal(a.componentType, 5126);
  assert.equal(p.indices, undefined);
  assert(!n.matrix && !n.translation && !n.rotation && !n.scale && !v.byteStride);
  const start = end + 8 + v.byteOffset + (a.byteOffset || 0);
  const points = Array.from({length:a.count}, (_,i) =>
    [0,1,2].map(j => raw.readFloatLE(start + 12*i + 4*j)));
  cache.set(n, points);
  return points;
}
const wrap = d => (d % 360 + 360) % 360;
const axis = pts => wrap(Math.atan2(avg(pts.map(p=>p[1])),avg(pts.map(p=>p[0]))) * 180 / Math.PI);
const diff = (a,b) => Math.abs(wrap(a - b + 180) - 180);
const limits = (pts,k) => [Math.min(...pts.map(p=>p[k])),Math.max(...pts.map(p=>p[k]))];
const radius = p => Math.hypot(p[0],p[1]);

test('MIT accompanies the generator, standalone HTML and embedded GLB', () => {
  const license = file('LICENSE').toString().replaceAll('\r\n','\n');
  assert.equal(JSON.parse(file('package.json')).license, 'MIT');
  assert.equal(doc.asset.extras.license, 'MIT');
  assert.equal(doc.asset.extras.licenseText,license);
  assert.ok(license.includes(doc.asset.copyright));
  const page = file('index.html').toString().replaceAll('\r\n','\n');
  assert.ok(page.includes(license));
  assert.ok(page.includes(file('THIRD_PARTY_LICENSES.txt').toString().replaceAll('\r\n','\n')));
});

const start = 225, datum = 0.22, rim = 0.3;
const stations = [1];
const expected = i => wrap(start - (i-1)*45);

test('each GLB node belongs to one catalogue entry and the scene is self-contained', () => {
  assert.equal(doc.nodes.length, 40);
  assert.equal(new Set(doc.nodes.map(n=>n.name)).size,doc.nodes.length);
  assert.equal(doc.scenes.length,1);
  assert.deepEqual(doc.scenes[0].nodes, doc.nodes.map((_,i)=>i));
  assert.equal(doc.images,undefined);
  assert.equal(doc.buffers.length,1);
  assert.equal(doc.buffers[0].uri,undefined);
  for (const {extras:m} of doc.nodes) {
    const matched = groups.filter(g=>g.roles.includes(m.role));
    assert.equal(matched.length,1);
    const [entry] = matched;
    assert.ok([entry.id,...(entry.related ?? [])].includes(m.partId));
    assert.ok(Object.keys(m).every(k=>['partId','role','station','side','index','angle'].includes(k)));
  }
  for (const n of doc.nodes) assert.ok(vertices(n).every(p=>p.every(Number.isFinite)));
  assert.deepEqual(groups.map(g=>doc.nodes.filter(n=>g.roles.includes(n.extras.role)).length),[3, 3, 6, 8, 16, 2, 1, 1]);
  assert.deepEqual(byRole('sample').map(n=>n.extras.station),stations);
});

function local(n, angle=n.extras.angle) {
  const a = radians(angle);
  return vertices(n).map(([x,y,z])=>[
    x*Math.cos(a)+y*Math.sin(a), y*Math.cos(a)-x*Math.sin(a), z
  ]);
}

test('measure each pocket, its seat, both feet and all eight dividers from vertices', () => {
  const pockets = byRole('pocket');
  assert.equal(pockets.length,8);
  for (const [i,n] of pockets.entries()) {
    const a = expected(i+1);
    assert.equal(n.extras.station,i+1);
    assert.equal(stationInfo(i+1).angle,a);
    assert.equal(n.extras.angle,a);
    const middle = axis(vertices(n).slice(0,72));
    near(diff(middle,a),0,1e-5);
    near(diff(axis(vertices(byRole('divider')[i])),a-22.5),0,1e-5);
    const wall = local(n);
    const box = j=>wall.slice(j*36,(j+1)*36);
    const seat = limits(box(2),0);
    near(seat[1],datum-.022);
    for (let j=0;j<2;j++) {
      near(limits(box(j),0)[0],seat[1]);
      near(Math.min(...box(j).map(p=>Math.abs(p[1]))),.022);
      near(limits(box(j+3),0)[0],seat[0]);
      near(limits(box(j+3),0)[1],seat[1]);
      const feet = box(3+j).map(p=>Math.abs(p[2]));
      near(Math.min(...feet),.040);
      near(Math.max(...feet),.048);
    }
    for (let beat=0; beat<8; beat++) {
      const t = transform(n.extras,0,{...pose(0),turn:-45*beat});
      near(diff(middle+t.spin*180/Math.PI,expected(i+1+beat)),0,1e-5);
    }
  }
  for (const n of byRole('sample')) {
    const pts = local(n);
    near(limits(pts,0)[0],datum-.022);
    near(limits(pts,0)[1],datum+.066);
    assert.ok(pts.every(p=>Math.abs(p[1])<.022 && Math.abs(p[2])<.04));
    near((limits(pts,1)[0]+limits(pts,1)[1])/2,0);
  }
});

test('window centres coincide with the pockets and the cheeks meet the supports', () => {
  assert.deepEqual(byRole('plate').map(n=>n.extras.side),[-1,1]);
  for (const n of byRole('plate')) {
    const pts = vertices(n);
    const axial = pts.map(p=>p[2]*n.extras.side);
    near(Math.min(...axial),.048);
    near(Math.max(...axial),.062);
    near(Math.min(...pts.map(radius)),rim*.28);
    near(Math.max(...pts.map(radius)),rim);
    const spokes=pts.slice(2*128*24);
    assert.equal(spokes.length,8*108);
    for (let i=0;i<8;i++) near(diff(axis(spokes.slice(108*i,108*i+108)),22.5+45*i),0,1e-5);
  }
  for (const n of byRole('divider')) near(Math.max(...vertices(n).map(p=>Math.abs(p[2]))),.048);
  near(Math.max(...vertices(one('shaft')).map(radius)),.045);
  near(Math.min(...vertices(one('hub')).map(radius)),.045);
  near(Math.max(...vertices(one('hub')).map(radius)),rim*.28);
});

const primitiveCache = new Map();
function boxes(n,k,state) {
  const m = transform(n.extras,k,state);
  const a = radians(n.extras.angle ?? (n.extras.role==='divider' ? expected(n.extras.index)-22.5 : 0));
  if (!primitiveCache.has(n)) {
    const src = vertices(n);
    const count = 36;
    assert.equal(src.length%count,0);
    const pieces = [];
    for(let i=0;i<src.length;i+=count){
      const local = src.slice(i,i+count).map(([x,y,z])=>
        [x*Math.cos(a)+y*Math.sin(a),y*Math.cos(a)-x*Math.sin(a),z]);
      const intervals=[0,1,2].map(j=>limits(local,j));
      pieces.push({c:intervals.map(([v,w])=>(v+w)/2),h:intervals.map(([v,w])=>(w-v)/2)});
    }
    primitiveCache.set(n,pieces);
  }
  const cs = Math.cos(m.spin+a), sn = Math.sin(m.spin+a);
  return primitiveCache.get(n).map(({c:[u,v,z],h:[hx,hy,hz]})=>({
    x:m.xyz[0]+u*m.stretch*cs-v*sn, y:m.xyz[1]+u*m.stretch*sn+v*cs, z:z+m.xyz[2],
    hx:hx*m.stretch, hy, hz, cs, sn, name:n.name,
  }));
}
function clash(a,b) {
  const eps = 2e-7;
  if (Math.abs(a.z-b.z) >= a.hz+b.hz-eps) return false;
  const dx=b.x-a.x, dy=b.y-a.y;
  const c=Math.abs(a.cs*b.cs+a.sn*b.sn),s=Math.abs(a.sn*b.cs-a.cs*b.sn);
  return Math.abs(dx*a.cs+dy*a.sn)<a.hx+c*b.hx+s*b.hy-eps &&
    Math.abs(dy*a.cs-dx*a.sn)<a.hy+s*b.hx+c*b.hy-eps &&
    Math.abs(dx*b.cs+dy*b.sn)<b.hx+c*a.hx+s*a.hy-eps &&
    Math.abs(dy*b.cs-dx*b.sn)<b.hy+s*a.hx+c*a.hy-eps;
}

// The test uses the moving parts' oriented boxes, with touching faces allowed.
const inspected = ["pocket", "divider", "sample", "fork", "heel"];
function checkGeometry(k,state) {
  const pieces = inspected.flatMap(role=>byRole(role).flatMap(n=>boxes(n,k,state)));
  for (let i=0;i<pieces.length;i++) {
    for (let j=0;j<i;j++) {
      const a = pieces[i], b = pieces[j];
      if (clash(a,b)) assert.fail(a.name+' intersects '+b.name+' at '+JSON.stringify({k,state}));
    }
  }
}

test('101 disassembly positions, matched fasteners and separated rotor parts', () => {
  assert.throws(()=>transform(one('hub').extras,.5,pose(0)),RangeError);
  for (let j=0;j<=100;j++) {
    const k=j/100;
    checkGeometry(k,null);
    const get=role=>transform(one(role).extras,k).xyz;
    const plateZ = byRole('plate').map(n=>transform(n.extras,k).xyz[2]);
    near(plateZ[0],-plateZ[1]);
    if (k) assert.ok(get('shaft')[2]>get('hub')[2] && plateZ[1]>get('shaft')[2]);
    for(const n of byRole('pocket')) {
      const cap=byRole('caps').find(m=>m.extras.station===n.extras.station);
      assert.deepEqual(transform(n.extras,k),transform(cap.extras,k));
    }
    for(const n of doc.nodes) {
      const m=transform(n.extras,k);
      assert.ok([...m.xyz,m.spin,m.stretch].every(Number.isFinite));
    }

  }
});

test('naming a destination does not light its port during a turn', () => {
  const state = pose(.253);
  assert.equal(state.label, '转至 04');
  assert.equal(state.station, null);
});

test('the active station matches the tracked pocket in full and detail playback', () => {
  const pocket = byRole('pocket').find(n => n.extras.station === stations[0]);
  const angle = axis(vertices(pocket).slice(0, 72));
  for (const slow of [false, true]) {
    for (let j = 0; j <= 1000; j++) {
      const state = pose(j / 1000, slow);
      if (!Number.isInteger(state.turn / 45)) {
        assert.equal(state.station, null);
        continue;
      }
      assert.equal(state.station, stations[0] - state.turn / 45);
      const {spin} = transform(pocket.extras, 0, state);
      near(diff(angle + spin * 180 / Math.PI, stationInfo(state.station).angle), 0, 1e-5);
    }
  }
  assert.equal(pose(1).station, 7);
});

for (const slow of [false,true]) test((slow?'Detail':'Full')+' motion along 1001 positions', () => {
  let previous = 0;
  const dwells = new Set();
  for(let j=0;j<=1000;j++) {
    const state=pose(j/1000,slow);
    assert.ok(state.label.length>0);
    assert.ok(state.turn<=previous && state.turn>=-270-1e-6);
    previous=state.turn;
    if (Number.isInteger(state.turn/45)) dwells.add(state.turn);
    for(const n of doc.nodes) {
      const t=transform(n.extras,0,state);
      assert.ok([...t.xyz,t.spin,t.stretch].every(Number.isFinite));
    }
    checkGeometry(0,state);
    const pack = boxes(one('sample'),0,state)[0];
    const fork = boxes(one('fork'),0,state);
    const heel = boxes(one('heel'),0,state)[1];
    if (state.transfer>0) {
      near(state.turn,-270);
      near(pack.x+pack.y,state.lift);
    }
    if (state.retreat>0) near(state.transfer,.159);
    if (state.lift>0) near(state.retreat,.145);
    if (state.transfer>=.159) {
      for (const tip of fork) {
        near((pack.x-tip.x)*tip.sn*-1+(pack.y-tip.y)*tip.cs,tip.hy+pack.hy);
        assert.ok(Math.abs(tip.z)+tip.hz <= pack.hz);
        assert.ok(Math.abs((pack.x-tip.x)*tip.cs+(pack.y-tip.y)*tip.sn)+pack.hx<=tip.hx+1e-6);
      }
      near((heel.x-pack.x)*heel.cs+(heel.y-pack.y)*heel.sn,pack.hx+heel.hx);
    }
  }
  if (!slow) {
    near(previous,-270);
    for(let a=0;a>=-270;a-=45) assert.ok(dwells.has(a));
  }
});

test('station 07, the handoff line, the two supporting fingers and the lift endpoint', () => {
  const a = axis(vertices(byRole('pocket')[6]).slice(0,72));
  near(diff(a,315),0);
  const src = local(one('fork'),a);
  for (const tip of [src.slice(0,36),src.slice(36)]) {
    near(limits(tip,0)[0],.315);
    near(limits(tip,0)[1],.445);
    near(limits(tip,1)[1],-.0115);
    assert.ok(tip.every(p=>p[0]>rim));
  }
  near(limits(local(one('heel'),a),0)[0],.445);
  assert.ok(vertices(one('mast')).every(p=>p[2]<-.035 && p[0]>rim));
  for (const slow of [false,true]) {
    const end = boxes(one('sample'),0,pose(1,slow))[0];
    near(end.x,.546/Math.SQRT2);
    near(end.y,-end.x+.218);
    near(end.z,0);
  }
});
