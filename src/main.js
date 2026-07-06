import * as THREE from 'three';
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js';
import './style.css';

// ---------- DOM ----------
const app = document.getElementById('app');
const menuEl = document.getElementById('menu');
const gameoverEl = document.getElementById('gameover');
const startBtn = document.getElementById('start-btn');
const restartBtn = document.getElementById('restart-btn');
const healthFillEl = document.getElementById('health-fill');
const waveEl = document.getElementById('wave');
const scoreEl = document.getElementById('score');
const hitMarkerEl = document.getElementById('hit-marker');
const vignetteEl = document.getElementById('damage-vignette');
const finalStatsEl = document.getElementById('final-stats');

// ---------- Renderer / Scene / Camera ----------
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0a12);
scene.fog = new THREE.Fog(0x0a0a12, 15, 90);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 500);
camera.position.set(0, 1.7, 0);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
app.appendChild(renderer.domElement);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------- Lighting ----------
scene.add(new THREE.AmbientLight(0x8899bb, 0.6));
const sun = new THREE.DirectionalLight(0xffddaa, 1.2);
sun.position.set(30, 40, -20);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -50;
sun.shadow.camera.right = 50;
sun.shadow.camera.top = 50;
sun.shadow.camera.bottom = -50;
scene.add(sun);

// ---------- Arena ----------
const ARENA_SIZE = 60;
const groundMat = new THREE.MeshStandardMaterial({ color: 0x33362f, roughness: 0.95 });
const ground = new THREE.Mesh(new THREE.PlaneGeometry(ARENA_SIZE, ARENA_SIZE), groundMat);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const wallMat = new THREE.MeshStandardMaterial({ color: 0x55584c, roughness: 0.9 });
const WALL_H = 6;
function makeWall(w, h, d, x, y, z) {
  const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
  wall.position.set(x, y, z);
  wall.castShadow = true;
  wall.receiveShadow = true;
  scene.add(wall);
  return wall;
}
const half = ARENA_SIZE / 2;
makeWall(ARENA_SIZE, WALL_H, 1, 0, WALL_H / 2, -half);
makeWall(ARENA_SIZE, WALL_H, 1, 0, WALL_H / 2, half);
makeWall(1, WALL_H, ARENA_SIZE, -half, WALL_H / 2, 0);
makeWall(1, WALL_H, ARENA_SIZE, half, WALL_H / 2, 0);

// Obstacles / cover (collidable boxes)
const obstacles = []; // THREE.Box3[]
const crateMat = new THREE.MeshStandardMaterial({ color: 0x8a6a3f, roughness: 0.8 });
const crateLayout = [
  [8, 8], [-8, 8], [8, -8], [-8, -8],
  [0, 16], [0, -16], [16, 0], [-16, 0],
  [18, 18], [-18, -18], [18, -18], [-18, 18],
];
crateLayout.forEach(([x, z]) => {
  const size = 2.2 + Math.random() * 1.2;
  const crate = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), crateMat);
  crate.position.set(x, size / 2, z);
  crate.castShadow = true;
  crate.receiveShadow = true;
  crate.rotation.y = Math.random() * Math.PI;
  scene.add(crate);
  const box = new THREE.Box3().setFromObject(crate);
  obstacles.push(box);
});

// ---------- Controls ----------
const controls = new PointerLockControls(camera, renderer.domElement);

startBtn.addEventListener('click', () => controls.lock());
restartBtn.addEventListener('click', () => {
  resetGame();
  controls.lock();
});

controls.addEventListener('lock', () => {
  menuEl.style.display = 'none';
  document.body.classList.add('playing');
});
controls.addEventListener('unlock', () => {
  if (state.alive) menuEl.style.display = 'flex';
});

// ---------- Input ----------
const keys = {};
window.addEventListener('keydown', (e) => { keys[e.code] = true; });
window.addEventListener('keyup', (e) => { keys[e.code] = false; });

let isMouseDown = false;
renderer.domElement.addEventListener('mousedown', () => { isMouseDown = true; });
window.addEventListener('mouseup', () => { isMouseDown = false; });

// ---------- Player state ----------
const state = {
  health: 100,
  score: 0,
  wave: 1,
  alive: true,
  velocityY: 0,
  onGround: true,
  fireCooldown: 0,
};

