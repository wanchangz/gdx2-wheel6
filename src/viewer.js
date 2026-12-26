import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import bytes from '../assets/wheel6.glb';
import { groups, stationInfo } from './catalog.js';
import { FIRST_STATION, transform, pose } from './motion.js';

const $ = id => document.getElementById(id);
const pressed = (node, on) => node.setAttribute('aria-pressed', String(on));
const pad = n => String(n).padStart(2, '0');

async function init() {
  const canvas = $('model');
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .86;
  const scene = new T.Scene();
  const pmrem = new T.PMREMGenerator(renderer);
  const studio = new RoomEnvironment();
  scene.environment = pmrem.fromScene(studio, .04).texture;
  studio.dispose();
  pmrem.dispose();
  scene.add(new T.HemisphereLight(0xdcedff, 0x786b61, .68));
  function light(color, power, x, y, z) {
    const key = new T.DirectionalLight(color, power);
    key.position.set(x, y, z);
    scene.add(key);
  }
  light(0xfff4dc, 2.05, 3, 5, 4);
  light(0xd5eaff, 2.6, -3, 2, -4);
  light(0xbacfff, 1.5, -3, -1, 3);
  light(0xffe4c7, 3.3, 2, -6, 1);

  const camera = new T.OrthographicCamera(-1, 1, 1, -1, .05, 30);
  const orbit = new OrbitControls(camera, canvas);
  orbit.enablePan = false;
  orbit.minZoom = .55;
  orbit.maxZoom = 6;
  orbit.zoomSpeed = .85;
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer, '');
  scene.add(gltf.scene);
  const meshes = [];
  const guideMat = new T.LineDashedMaterial({
    color: 0xf3e2bd, dashSize: .024, gapSize: .014, transparent: true, opacity: .55,
  });
  const axis = new T.Line(new T.BufferGeometry().setFromPoints([
    new T.Vector3(0, 0, -.83), new T.Vector3(0, 0, .83),
  ]), guideMat);
  axis.computeLineDistances();
  scene.add(axis);

  const contour = new T.LineBasicMaterial({color: 0x09212a, transparent: true, opacity: .58});
  gltf.scene.traverse(mesh => {
    if (!mesh.isMesh) return;
    const id = mesh.userData.partId;
    const category = groups.find(g => g.roles.includes(mesh.userData.role));
    if (!category) throw new Error('Unknown part ' + id);
    mesh.material = mesh.material.clone();
    if (id === 'E14') mesh.material.color.multiplyScalar(.84);
    if (mesh.userData.role === 'sample') mesh.material.emissive.setHex(0x1d1402);
    if (!['studs', 'caps', 'trim', 'end'].includes(mesh.userData.role)) {
      mesh.material.polygonOffset = true;
      mesh.material.polygonOffsetFactor = 1;
      mesh.material.polygonOffsetUnits = 1;
      mesh.add(new T.LineSegments(new T.EdgesGeometry(mesh.geometry, 32), contour));
    }
    mesh.geometry.computeBoundingBox();
    meshes.push({ mesh, category, base: mesh.material.emissive.clone() });
  });

  let selection = null, isolated = false, labels = true, view = 'angle';
  const scale = 1.0;
  let k = .76, animation = 0, width, height, frame = 0;
  let radius = 0;
  let route = false, detail = false, playing = false, progress = 0, savedGap = k;
  let playback = 0;
  const ports = [
    {tag: $('inlet'), x: -0.342 * scale, y: -0.282 * scale, station: FIRST_STATION},
    {tag: $('middle'), x: -0.035 * scale, y: 0.395 * scale, station: 4},
    {tag: $('outlet'), x: 0.205 * scale, y: -0.455 * scale, station: 7},
  ];
  const center = new T.Vector3();
  const directions = {
    angle: new T.Vector3(.78, -.65, 1).normalize(),
    front: new T.Vector3(0, 0, 1),
    side: new T.Vector3(1, 0, 0),
  };
  const visibleBounds = new T.Box3();
  const box = new T.Box3();

  function matches(item) {
    return typeof selection === 'number'
      ? item.mesh.userData.station === selection
      : item.category === selection;
  }

  // Label anchors follow points in the moving component's local coordinates.
  function callout(id, name, role, point, side, y, accept = () => true) {
    const item = meshes.find(m => m.mesh.userData.role === role && accept(m.mesh.userData));
    const node = document.createElement('button');
    node.className = 'callout';
    node.innerHTML = '<em>' + id + '</em>' + name;
    node.onclick = () => choose(item.category);
    $('leaders').append(node);
    const svg = tag => {
      const shape = document.createElementNS('http://www.w3.org/2000/svg', tag);
      $('lines').append(shape);
      return shape;
    };
    return { node, item, point, side, y, path: svg('path'), dot: svg('circle') };
  }
  const leaders = [
    callout('E15', '前轮板', 'plate', [-0.1752, 0.2336, 0.062], -1, 0.28, m => m.side === 1),
    callout('DEMO', '包体', 'sample', [-0.181726, -0.181726, 0.0275], -1, 0.73, m => m.station === 1),
    callout('E45', '模盒', 'pocket', [0.153442, 0.190212, 0.04], 1, 0.27, m => m.station === 5),
    callout('E28', '提升叉', 'fork', [0.264811, -0.286732, 0.024], 1, 0.72, m => true),
  ];
  function drawLeaders() {
    const showPorts = route && view === 'front' && camera.zoom < 1.18;
    $('ports').hidden = !showPorts;
    if (showPorts) {
      for (const {tag, x, y} of ports) {
        const p = new T.Vector3(x, y, 0).project(camera);
        const half = tag.offsetWidth / 2 + 5;
        tag.style.left = Math.min(width-half, Math.max(half, (1+p.x)*width/2)) + 'px';
        tag.style.top = Math.max(80, Math.min(height-56, (1-p.y)*height/2)) + 'px';
      }
    }
    const show = !route && labels && selection === null && camera.zoom < 1.35 && view === 'angle';
    pressed($('labels'), show);
    $('labels').title = show ? '隐藏标注' : '回到带标注的斜视总览';
    $('leaders').hidden = !show;
    if (!show) return;
    const margin = width <= 540 ? 8 : 25;
    for (const { item, point, node, side, y, path, dot } of leaders) {
      const p = new T.Vector3(...point).applyMatrix4(item.mesh.matrixWorld).project(camera);
      const x0 = (1 + p.x) * width / 2, y0 = (1 - p.y) * height / 2;
      const left = side < 0;
      const x1 = left ? margin + node.offsetWidth : width - margin - node.offsetWidth;
      const y1 = y * height;
      node.style[left ? 'left' : 'right'] = margin + 'px';
      node.style.top = y1 + 'px';
      const mid = x1 + (x0 - x1) * .38;
      path.setAttribute('d', 'M' + x0 + ' ' + y0 + ' L' + mid + ' ' + y1 + ' H' + x1);
      dot.setAttribute('cx', x0);
      dot.setAttribute('cy', y0);
      dot.setAttribute('r', 4);
    }
  }
  function render() {
    frame = 0;
    renderer.render(scene, camera);
    drawLeaders();
  }
  function invalidate() {
    if (!frame) frame = requestAnimationFrame(render);
  }
  orbit.addEventListener('change', invalidate);
  orbit.addEventListener('start', () => {
    const start = camera.position.clone();
    function end() {
      if (start.distanceTo(camera.position) > .0001) {
        view = 'free';
        viewButtons();
        invalidate();
      }
      orbit.removeEventListener('end', end);
    }
    orbit.addEventListener('end', end);
  });
  function frameCamera() {
    const aspect = width / height;
    const vertical = isolated ? Math.max(.065,radius * 2.42)
      : scale * (route ? 1.20 : 1.34);
    const horizontal = isolated ? vertical : scale * (route ? 1.17 : 1.57);
    const half = Math.max(vertical, horizontal / aspect) / 2;
    camera.left = -half * aspect;
    camera.right = half * aspect;
    camera.top = half;
    camera.bottom = -half;
    camera.updateProjectionMatrix();
    invalidate();
  }
  function target() {
    const dir = camera.position.clone().sub(orbit.target).normalize();
    if (isolated) {
      visibleBounds.makeEmpty();
      for (const {mesh} of meshes) {
        if (mesh.visible) visibleBounds.union(box.copy(mesh.geometry.boundingBox).translate(mesh.position));
      }
      visibleBounds.getCenter(center);
      radius = visibleBounds.getBoundingSphere(new T.Sphere()).radius;
    } else {
      center.set(route ? .079 : .056, -.072, 0);
    }
    orbit.target.copy(center);
    camera.position.copy(center).addScaledVector(dir, 6);
    orbit.update();
    frameCamera();
  }
  function viewButtons() {
    document.querySelectorAll('[data-view]').forEach(b => pressed(b, b.dataset.view === view));
  }
  function setView(name) {
    view = name;
    camera.zoom = 1;
    camera.position.copy(orbit.target).addScaledVector(directions[view], 6);
    orbit.update();
    frameCamera();
    viewButtons();
  }
  function resize() {
    width = $('stage').clientWidth;
    height = $('stage').clientHeight;
    if (!height || !width) return;
    renderer.setSize(width, height, false);
    frameCamera();
  }

  function move(state) {
    for (const {mesh} of meshes) {
      const {xyz, spin, stretch} = transform(mesh.userData, k, state);
      mesh.position.fromArray(xyz);
      mesh.rotation.z = spin;
      mesh.scale.x = stretch;
    }
  }
  function updateOffset(value) {
    k = value;
    move(null);
    axis.visible = selection === null && k > .08;
    const percent = Math.round(k * 100);
    $('gap').value = String(percent);
    $('gap').style.setProperty('--fill', percent + '%');
    $('value').textContent = percent + '%';
    if (isolated) target();
    invalidate();
  }
  function animateTo(end) {
    if (route) leaveRoute(false);
    cancelAnimationFrame(animation);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return updateOffset(end);
    const start = k, time = performance.now();
    function step(now) {
      const t = Math.min(1, Math.max(0, (now - time) / 750));
      updateOffset(start + (end - start) * t * t * (3 - 2 * t));
      if (t < 1) animation = requestAnimationFrame(step);
    }
    animation = requestAnimationFrame(step);
  }

  const list = groups.map(group => {
    const item = document.createElement('button');
    item.className = 'item';
    item.style.setProperty('--swatch', group.color);
    item.innerHTML = '<i></i><span class="number">' + group.id + '</span>' +
      group.label + '<span class="qty">' + group.count + '</span>';
    item.onclick = () => choose(group === selection ? null : group);
    $('catalog').append(item);
    return item;
  });
  const grid = Array.from({length: 8}, (_, i) => {
    const n = i + 1;
    const btn = document.createElement('button');
    btn.textContent = pad(n);
    btn.setAttribute('aria-label', stationInfo(n).label);
    if (ports.some(port => port.station === n)) btn.className = 'port';
    btn.onclick = () => choose(n);
    $('grid').append(btn);
    return btn;
  });
  let lastStation = 1;
  function choose(next, only = isolated && next !== null) {
    if (route) leaveRoute();
    selection = next;
    isolated = only;
    const station = typeof next === 'number';
    if (station) lastStation = next;
    pressed($('stations'), station);
    pressed($('groups'), !station);
    $('positions').hidden = !station;
    $('catalog').hidden = station;
    list.forEach((b, i) => pressed(b, next === groups[i]));
    grid.forEach((b, i) => pressed(b, next === i + 1));
    $('actions').hidden = !next;
    $('isolate').textContent = isolated ? '显示周边' : '单独查看';
    pressed($('isolate'), isolated);
    const info = station ? stationInfo(next) : next;
    $('code').textContent = station ? 'S' + pad(next) + ' / ' + info.angle + '°' :
      info ? info.id : '8 STATIONS  /  45°';
    $('heading').textContent = info?.label ?? '转塔总览';
    $('detail').textContent = info?.note ??
      '沿顺时针跟随黄色包体到右下方。观察第 07 工位的模盒开口与接料叉，再切到侧视看双指怎样托住包体。';
    for (const item of meshes) {
      const {mesh, base} = item;
      const active = matches(item);
      const dim = !!next && !active;
      mesh.visible = !only || active;
      for (const outline of mesh.children) outline.visible = !dim;
      const mat = mesh.material;
      mat.transparent = dim;
      mat.opacity = dim ? .095 : 1;
      mat.depthWrite = !dim;
      mat.emissive.copy(base);
      if (next && active && !isolated) mat.emissive.add(new T.Color(0x734414));
      mat.needsUpdate = true;
    }
    axis.visible = !next && k > .08;
    camera.zoom = 1;
    target();
    $('stage').dataset.visible = String(meshes.filter(m => m.mesh.visible).length);
    $('stage').dataset.selection = station ? 'S' + pad(next) : info?.key ?? 'all';
  }

  function stop() {
    cancelAnimationFrame(playback);
    playing = false;
    $('glyph').textContent = '▶';
    $('playWord').textContent = progress >= 1 ? '重播' : '播放';
    $('stage').dataset.playing = 'false';
  }

  function seek(value) {
    progress = Math.max(0, Math.min(1, value));
    const state = pose(progress, detail);
    move(state);
    $('phase').textContent = state.label;
    for (const {tag, station} of ports) tag.classList.toggle('lit', state.station === station);
    $('travel').value = String(Math.round(progress * 1000));
    $('travel').setAttribute('aria-valuetext', state.label + ' ' + Math.round(progress*100) + '%');
    $('stage').dataset.route = detail ? 'detail' : 'full';
    $('stage').dataset.turn = String(state.turn);
    $('stage').dataset.phase = state.label;
    if (!playing) $('playWord').textContent = progress >= 1 ? '重播' : '播放';
    invalidate();
  }
  function enterRoute() {
    if (route) return;
    cancelAnimationFrame(animation);
    savedGap = k;
    choose(null);
    route = true;
    $('exit').hidden = false;
    updateOffset(0);
    target();
    setView('front');
    // A single highlighted example is easier to follow than a full load.
    for (const {mesh} of meshes) {
      if (['sample','strip'].includes(mesh.userData.role)) {
        mesh.visible = mesh.userData.station === FIRST_STATION;
        if (mesh.userData.role === 'sample') mesh.material.emissive.setHex(0xffa300);
      }
      if (mesh.userData.partId !== 'E15' || mesh.userData.side !== 1) continue;
      mesh.material.transparent = true;
      mesh.material.opacity = .32;
      mesh.material.depthWrite = false;
      for (const edges of mesh.children) edges.visible = false;
    }
    $('code').textContent = '01  →  04  →  07';
    $('heading').textContent = detail ? '提升交接 · 慢放' : '提升交接';
    $('detail').textContent = '第 07 工位停下后，包体沿模盒中线移到叉上。叉先向轮外让开，再竖直上升，包体随叉一起移动。';
    $('stage').dataset.visible = String(meshes.filter(m => m.mesh.visible).length);
    seek(0);
  }
  function leaveRoute(restore = true) {
    if (!route) return;
    route = false;
    detail = false;
    pressed($('full'), true);
    pressed($('detailMode'), false);
    progress = 0;
    stop();
    $('stage').dataset.route = 'off';
    delete $('stage').dataset.turn;
    delete $('stage').dataset.phase;
    $('exit').hidden = true;
    $('phase').textContent = '01 起点';
    $('travel').value = '0';
    $('travel').removeAttribute('aria-valuetext');
    updateOffset(restore ? savedGap : 0);
    choose(null);
  }
  function setRoute(zoomIn) {
    const keepPlaying = playing;
    leaveRoute();
    detail = zoomIn;
    pressed($('detailMode'), detail);
    pressed($('full'), !detail);
    enterRoute();
    if (keepPlaying) play();
  }
  function play() {
    if (playing) return stop();
    enterRoute();
    if (progress >= 1) seek(0);
    playing = true;
    $('stage').dataset.playing = 'true';
    $('playWord').textContent = '暂停';
    $('glyph').textContent = 'Ⅱ';
    const duration = detail ? 4000 : 8200;
    const start = performance.now() - duration * progress;
    function tick(now) {
      seek((now - start) / duration);
      if (progress < 1) playback = requestAnimationFrame(tick);
      else stop();
    }
    playback = requestAnimationFrame(tick);
  }
  $('play').onclick = play;
  $('exit').onclick = () => { leaveRoute(); setView('angle'); };
  $('full').onclick = () => setRoute(false);
  $('detailMode').onclick = () => setRoute(true);
  $('travel').oninput = e => {
    const value = e.target.valueAsNumber / 1000;
    stop();
    enterRoute();
    seek(value);
  };
  const ray = new T.Raycaster();
  let down;
  canvas.addEventListener('pointerdown', e => {
    down = e.isPrimary && e.button === 0 ? {x: e.clientX, y: e.clientY} : null;
  });
  canvas.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
    down = null;
    const rect = canvas.getBoundingClientRect();
    ray.setFromCamera(new T.Vector2((e.clientX-rect.left)*2/width-1, 1-(e.clientY-rect.top)*2/height), camera);
    const objects = meshes.filter(m => m.mesh.visible).map(m => m.mesh);
    const hits = ray.intersectObjects(objects, false);
    const hit = hits.find(h => !h.object.material.transparent) ?? hits[0];
    if (route && hit) {
      const chosen = meshes.find(m => m.mesh === hit.object);
      choose(chosen.category, false);
      return;
    }
    if (!hit) return choose(null);
    const chosen = meshes.find(m => m.mesh === hit.object);
    choose(chosen.mesh.userData.station ?? chosen.category);
  });
  $('gap').oninput = e => {
    const next = e.target.valueAsNumber / 100;
    cancelAnimationFrame(animation);
    leaveRoute(false);
    updateOffset(next);
  };
  $('open').onclick = () => animateTo(1);
  $('close').onclick = () => animateTo(0);
  $('groups').onclick = $('clear').onclick = () => choose(null);
  $('stations').onclick = () => choose(lastStation, false);
  $('isolate').onclick = () => choose(selection, !isolated);
  $('labels').onclick = () => {
    labels = $('leaders').hidden;
    if (labels) { choose(null); setView('angle'); }
    invalidate();
  };
  function zoom(scale) {
    camera.zoom = T.MathUtils.clamp(camera.zoom * scale, orbit.minZoom, orbit.maxZoom);
    camera.updateProjectionMatrix();
    invalidate();
  }
  $('plus').onclick = () => zoom(1.25);
  $('minus').onclick = () => zoom(.8);
  document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => setView(b.dataset.view));
  window.addEventListener('keydown', e => { if (e.key === 'Escape') choose(null); });
  function reset() {
    cancelAnimationFrame(animation);
    leaveRoute(false);
    detail = false;
    pressed($('full'), true);
    pressed($('detailMode'), false);
    $('stage').dataset.route = 'off';
    labels = true;
    lastStation = 1;
    pressed($('labels'), true);
    choose(null);
    setView('angle');
    updateOffset(.76);
  }
  $('reset').onclick = reset;
  resize();
  new ResizeObserver(resize).observe($('stage'));
  reset();
  $('message').hidden = true;
  $('stage').dataset.ready = 'true';
}

init().catch(error => {
  console.error(error);
  $('message').textContent = '模型未能显示。请使用支持 WebGL 的浏览器，确认图形加速已开启。';
});