const PLAYER_RADIUS = 0.5;
const MOVE_SPEED = 6.5;
const SPRINT_MULT = 1.6;
const JUMP_SPEED = 7;
const GRAVITY = -18;

const moveVector = new THREE.Vector3();
const forward = new THREE.Vector3();
const right = new THREE.Vector3();

function resolveCollisions(pos) {
  for (const box of obstacles) {
    const closestX = Math.max(box.min.x, Math.min(pos.x, box.max.x));
    const closestZ = Math.max(box.min.z, Math.min(pos.z, box.max.z));
    const dx = pos.x - closestX;
    const dz = pos.z - closestZ;
    const distSq = dx * dx + dz * dz;
    if (distSq < PLAYER_RADIUS * PLAYER_RADIUS) {
      const dist = Math.sqrt(distSq) || 0.0001;
      const push = PLAYER_RADIUS - dist;
      pos.x += (dx / dist) * push;
      pos.z += (dz / dist) * push;
    }
  }
  const bound = half - 1;
  pos.x = Math.max(-bound, Math.min(bound, pos.x));
  pos.z = Math.max(-bound, Math.min(bound, pos.z));
}

// ---------- Weapon viewmodel ----------
const weaponGroup = new THREE.Group();
const gunMat = new THREE.MeshStandardMaterial({ color: 0x1c1c1f, roughness: 0.4, metalness: 0.6 });
const gunBody = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.55), gunMat);
gunBody.position.set(0.28, -0.28, -0.6);
const gunBarrel = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.35), gunMat);
gunBarrel.position.set(0.28, -0.24, -1.0);
weaponGroup.add(gunBody, gunBarrel);

const muzzleFlash = new THREE.PointLight(0xffaa33, 0, 4);
muzzleFlash.position.set(0.28, -0.24, -1.2);
weaponGroup.add(muzzleFlash);

camera.add(weaponGroup);
scene.add(camera);

let recoil = 0;

// ---------- Audio (synth, no external files) ----------
let audioCtx = null;
function ensureAudio() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  return audioCtx;
}
function playShot() {
  const ctx = ensureAudio();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'square';
  osc.frequency.setValueAtTime(180, ctx.currentTime);
  osc.frequency.exponentialRampToValueAtTime(60, ctx.currentTime + 0.08);
  gain.gain.setValueAtTime(0.25, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.1);
  osc.connect(gain).connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + 0.1);
}
function playHit() {
  const ctx = ensureAudio();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(900, ctx.currentTime);
  gain.gain.setValueAtTime(0.15, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.06);
  osc.connect(gain).connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + 0.06);
}
function playHurt() {
  const ctx = ensureAudio();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(140, ctx.currentTime);
  osc.frequency.exponentialRampToValueAtTime(40, ctx.currentTime + 0.2);
  gain.gain.setValueAtTime(0.2, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);
  osc.connect(gain).connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + 0.2);
}
// ---------- Enemies ----------
const enemies = [];

const SKIN_TONES = [0xe8b48c, 0xc98a5c, 0x8d5a3c, 0x5c3a24, 0xf0c8a0];
const SHIRT_COLORS = [0x6b4a2f, 0x3a4a5c, 0x4a5c3a, 0x5c3a4a, 0x3a3a3a, 0x7a3a2f];
const PANTS_COLORS = [0x2a2a2e, 0x3a3428, 0x28303a];

function makeCapsule(radius, length, mat) {
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, length, 4, 8), mat);
  mesh.castShadow = true;
  return mesh;
}

// Builds a two-segment limb (upper + lower + end effector) as a pivot chain so
// each joint (shoulder/hip, elbow/knee) can be rotated independently for the walk cycle.
function buildLimb({ upperLen, upperRad, upperMat, lowerLen, lowerRad, lowerMat, footSize, footMat }) {
  const upperPivot = new THREE.Group();
  const upperMesh = makeCapsule(upperRad, upperLen, upperMat);
  upperMesh.position.y = -upperLen / 2 - upperRad;
  upperPivot.add(upperMesh);

  const lowerPivot = new THREE.Group();
  lowerPivot.position.y = -upperLen - upperRad * 2;
  const lowerMesh = makeCapsule(lowerRad, lowerLen, lowerMat);
  lowerMesh.position.y = -lowerLen / 2 - lowerRad;
  lowerPivot.add(lowerMesh);
  upperPivot.add(lowerPivot);

  let endMesh;
  if (footSize) {
    endMesh = new THREE.Mesh(new THREE.BoxGeometry(...footSize), footMat);
    endMesh.position.set(0, -lowerLen - lowerRad * 2 - footSize[1] / 2, footSize[2] * 0.2);
  } else {
    endMesh = new THREE.Mesh(new THREE.SphereGeometry(lowerRad * 0.85, 8, 6), footMat);
    endMesh.position.y = -lowerLen - lowerRad * 2.6;
  }
  endMesh.castShadow = true;
  lowerPivot.add(endMesh);

  return { pivot: upperPivot, kneePivot: lowerPivot, meshes: [upperMesh, lowerMesh, endMesh] };
}

function spawnEnemy() {
  const skinMat = new THREE.MeshStandardMaterial({ color: SKIN_TONES[Math.floor(Math.random() * SKIN_TONES.length)], roughness: 0.85 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: SHIRT_COLORS[Math.floor(Math.random() * SHIRT_COLORS.length)], roughness: 0.9 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: PANTS_COLORS[Math.floor(Math.random() * PANTS_COLORS.length)], roughness: 0.9 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x171412, roughness: 0.6 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x22180f, roughness: 0.7 });

  const group = new THREE.Group();
  const hitMeshes = [];

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 12, 10), skinMat);
  head.scale.set(0.85, 1, 0.92);
  head.position.y = 1.74;
  head.castShadow = true;
  head.userData.isHead = true;
  hitMeshes.push(head);

  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat);
  hair.scale.set(0.87, 1, 0.94);
  hair.position.y = 1.79;
  hair.castShadow = true;

  const neck = makeCapsule(0.06, 0.06, skinMat);
  neck.position.y = 1.58;

  const torso = makeCapsule(0.18, 0.2, shirtMat);
  torso.position.y = 1.3;
  torso.scale.set(1, 1, 0.82);

  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, 0.18), pantsMat);
  pelvis.position.y = 0.95;
  pelvis.castShadow = true;

  hitMeshes.push(neck, torso, pelvis, hair);

  const armDef = {
    upperLen: 0.26, upperRad: 0.055, upperMat: shirtMat,
    lowerLen: 0.24, lowerRad: 0.045, lowerMat: skinMat,
    footSize: null, footMat: skinMat,
  };
  const legDef = {
    upperLen: 0.3, upperRad: 0.08, upperMat: pantsMat,
    lowerLen: 0.26, lowerRad: 0.06, lowerMat: pantsMat,
    footSize: [0.11, 0.08, 0.26], footMat: shoeMat,
  };

  const leftArm = buildLimb(armDef);
  leftArm.pivot.position.set(0.26, 1.5, 0);
  const rightArm = buildLimb(armDef);
  rightArm.pivot.position.set(-0.26, 1.5, 0);

  const leftLeg = buildLimb(legDef);
  leftLeg.pivot.position.set(0.11, 0.92, 0);
  const rightLeg = buildLimb(legDef);
  rightLeg.pivot.position.set(-0.11, 0.92, 0);

  group.add(head, hair, neck, torso, pelvis, leftArm.pivot, rightArm.pivot, leftLeg.pivot, rightLeg.pivot);
  hitMeshes.push(...leftArm.meshes, ...rightArm.meshes, ...leftLeg.meshes, ...rightLeg.meshes);

  group.traverse((child) => {
    if (child.isMesh) child.userData.enemyRoot = group;
  });

  // spawn at a random point along the arena edge
  const edge = half - 2;
  const side = Math.floor(Math.random() * 4);
  let x, z;
  if (side === 0) { x = (Math.random() * 2 - 1) * edge; z = -edge; }
  else if (side === 1) { x = (Math.random() * 2 - 1) * edge; z = edge; }
  else if (side === 2) { x = -edge; z = (Math.random() * 2 - 1) * edge; }
  else { x = edge; z = (Math.random() * 2 - 1) * edge; }
  group.position.set(x, 0, z);

  group.userData = {
    isEnemy: true,
    health: 60 + state.wave * 8,
    speed: 1.8 + Math.random() * 0.8 + state.wave * 0.08,
    attackCooldown: 0,
    head,
    hitMeshes,
    walkPhase: Math.random() * Math.PI * 2,
    limbs: { leftArm: leftArm.pivot, rightArm: rightArm.pivot, leftLeg: leftLeg.pivot, rightLeg: rightLeg.pivot },
  };

  scene.add(group);
  enemies.push(group);
}

let waveEnemiesRemaining = 0;
let waveInProgress = false;
let waveDelayTimer = 0;
let spawnIntervalHandle = null;

function startWave() {
  waveInProgress = true;
  const count = 3 + state.wave * 2;
  waveEnemiesRemaining = count;
  let spawned = 0;
  spawnIntervalHandle = setInterval(() => {
    if (!state.alive) { clearInterval(spawnIntervalHandle); return; }
    spawnEnemy();
    spawned++;
    if (spawned >= count) clearInterval(spawnIntervalHandle);
  }, 500);
  waveEl.textContent = `Wave ${state.wave}`;
}

function onEnemyKilled(enemyGroup) {
  scene.remove(enemyGroup);
  enemies.splice(enemies.indexOf(enemyGroup), 1);
  state.score += 10;
  scoreEl.textContent = `Score: ${state.score}`;
  waveEnemiesRemaining--;
  if (waveEnemiesRemaining <= 0 && enemies.length === 0) {
    waveInProgress = false;
    waveDelayTimer = 3;
    state.wave++;
  }
}

// ---------- Shooting ----------
const raycaster = new THREE.Raycaster();
const tracerMat = new THREE.LineBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.9 });

function shoot() {
  if (!state.alive) return;
  if (state.fireCooldown > 0) return;

  state.fireCooldown = 0.14;
  playShot();
  recoil = 1;
  muzzleFlash.intensity = 3;

  const origin = new THREE.Vector3();
  camera.getWorldPosition(origin);
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  raycaster.set(origin, dir);
  raycaster.far = 100;

  const hitMeshes = enemies.flatMap((g) => g.userData.hitMeshes);
  const intersects = raycaster.intersectObjects(hitMeshes, false);

  const end = origin.clone().addScaledVector(dir, intersects.length ? intersects[0].distance : 60);
  const tracerGeo = new THREE.BufferGeometry().setFromPoints([origin, end]);
  const tracer = new THREE.Line(tracerGeo, tracerMat.clone());
  scene.add(tracer);
  let tracerLife = 0.06;
  const fadeTracer = () => {
    tracerLife -= 1 / 60;
    tracer.material.opacity = Math.max(0, tracerLife / 0.06) * 0.9;
    if (tracerLife <= 0) {
      scene.remove(tracer);
      tracer.geometry.dispose();
      tracer.material.dispose();
    } else {
      requestAnimationFrame(fadeTracer);
    }
  };
  fadeTracer();

  if (intersects.length > 0) {
    const hit = intersects[0].object;
    const enemyGroup = hit.userData.enemyRoot;
    const isHeadshot = Boolean(hit.userData.isHead);
    const damage = isHeadshot ? 60 : 25;
    enemyGroup.userData.health -= damage;
    showHitMarker();
    playHit();
    if (enemyGroup.userData.health <= 0) {
      onEnemyKilled(enemyGroup);
    }
  }
}

function showHitMarker() {
  hitMarkerEl.classList.remove('show');
  void hitMarkerEl.offsetWidth;
  hitMarkerEl.classList.add('show');
}

// ---------- Damage / death ----------
function damagePlayer(amount) {
  if (!state.alive) return;
  state.health = Math.max(0, state.health - amount);
  healthFillEl.style.width = `${state.health}%`;
  vignetteEl.classList.remove('show');
  void vignetteEl.offsetWidth;
  vignetteEl.classList.add('show');
  playHurt();
  if (state.health <= 0) killPlayer();
}

function killPlayer() {
  state.alive = false;
  controls.unlock();
  document.body.classList.remove('playing');
  finalStatsEl.textContent = `Score: ${state.score} — Reached Wave ${state.wave}`;
  gameoverEl.style.display = 'flex';
}

function resetGame() {
  state.health = 100;
  state.score = 0;
  state.wave = 1;
  state.alive = true;
  state.velocityY = 0;
  healthFillEl.style.width = '100%';
  scoreEl.textContent = 'Score: 0';
  waveEl.textContent = 'Wave 1';
  gameoverEl.style.display = 'none';

  if (spawnIntervalHandle) clearInterval(spawnIntervalHandle);
  for (const g of enemies) scene.remove(g);
  enemies.length = 0;
  waveInProgress = false;
  waveDelayTimer = 1;

  camera.position.set(0, 1.7, 0);
}

// ---------- Main loop ----------
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);

  if (controls.isLocked && state.alive) {
    updatePlayer(dt);
    updateEnemies(dt);
    updateWaves(dt);

    if (isMouseDown) shoot();
    if (state.fireCooldown > 0) state.fireCooldown -= dt;

    recoil = Math.max(0, recoil - dt * 6);
    weaponGroup.position.z = recoil * 0.15;
    weaponGroup.rotation.x = -recoil * 0.15;
    muzzleFlash.intensity = Math.max(0, muzzleFlash.intensity - dt * 20);
  }

  renderer.render(scene, camera);
}

function updatePlayer(dt) {
  forward.set(0, 0, -1).applyQuaternion(camera.quaternion);
  forward.y = 0;
  forward.normalize();
  right.set(1, 0, 0).applyQuaternion(camera.quaternion);
  right.y = 0;
  right.normalize();

  moveVector.set(0, 0, 0);
  if (keys['KeyW']) moveVector.add(forward);
  if (keys['KeyS']) moveVector.sub(forward);
  if (keys['KeyD']) moveVector.add(right);
  if (keys['KeyA']) moveVector.sub(right);
  if (moveVector.lengthSq() > 0) moveVector.normalize();

  const sprint = keys['ShiftLeft'] || keys['ShiftRight'];
  const speed = MOVE_SPEED * (sprint ? SPRINT_MULT : 1);
  const pos = camera.position;
  pos.x += moveVector.x * speed * dt;
  pos.z += moveVector.z * speed * dt;

  // gravity / jump
  if (keys['Space'] && state.onGround) {
    state.velocityY = JUMP_SPEED;
    state.onGround = false;
  }
  state.velocityY += GRAVITY * dt;
  pos.y += state.velocityY * dt;
  if (pos.y <= 1.7) {
    pos.y = 1.7;
    state.velocityY = 0;
    state.onGround = true;
  }

  resolveCollisions(pos);
}

const ENEMY_ATTACK_RANGE = 1.4;
const ENEMY_DAMAGE = 8;
const tmpToPlayer = new THREE.Vector3();

function updateEnemies(dt) {
  const playerPos = camera.position;
  for (const g of enemies) {
    const d = g.userData;
    tmpToPlayer.set(playerPos.x - g.position.x, 0, playerPos.z - g.position.z);
    const dist = tmpToPlayer.length();
    d.attackCooldown = Math.max(0, d.attackCooldown - dt);

    if (dist > ENEMY_ATTACK_RANGE) {
      tmpToPlayer.normalize();
      g.position.x += tmpToPlayer.x * d.speed * dt;
      g.position.z += tmpToPlayer.z * d.speed * dt;
      g.rotation.y = Math.atan2(tmpToPlayer.x, tmpToPlayer.z);

      d.walkPhase += dt * d.speed * 3.2;
      const swing = Math.sin(d.walkPhase) * 0.6;
      d.limbs.leftArm.rotation.x = swing;
      d.limbs.rightArm.rotation.x = -swing;
      d.limbs.leftLeg.rotation.x = -swing * 0.9;
      d.limbs.rightLeg.rotation.x = swing * 0.9;
    } else {
      d.limbs.leftArm.rotation.x *= 1 - dt * 6;
      d.limbs.rightArm.rotation.x *= 1 - dt * 6;
      d.limbs.leftLeg.rotation.x *= 1 - dt * 6;
      d.limbs.rightLeg.rotation.x *= 1 - dt * 6;
      if (d.attackCooldown <= 0) {
        damagePlayer(ENEMY_DAMAGE);
        d.attackCooldown = 1.0;
      }
    }
  }
}

function updateWaves(dt) {
  if (!waveInProgress) {
    waveDelayTimer -= dt;
    if (waveDelayTimer <= 0) startWave();
  }
}

resetGame();
animate();
