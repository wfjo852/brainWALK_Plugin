// ─────────────────────────────────────────────────────────────
//  포즈 입간판
//
//  흐름: 설정 → 자리 잡기 → 3·2·1 → 입간판 RULE.count 장이 하나씩 다가옴 → 결과(등수)
//  - 캐릭터 타입: 그림자뷰 (GAME_RULEBOOK.md) — 사람은 번진 그림자, 배경은 이 게임이 그리는 하늘·트랙
//  - 트랙: 최대 참여 인원(공통 설정) 수만큼 나란히. 사람은 서 있는 자리(화면 왼쪽→오른쪽)에 가까운 트랙을 받음
//  - 입간판: 모든 트랙에 같은 포즈. 판에는 그 포즈 모양 구멍이 뚫려 있고, 구멍은 그 사람 그림자 크기·자리에 맞춰짐
//            (거울처럼: 오른팔 = 화면 오른쪽)
//  - 포즈: 팔만 / 다리만 / 팔+다리. 쉬운 것부터 차례로 섞여 나옴 (ORDER)
//          팔다리마다 up(올림·들기) / side(옆으로) / down(내림). 포즈에 없는 팔다리는 보지 않음
//  - 판정: 입간판이 RULE.judgeFrom 만큼 다가온 뒤 포즈를 RULE.hold 초 유지하면 통과 (입간판이 오기 전에 미리 통과)
//          입간판이 올 때까지 못 하면 "아쉬워요" (탈락 없음, 다음 입간판으로)
//  - 점수: 통과 RULE.passPts 점 + 정확도 보너스 최대 RULE.bonusPts 점 (팔을 높이·쭉, 발을 많이 들수록)
//  - 등수: 점수. 같으면 평균 정확도. 그래도 같으면 공동 등수
//  - 참가: 3·2·1 이 끝날 때까지 들어온 사람 (게임이 시작되면 새로 참여하지 않음)
//
//  카메라 없이 시험: ?sim=2&autoplay=1 (가상 플레이어가 포즈를 따라 함, 가끔 틀림)
// ─────────────────────────────────────────────────────────────
import { FemtoClient, J } from '../_shared/femto-client.js';
import { Stage } from '../_shared/video-layer.js';
import { Player, pickBodies, trackPlayers } from '../_shared/players.js';
import { HandPointer } from '../_shared/hand-pointer.js';
import { Sound } from '../_shared/sound.js';
import { GameShell, settings } from '../_shared/game-shell.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const SIM = Math.max(0, Math.min(4, parseInt(params.get('sim') || '0', 10) || 0));
const AUTOPLAY = SIM && params.get('autoplay') === '1';
const MIRROR = true;

// ───────── 규칙 숫자 (어르신 기준으로 넉넉하게) ─────────
const RULE = {
  count: 12,              // 입간판 수 (모두 같은 수를 받음)
  firstTime: 8,           // 첫 입간판이 다가오는 데 걸리는 시간 (초)
  speedUp: 0.96,          // 입간판마다 걸리는 시간 × 이만큼 (조금씩 빨라짐)
  minTime: 5.5,           // 가장 빠를 때 (초)
  gap: 1.2,               // 입간판이 지나간 뒤 다음 입간판까지 (초)
  judgeFrom: 0.4,         // 입간판이 이만큼(0 멀리 → 1 도착) 온 뒤부터 포즈를 봄
  hold: 0.6,              // 포즈를 이만큼(초) 유지하면 통과
  holdLeg: 0.4,           //   발을 드는 포즈는 이만큼 (균형 잡기 힘드니 짧게)
  passPts: 10,            // 통과 점수
  bonusPts: 5,            // 정확도 보너스 최대
  armSide: 0.5, armSideOff: 0.4,   // 팔 옆으로: 손목이 몸 바깥쪽으로 팔 길이의 이만큼 나감 (해제는 Off, 흔들림 방지)
  armSideTop: 0.4,        //   손목이 어깨보다 몸통 길이의 이만큼 위까지는 "옆으로" (약 20cm, 그보다 높으면 "위로")
  legSide: 0.2, legSideOff: 0.14,  // 발 옆으로: 발목이 고관절보다 몸 바깥쪽으로 몸통 길이의 이만큼 나감 (약 10cm)
};
const PERSPECTIVE = 7;    // 멀리 있는 입간판이 작아 보이는 정도

// ───────── 포즈 (t: 팔다리별 목표. 없는 팔다리는 보지 않음) ─────────
//  easy: 처음에 나오는 쉬운 포즈
const POSES = {
  arm: [
    { name: '만세', say: '두 팔을 위로, 만세!', t: { RA: 'up', LA: 'up' }, easy: true },
    { name: '오른팔 위로', say: '오른팔을 위로 쭉!', t: { RA: 'up', LA: 'down' }, easy: true },
    { name: '왼팔 위로', say: '왼팔을 위로 쭉!', t: { RA: 'down', LA: 'up' }, easy: true },
    { name: '비행기', say: '두 팔을 옆으로 벌려서 비행기!', t: { RA: 'side', LA: 'side' }, easy: true },
    { name: '오른팔 옆으로', say: '오른팔을 옆으로 쭉!', t: { RA: 'side', LA: 'down' } },
    { name: '왼팔 옆으로', say: '왼팔을 옆으로 쭉!', t: { RA: 'down', LA: 'side' } },
    { name: '오른팔 위, 왼팔 옆', say: '오른팔은 위로, 왼팔은 옆으로!', t: { RA: 'up', LA: 'side' } },
    { name: '왼팔 위, 오른팔 옆', say: '왼팔은 위로, 오른팔은 옆으로!', t: { RA: 'side', LA: 'up' } },
  ],
  leg: [
    { name: '오른발 들기', say: '오른발을 살짝 들어요', t: { RL: 'up', LL: 'down' }, easy: true },
    { name: '왼발 들기', say: '왼발을 살짝 들어요', t: { RL: 'down', LL: 'up' }, easy: true },
    { name: '오른발 옆으로', say: '오른발을 옆으로 벌려요', t: { RL: 'side', LL: 'down' }, easy: true },
    { name: '왼발 옆으로', say: '왼발을 옆으로 벌려요', t: { RL: 'down', LL: 'side' }, easy: true },
    { name: '다리 벌리기', say: '두 발을 넓게 벌려요', t: { RL: 'side', LL: 'side' } },
  ],
  both: [
    { name: '별', say: '팔 다리를 쫙 벌려서 별 모양!', t: { RA: 'side', LA: 'side', RL: 'side', LL: 'side' } },
    { name: '큰 만세', say: '두 발을 넓게 벌리고 만세!', t: { RA: 'up', LA: 'up', RL: 'side', LL: 'side' } },
    { name: '학 (오른발)', say: '두 팔을 옆으로 벌리고 오른발을 들어요', t: { RA: 'side', LA: 'side', RL: 'up', LL: 'down' } },
    { name: '학 (왼발)', say: '두 팔을 옆으로 벌리고 왼발을 들어요', t: { RA: 'side', LA: 'side', RL: 'down', LL: 'up' } },
    { name: '만세 + 오른발', say: '만세 하고 오른발을 들어요', t: { RA: 'up', LA: 'up', RL: 'up', LL: 'down' } },
    { name: '만세 + 왼발', say: '만세 하고 왼발을 들어요', t: { RA: 'up', LA: 'up', RL: 'down', LL: 'up' } },
    { name: '오른쪽 쭉', say: '오른팔은 위로, 오른발은 옆으로!', t: { RA: 'up', LA: 'down', RL: 'side', LL: 'down' } },
    { name: '왼쪽 쭉', say: '왼팔은 위로, 왼발은 옆으로!', t: { RA: 'down', LA: 'up', RL: 'down', LL: 'side' } },
  ],
};
/** 입간판 순서: 팔만 → 다리만 → 팔+다리, 쉬운 것부터 점점 섞임 (-easy = 쉬운 포즈만) */
const ORDER = ['arm-easy', 'arm-easy', 'arm', 'leg-easy', 'leg-easy', 'arm', 'leg', 'both', 'arm', 'both', 'leg', 'both'];
const KIND = { arm: '💪 팔', leg: '🦵 다리', both: '💪🦵 팔 + 다리' };
const LIMBS = ['RA', 'LA', 'RL', 'LL'];
const isLeg = k => k === 'RL' || k === 'LL';

// ───────── 준비 ─────────
const client = new FemtoClient({ sim: SIM });   // 그림자뷰: 영상은 안 보이지만 사람 모양(마스크)이 영상과 함께 옴
const stage = new Stage($('stage'), client, { character: 'shadow' });
const sound = new Sound();
const pointer = new HandPointer({ client, mirror: MIRROR, onSelect: () => sound.tick() });
const shell = new GameShell({ name: '포즈 입간판', icon: '🪧', sim: SIM, onHome: () => { sound.stop(); setPhase('setup'); } });

// ───────── 상태 ─────────
let phase = 'setup';            // setup | ready | count | play | end | results
let phaseAt = 0;
let players = [];               // Player + { lane, score, passed, accs[], holdT, holdQ, legSide, flash }
let lanes = [];                 // 트랙: { player | null }
let game = null;
let sign = null;                // 지금 다가오는 입간판 { pose, kind, n, d, T, figs[], done: Map(lane → 'pass'|'miss'), live[], judged }
const particles = [], pops = [], rings = [];

function show(id, on) { $(id).classList.toggle('hidden', !on); }
function setPhase(p) {
  phase = p;
  phaseAt = performance.now() / 1000;
  show('setup', p === 'setup');
  show('results', p === 'results');
  show('hud', p === 'ready' || p === 'count' || p === 'play' || p === 'end');
  show('count', p === 'count');
  pointer.enabled = p === 'setup' || p === 'results';
  if (!pointer.enabled) pointer.hide();
  if (p === 'setup') { clearFx(); players = []; lanes = []; sign = null; }
}

$('start').onclick = startGame;
$('again').onclick = startGame;
addEventListener('keydown', e => { if (e.code === 'Escape' && phase !== 'setup') { sound.stop(); setPhase('setup'); } });

function startGame() {
  sound.unlock();
  players = [];
  lanes = Array.from({ length: settings.players }, () => ({ player: null }));
  clearFx();
  sign = null;
  game = { n: 0, nextT: RULE.firstTime, nextAt: 0, countShown: 0, used: new Set(), prev: null, legSaid: false };
  layout();
  joinPlayers();
  setPhase('ready');
  setMsg('🙋 내 앞의 트랙에 서 주세요');
  sound.say('화면 속 내 자리에 서 주세요. 다가오는 입간판과 똑같은 포즈를 하면 통과예요.', 0.92);
}

function clearFx() { particles.length = pops.length = rings.length = 0; }

function setMsg(t) { if ($('msg').textContent !== t) $('msg').textContent = t; }

// ───────── 참가자: 서 있는 자리에 가까운 빈 트랙 ─────────
function joinPlayers() {
  trackPlayers(players, client);
  const free = lanes.filter(l => !l.player).length;
  if (free <= 0) return;
  const taken = new Set(players.map(p => p.bodyId));
  const fresh = pickBodies({ bodies: new Map([...client.bodies].filter(([id]) => !taken.has(id))) }, free, MIRROR);
  // 빈 트랙 중 서 있는 자리에 가장 가까운 곳. 여러 명이 한꺼번에 들어오면 왼쪽 사람이 왼쪽 트랙 (순서 유지)
  const freeLanes = lanes.map((l, i) => (l.player ? -1 : i)).filter(i => i >= 0);
  let prevJ = -1;
  fresh.forEach((b, k) => {
    const scr = stage.toScreen(b, J.Pelvis);
    const want = scr ? Math.floor(((scr.x - L.X0) / L.TW) * lanes.length) : 0;
    let j = -1, best = Infinity;
    for (let q = prevJ + 1; q <= freeLanes.length - (fresh.length - k); q++)
      if (Math.abs(freeLanes[q] - want) < best) { best = Math.abs(freeLanes[q] - want); j = q; }
    if (j < 0) return;
    prevJ = j;
    const lane = freeLanes[j];
    const p = new Player(players.length, b, client);
    Object.assign(p, { lane, score: 0, passed: 0, accs: [], holdT: 0, holdQ: 0, legSide: { RL: false, LL: false }, armSide: { RA: false, LA: false }, flash: 0 });
    lanes[lane].player = p;
    players.push(p);
  });
}

// ───────── 무대 (CSS px) ─────────
// 원근: 도착 자리(가까운 면)의 점 (x, y)는 깊이 d 에서 소실점 (VX, HY) 쪽으로 s(d) 만큼 줄어듦
const fxCanvas = $('fx'), fg = fxCanvas.getContext('2d');
let L = { W: 1, H: 1, dpr: 1 };
function layout() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const r = fxCanvas.getBoundingClientRect();
  if (fxCanvas.width !== Math.round(r.width * dpr) || fxCanvas.height !== Math.round(r.height * dpr)) {
    fxCanvas.width = Math.round(r.width * dpr); fxCanvas.height = Math.round(r.height * dpr);
  }
  const W = r.width || 1, H = r.height || 1;
  const HY = H * 0.15, FY = H * 0.88;   // 하늘 끝(소실점 높이) · 바닥 (그 아래 = 이름표 띠)
  // 트랙 = 사람이 보이는 영상 영역 (그래야 서 있는 자리 = 내 트랙, 내 그림자 = 구멍 자리)
  const m = stage.map;
  const vx = m ? m.dx / m.dpr : 0, vw = m ? m.dw / m.dpr : W;
  const X0 = Math.max(vx, W * 0.03), X1 = Math.min(vx + vw, W * 0.97);
  L = { W, H, dpr, VX: (X0 + X1) / 2, HY, FY, WH: (FY - HY) * 0.95, TW: X1 - X0, X0 };
}
const scaleAt = d => 1 / (1 + PERSPECTIVE * (1 - d));
const proj = (x, y, d) => { const s = scaleAt(d); return [L.VX + (x - L.VX) * s, L.HY + (y - L.HY) * s]; };
const laneW = () => L.TW / Math.max(1, lanes.length);
const laneX = i => L.X0 + laneW() * (i + 0.5);                 // 트랙 가운데
const laneL = i => L.X0 + laneW() * i, laneR = i => L.X0 + laneW() * (i + 1);
const boardTop = () => L.FY - L.WH;                             // 도착 자리에서 입간판 꼭대기 y
const headerH = () => Math.min(L.WH * 0.11, laneW() * 0.16);    // 입간판 위쪽 이름 띠
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ───────── 팔다리 읽기 ─────────
/** 팔다리마다 지금 자세 { state: 'up'|'side'|'down', q: 0~1 확실한 정도 }. 몸이 안 보이면 null
 *  팔: pose.js 의 높이(rel)·바깥쪽(outward)으로 — 어깨 높이 근처에서 바깥쪽이면 옆으로, 그보다 높으면 위로
 *  발: pose.js 의 들기 + 이 게임의 옆으로 벌리기 (발목이 고관절보다 몸 바깥쪽) */
function readLimbs(p) {
  const b = p.body;
  if (!b) return null;
  const s = p.reader.read(b), out = {};
  for (const k of ['RA', 'LA']) {
    const a = s[k];
    const side = p.armSide[k] ? a.outward > RULE.armSideOff : a.outward > RULE.armSide;
    p.armSide[k] = side;
    if (side && a.rel < RULE.armSideTop && a.rel > -0.35) out[k] = { state: 'side', q: clamp(a.outward / 0.85, 0, 1) };
    else if (a.up) out[k] = { state: 'up', q: a.q };
    else out[k] = { state: 'down', q: 1 };
  }
  // 몸의 오른쪽 방향 (왼쪽 어깨 → 오른쪽 어깨)
  const sR = b.pos(J.ShoulderRight), sL = b.pos(J.ShoulderLeft);
  let rx = sR.x - sL.x, ry = sR.y - sL.y, rz = sR.z - sL.z;
  const rn = Math.hypot(rx, ry, rz) || 1; rx /= rn; ry /= rn; rz /= rn;
  for (const [k, hip, ankle, sgn] of [['RL', J.HipRight, J.AnkleRight, 1], ['LL', J.HipLeft, J.AnkleLeft, -1]]) {
    if (s[k].up) { out[k] = { state: 'up', q: s[k].q }; p.legSide[k] = false; continue; }
    const H = b.pos(hip), A = b.pos(ankle);
    const outward = sgn * ((A.x - H.x) * rx + (A.y - H.y) * ry + (A.z - H.z) * rz) / s.torso;
    const side = p.legSide[k] ? outward > RULE.legSideOff : outward > RULE.legSide;
    p.legSide[k] = side;
    out[k] = side ? { state: 'side', q: clamp(outward / 0.4, 0, 1) } : { state: 'down', q: 1 };
  }
  return out;
}

/** 포즈와 비교: 팔다리별 맞음(live), 다 맞았는지(ok), 정확도(q: 내림이 아닌 팔다리의 확실한 정도 평균) */
function compare(pose, limbs) {
  const live = {};
  let ok = true, sum = 0, n = 0;
  for (const k of LIMBS) {
    const want = pose.t[k];
    if (!want) continue;
    live[k] = !!limbs && limbs[k].state === want;
    if (!live[k]) ok = false;
    if (want !== 'down' && limbs) { sum += live[k] ? limbs[k].q : 0; n++; }
  }
  return { live, ok: ok && !!limbs, q: n ? sum / n : 1 };
}

// ───────── 입간판 ─────────
function pickPose() {
  const [cat, lv] = ORDER[game.n % ORDER.length].split('-');
  let pool = POSES[cat].filter(p => lv !== 'easy' || p.easy);
  const fresh = pool.filter(p => !game.used.has(p) && p !== game.prev);
  pool = fresh.length ? fresh : pool.filter(p => p !== game.prev);
  const pose = pool[Math.floor(Math.random() * pool.length)];
  game.used.add(pose); game.prev = pose;
  return { pose, kind: cat };
}

function spawnSign() {
  const T = Math.max(RULE.minTime, game.nextT);
  game.nextT = T * RULE.speedUp;
  const { pose, kind } = pickPose();
  sign = { pose, kind, n: ++game.n, d: 0, T, figs: lanes.map((_, i) => figTarget(i)), done: new Map(), live: lanes.map(() => ({})), judged: false };
  for (const p of players) { p.holdT = 0; p.holdQ = 0; }
  sfx.whoosh();
  const legUp = pose.t.RL === 'up' || pose.t.LL === 'up';
  sound.say(legUp && !game.legSaid ? `${pose.say} 천천히, 균형을 잡으면서요.` : pose.say, 0.95);
  if (legUp) game.legSaid = true;
  if (AUTOPLAY) simAct(pose);
}

/** 이 트랙의 구멍(사람 모양) 자리와 크기: 그 사람 그림자의 목·골반에 맞춤. 사람이 없으면 트랙 가운데 기본 크기
 *  f = { cx, py(골반 y), t(몸통 길이 px) } — 입간판 판 안에 다 들어가게 줄이고 옮김 */
function figTarget(i) {
  const b = lanes[i]?.player?.body;
  const neck = b && stage.toScreen(b, J.Neck), pel = b && stage.toScreen(b, J.Pelvis);
  let cx = laneX(i), py = L.FY - L.WH * 0.42, t = L.WH * 0.17;
  if (neck && pel && pel.y - neck.y > 10) { cx = pel.x; py = pel.y; t = pel.y - neck.y; }
  const top = boardTop() + headerH() + 6, bot = L.FY - 6;
  t = Math.min(t, (laneW() - 24) / (2 * FIG.halfW), (bot - top) / (FIG.up + FIG.down));
  return { cx: clamp(cx, laneL(i) + 12 + FIG.halfW * t, laneR(i) - 12 - FIG.halfW * t), py: clamp(py, top + FIG.up * t, bot - FIG.down * t), t };
}

function updateSign(dt, now) {
  if (!sign) {
    if (phase === 'play' && now >= game.nextAt) {
      if (game.n >= RULE.count) finish(); else spawnSign();
    }
    return;
  }
  sign.d += dt / sign.T;
  if (!sign.judged) {
    // 구멍은 그 사람 그림자를 따라감 (판정이 끝나기 전까지)
    sign.figs.forEach((f, i) => {
      const g = figTarget(i), k = Math.min(1, dt * 4);
      f.cx += (g.cx - f.cx) * k; f.py += (g.py - f.py) * k; f.t += (g.t - f.t) * k;
    });
    const need = sign.pose.t.RL === 'up' || sign.pose.t.LL === 'up' ? RULE.holdLeg : RULE.hold;
    for (const p of players) {
      const limbs = readLimbs(p);
      if (sign.done.has(p.lane)) continue;
      const c = compare(sign.pose, limbs);
      sign.live[p.lane] = c.live;
      if (sign.d >= RULE.judgeFrom && c.ok) {
        p.holdT += dt; p.holdQ = Math.max(p.holdQ, c.q);
        if (p.holdT >= need) pass(p, now);
      } else { p.holdT = Math.max(0, p.holdT - dt * 2); }
    }
    if (sign.d >= 1) judgeEnd(now);
  }
  if (sign.d > 1.15) { sign = null; game.nextAt = now + RULE.gap; }
}

/** 통과: 점수 = 통과 점수 + 정확도 보너스 */
const CHEERS = ['통과!', '좋아요!', '최고!', '멋져요!', '딱 맞아요!'];
function pass(p, now) {
  sign.done.set(p.lane, 'pass');
  const acc = clamp(p.holdQ, 0, 1), bonus = Math.round(acc * RULE.bonusPts), pts = RULE.passPts + bonus;
  p.score += pts; p.passed++; p.accs.push(acc);
  const f = sign.figs[p.lane], [x, y] = proj(f.cx, f.py - f.t * 0.5, sign.d);
  const cols = [p.color, '#ffffff', '#ffd43b', shade(p.color, 0.45)];
  for (let i = 0; i < 60; i++) {
    const a = Math.random() * Math.PI * 2, sp = 160 + Math.random() * 560;
    particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 240, r: 3 + Math.random() * 6,
      c: cols[i % cols.length], life: 0, max: 0.7 + Math.random() * 0.7,
      kind: i % 3 === 0 ? 'star' : i % 3 === 1 ? 'confetti' : 'dot', spin: (Math.random() - 0.5) * 14, a: Math.random() * 6 });
  }
  for (const [k, color] of [[0, p.color], [0.1, '#ffffff'], [0.2, '#ffd43b']])
    rings.push({ x, y, color, t0: now + k, r: f.t * scaleAt(sign.d) * 0.8, grow: 2.2, dur: 0.7 });
  pops.push({ x, y: y - f.t * 0.9, text: `+${pts} ${CHEERS[Math.floor(Math.random() * CHEERS.length)]}`, color: '#ffffff', glow: p.color, t0: now, big: 1.2, dur: 1.2 });
  if (bonus >= RULE.bonusPts) pops.push({ x, y: y - f.t * 0.2, text: '✨ 완벽해요!', color: '#ffd43b', glow: '#ff922b', t0: now + 0.2, big: 0.9, dur: 1.2 });
  sfx.pass(p.passed);
}

/** 입간판이 도착: 아직 못 한 사람은 "아쉬워요" (탈락 없음) */
function judgeEnd(now) {
  sign.judged = true;
  const missed = players.filter(p => !sign.done.has(p.lane));
  for (const p of missed) {
    sign.done.set(p.lane, 'miss');
    p.flash = now;
    const f = sign.figs[p.lane];
    pops.push({ x: f.cx, y: f.py - f.t * 1.4, text: '아쉬워요', color: '#ffc9c9', t0: now, big: 0.9, dur: 1.1 });
  }
  if (missed.length) sfx.miss();
  if (players.length && !missed.length && players.length > 1) sound.say('모두 통과!', 1.05);
  else if (sign.n === Math.ceil(RULE.count / 2)) sound.say('벌써 절반 왔어요! 조금씩 빨라져요', 1);
}

function finish() {
  setPhase('end');
  setMsg('🏁 모두 끝났어요!');
  sound.fanfare();
}

// ───────── 매 프레임 ─────────
let last = performance.now();
function frame(ms) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (ms - last) / 1000); last = ms;
  const now = ms / 1000;

  layout();
  stage.draw({ players: phase === 'setup' ? [] : players, mirror: MIRROR, others: phase === 'setup' || phase === 'ready', skeleton: settings.skeleton, background: paintScene });

  if (phase === 'ready' || phase === 'count') joinPlayers(); else if (phase !== 'setup') trackPlayers(players, client);

  if (phase === 'ready') updateReady(now);
  if (phase === 'count') updateCount(now);
  if (phase === 'play' || phase === 'end') updateSign(dt, now);
  if (phase === 'play') {
    $('signNo').innerHTML = `🪧 ${Math.max(1, game.n)} / ${RULE.count}<small>${sign ? esc(KIND[sign.kind]) : ''}</small>`;
    setMsg(sign ? `${sign.pose.name}` : '다음 입간판이 와요');
  }
  if (phase === 'end' && now - phaseAt > 2.4) showResults();

  step(dt);
  draw(now);
  pointer.update(dt);
  show('pointerHint', phase === 'results' && !pointer.visible && client.bodies.size > 0);
  if (phase === 'setup') updateSeen();
}
requestAnimationFrame(frame);

/** 자리 잡기: 한 명이라도 트랙에 들어오면 3·2·1 (그 사이에 들어온 사람도 함께) */
function updateReady() {
  const here = players.filter(p => p.present);
  $('signNo').textContent = here.length ? `🙋 ${here.length}명 준비됐어요` : '🙋 트랙 앞에 서 주세요';
  if (here.length) { setPhase('count'); setMsg('팔다리를 내리고 바르게 서 주세요'); }
}

function updateCount(now) {
  const k = now - phaseAt;
  $('signNo').textContent = `🙋 ${players.filter(p => p.present).length}명 함께해요`;
  if (k < 1.0) { $('count').textContent = '준비!'; return; }
  const n = 3 - Math.floor((k - 1.0) / 0.9);
  if (n > 0) {
    if (n !== game.countShown) { game.countShown = n; $('count').textContent = n; sound.tick(); }
    return;
  }
  sound.go();
  setPhase('play');
  game.nextAt = now + 0.3;
}

const avgAcc = p => (p.accs.length ? p.accs.reduce((a, b) => a + b, 0) / p.accs.length : 0);
const accPct = p => Math.round(avgAcc(p) * 100);
function showResults() {
  setPhase('results');
  const list = [...players].sort((a, b) => (b.score - a.score) || (accPct(b) - accPct(a)) || (a.index - b.index));
  const ahead = (q, p) => q.score > p.score || (q.score === p.score && accPct(q) > accPct(p));
  const rankOf = p => 1 + list.filter(q => ahead(q, p)).length;   // 점수·정확도가 같으면 공동 등수
  const top = list[0];
  const tie = list.filter(p => rankOf(p) === 1).length > 1;
  $('praise').textContent = !top ? '다음엔 함께 해요!' : top.score === 0 ? '입간판 모양을 잘 보고 따라 해 보세요! 💪'
    : list.length === 1 ? `🏆 ${top.score}점! 입간판 ${top.passed}장 통과`
    : tie ? `🏆 공동 1등! ${top.score}점` : `🏆 ${top.name}님이 ${top.score}점으로 1등!`;
  $('ranking').innerHTML = list.map(p => {
    const r = rankOf(p), medal = ['🥇', '🥈', '🥉'][r - 1] ?? `${r}등`;
    return `<div class="rk${r === 1 ? ' first' : ''}" style="--c:${p.color}"><span class="pos">${medal}</span><span class="nm">${esc(p.name)}</span>`
      + `<span class="cnt"><b>${p.score}</b>점</span><span class="etc">🪧 ${p.passed} / ${RULE.count}장 통과 · 정확도 ${accPct(p)}% · ${praiseOf(p, r)}</span></div>`;
  }).join('');
  if (top?.score) sound.say(list.length === 1 ? `${top.score}점! 잘하셨어요` : tie ? '공동 일등이에요!' : `${top.name}님이 1등이에요!`, 0.95);
}
const praiseOf = (p, r) => r === 1 ? '최고의 포즈! 👏' : p.passed >= RULE.count * 0.75 ? '거의 다 통과했어요! 👍' : p.passed >= RULE.count * 0.4 ? '잘 따라 했어요 😊' : '다음엔 더 잘할 수 있어요 💪';

function updateSeen() {
  const n = Math.min(client.bodies.size, settings.players), el = $('seen');
  const txt = client.connected === false && !SIM ? '⚠ 에이전트에 연결되지 않았어요 (run.bat 실행 확인)'
    : n ? `<b>${n}명</b> 준비됐어요! (트랙 ${settings.players}개 · 3·2·1 전까지 들어와도 돼요)` : `카메라 앞에 서 주세요 · 트랙 <b>${settings.players}개</b> (최대 ${settings.players}명)`;
  if (el.innerHTML !== txt) el.innerHTML = txt;
  el.classList.toggle('warn', !n);
  $('start').disabled = !n;
}

// ───────── 움직임 (효과) ─────────
function step(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life += dt; p.vy += 900 * dt; p.vx *= 0.985; p.x += p.vx * dt; p.y += p.vy * dt; if (p.spin) p.a += p.spin * dt;
    if (p.life > p.max) particles.splice(i, 1);
  }
}

// ───────── 그리기 ─────────
/** 그림자뷰 배경 (게임이 붙임): 낮 하늘 + 원근 트랙 (사람 그림자는 이 위에 그려짐) */
function paintScene(c, W, H) {
  c.save();
  c.setTransform(W / L.W, 0, 0, H / L.H, 0, 0);
  const sky = c.createLinearGradient(0, 0, 0, L.HY);
  sky.addColorStop(0, '#3b6fb0'); sky.addColorStop(1, '#a5c8e8');
  c.fillStyle = sky; c.fillRect(0, 0, L.W, L.HY + 1);
  const floor = c.createLinearGradient(0, L.HY, 0, L.H);
  floor.addColorStop(0, '#6d8f6a'); floor.addColorStop(1, '#3c5a42');
  c.fillStyle = floor; c.fillRect(0, L.HY, L.W, L.H - L.HY);
  // 트랙 (가까운 쪽 → 소실점)
  const n = Math.max(1, lanes.length || settings.players), w = L.TW / n;
  for (let i = 0; i < n; i++) {
    const x0 = L.X0 + w * i, x1 = x0 + w;
    const [ax, ay] = proj(x0, L.FY, 0), [bx, by] = proj(x1, L.FY, 0);
    c.fillStyle = i % 2 ? 'rgba(255,255,255,.06)' : 'rgba(255,255,255,.12)';
    c.beginPath(); c.moveTo(x0, L.FY); c.lineTo(x1, L.FY); c.lineTo(bx, by); c.lineTo(ax, ay); c.closePath(); c.fill();
    const col = lanes[i]?.player?.color;
    if (col) { c.fillStyle = col; c.globalAlpha = 0.35; c.fillRect(x0 + 4, L.FY, w - 8, L.H - L.FY); c.globalAlpha = 1; }
  }
  c.strokeStyle = 'rgba(255,255,255,.3)'; c.lineWidth = 2;
  for (let i = 0; i <= n; i++) {
    const x = L.X0 + w * i, [px, py] = proj(x, L.FY, 0);
    c.beginPath(); c.moveTo(x, L.FY); c.lineTo(px, py); c.stroke();
  }
  // 가로 줄무늬 (다가오는 느낌)
  c.strokeStyle = 'rgba(255,255,255,.08)';
  const t = sign ? sign.d * 4 % 1 : 0;
  for (let k = 0; k < 8; k++) {
    const d = (k + t) / 8;
    const [lx, ly] = proj(L.X0, L.FY, d), [rx] = proj(L.X0 + L.TW, L.FY, d);
    c.beginPath(); c.moveTo(lx, ly); c.lineTo(rx, ly); c.stroke();
  }
  c.restore();
}

function draw(now) {
  const c = fg;
  c.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
  c.clearRect(0, 0, L.W, L.H);
  if (phase === 'setup' || !lanes.length) return;

  if (sign) drawSign(c, sign, now);

  for (const p of particles) {
    c.globalAlpha = Math.max(0, 1 - p.life / p.max);
    c.fillStyle = p.c;
    if (p.kind === 'star') drawStar(c, p.x, p.y, p.r * 1.7, p.a);
    else if (p.kind === 'confetti') { c.save(); c.translate(p.x, p.y); c.rotate(p.a); c.fillRect(-p.r, -p.r * 0.45, p.r * 2, p.r * 0.9); c.restore(); }
    else { c.beginPath(); c.arc(p.x, p.y, p.r, 0, Math.PI * 2); c.fill(); }
  }
  c.globalAlpha = 1;
  for (let i = rings.length - 1; i >= 0; i--) {
    const r = rings[i], k = (now - r.t0) / (r.dur ?? 0.5);
    if (k >= 1) { rings.splice(i, 1); continue; }
    if (k < 0) continue;
    const e = 1 - (1 - k) ** 2;
    c.globalAlpha = 1 - k; c.strokeStyle = r.color; c.lineWidth = 9 * (1 - k) + 2;
    c.shadowColor = r.color; c.shadowBlur = 16;
    c.beginPath(); c.arc(r.x, r.y, r.r * (1 + (r.grow ?? 1.4) * e), 0, Math.PI * 2); c.stroke();
    c.shadowBlur = 0; c.globalAlpha = 1;
  }
  const unit = Math.max(26, Math.min(56, L.WH * 0.07));
  for (let i = pops.length - 1; i >= 0; i--) {
    const p = pops[i], k = (now - p.t0) / (p.dur ?? 0.9);
    if (k >= 1) { pops.splice(i, 1); continue; }
    if (k < 0) continue;
    // 톡 튀어나왔다가 살짝 줄며 위로 떠오름
    const pop = k < 0.12 ? 0.4 + (k / 0.12) * 0.85 : k < 0.22 ? 1.25 - (k - 0.12) / 0.1 * 0.25 : 1;
    const size = unit * p.big * pop;
    c.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
    c.font = `900 ${Math.round(size)}px "Malgun Gothic", sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    const y = p.y - 60 * k;
    c.lineWidth = size * 0.16; c.strokeStyle = '#0b0e13'; c.lineJoin = 'round'; c.strokeText(p.text, p.x, y);
    if (p.glow) { c.shadowColor = p.glow; c.shadowBlur = 22; }
    c.fillStyle = p.color; c.fillText(p.text, p.x, y);
    c.shadowBlur = 0; c.globalAlpha = 1;
  }
  lanes.forEach((ln, i) => drawLabel(c, i, ln.player, now));
}

/** 사람 모양 (몸통 길이 t = 1 기준, 골반 = (0, 0), y 아래). 거울처럼 오른팔·오른발 = 화면 오른쪽(+x)
 *  halfW·up·down: 모양이 차지하는 범위 (판 안에 넣을 때 씀) */
const FIG = { halfW: 1.85, up: 2.25, down: 1.8, limb: 0.34, body: 0.62, head: 0.34 };
const ARM_ANGLE = { down: 0.22, side: Math.PI / 2, up: 2.75 };   // 아래에서 잰 각도
function figureSegs(t, f) {
  const P = (x, y) => [f.cx + x * f.t, f.py + y * f.t];
  const segs = [{ k: 'body', w: FIG.body, pts: [P(0, -0.95), P(0, 0)] }, { k: 'body', w: FIG.limb, pts: [P(-0.42, -0.9), P(0.42, -0.9)] }];
  for (const [k, sg] of [['RA', 1], ['LA', -1]]) {
    const a = ARM_ANGLE[t[k] ?? 'down'], dx = Math.sin(a) * sg, dy = Math.cos(a);
    segs.push({ k, w: FIG.limb, pts: [P(0.42 * sg, -0.9), P(0.42 * sg + dx * 0.62, -0.9 + dy * 0.62), P(0.42 * sg + dx * 1.22, -0.9 + dy * 1.22)] });
  }
  for (const [k, sg] of [['RL', 1], ['LL', -1]]) {
    const st = t[k] ?? 'down', hx = 0.2 * sg;
    const pts = st === 'up' ? [P(hx, 0.05), P(hx + 0.42 * sg, 0.42), P(hx + 0.2 * sg, 0.98)]      // 무릎을 굽혀 들어 올림 (발이 높이 뜸)
      : st === 'side' ? [P(hx, 0.05), P(hx + Math.sin(0.42) * 0.8 * sg, 0.05 + Math.cos(0.42) * 0.8), P(hx + Math.sin(0.42) * 1.55 * sg, 0.05 + Math.cos(0.42) * 1.55)]
      : [P(hx, 0.05), P(hx + 0.03 * sg, 0.8), P(hx + 0.05 * sg, 1.58)];
    segs.push({ k, w: FIG.limb, pts });
  }
  return { segs, head: { x: f.cx, y: f.py - 1.42 * f.t, r: FIG.head * f.t } };
}

/** 입간판: 트랙마다 판 하나, 판에는 포즈 모양 구멍. 구멍 테두리 = 팔다리별 맞음(초록) / 아직(흰색) / 안 보는 팔다리(흐리게)
 *  따로 마련한 캔버스에 도착 자리 크기로 그린 뒤, 깊이 d 만큼 소실점 쪽으로 줄여서 얹음 */
const signCv = document.createElement('canvas'), sc = signCv.getContext('2d');
function drawSign(c, sg, now) {
  const d = sg.d, s = scaleAt(Math.min(d, 1.3));
  const alpha = d <= 1 ? 0.45 + 0.3 * d : Math.max(0, 0.75 - (d - 1) * 12);   // 지나간 입간판은 금방 사라짐 (화면을 가리지 않게)
  if (alpha <= 0) return;
  if (signCv.width !== fxCanvas.width || signCv.height !== fxCanvas.height) { signCv.width = fxCanvas.width; signCv.height = fxCanvas.height; }
  const g = sc;
  g.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
  g.clearRect(0, 0, L.W, L.H);
  const top = boardTop(), hh = headerH();
  lanes.forEach((ln, i) => {
    const p = ln.player, x0 = laneL(i) + 8, x1 = laneR(i) - 8, w = x1 - x0;
    const result = sg.done.get(i), live = sg.live[i] ?? {};
    g.save();
    g.globalAlpha = p ? 1 : 0.5;
    // 받침 다리 (판 아래 양쪽) + 판 + 나무 테두리
    g.fillStyle = '#6b4a2b';
    g.fillRect(x0 + w * 0.1, L.FY - 10, w * 0.08, 10); g.fillRect(x1 - w * 0.18, L.FY - 10, w * 0.08, 10);
    g.beginPath(); roundRectPath(g, x0, top, w, L.FY - 10 - top, 14);
    const pg = g.createLinearGradient(0, top, 0, L.FY);
    pg.addColorStop(0, '#fff6e0'); pg.addColorStop(1, '#f1d9a8');
    g.fillStyle = pg; g.fill();
    g.lineWidth = 8; g.strokeStyle = '#8a5a32'; g.stroke();
    // 이름 띠
    g.fillStyle = p?.color ?? '#868e96';
    g.beginPath(); roundRectPath(g, x0 + 10, top + 8, w - 20, hh - 8, 10); g.fill();
    g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `900 ${Math.round(Math.min(hh * 0.52, w * 0.11))}px "Malgun Gothic", sans-serif`;
    g.fillText(sg.pose.name, (x0 + x1) / 2, top + 4 + hh / 2, w - 34);
    // 구멍: 테두리를 먼저 굵게 그리고 → 안쪽을 지움 (남은 테두리가 구멍 둘레)
    const f = sg.figs[i], fig = figureSegs(sg.pose.t, f), bw = Math.max(4, f.t * 0.09);
    const colOf = k => result === 'pass' ? '#51cf66' : result === 'miss' ? '#ff8787'
      : k === 'body' ? '#ffffff' : !sg.pose.t[k] ? 'rgba(255,255,255,.45)' : live[k] ? '#51cf66' : '#ffffff';
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const seg of fig.segs) {
      g.strokeStyle = colOf(seg.k); g.lineWidth = seg.w * f.t + bw * 2;
      g.beginPath(); seg.pts.forEach((pt, q) => (q ? g.lineTo(...pt) : g.moveTo(...pt))); g.stroke();
    }
    g.fillStyle = colOf('body'); g.beginPath(); g.arc(fig.head.x, fig.head.y, fig.head.r + bw, 0, Math.PI * 2); g.fill();
    g.globalCompositeOperation = 'destination-out';
    for (const seg of fig.segs) {
      g.lineWidth = seg.w * f.t;
      g.beginPath(); seg.pts.forEach((pt, q) => (q ? g.lineTo(...pt) : g.moveTo(...pt))); g.stroke();
    }
    g.beginPath(); g.arc(fig.head.x, fig.head.y, fig.head.r, 0, Math.PI * 2); g.fill();
    g.globalCompositeOperation = 'source-over';
    // 통과하면 구멍이 초록으로 빛남 · 포즈 유지 중이면 머리 둘레에 차오르는 고리
    if (result === 'pass') {
      g.globalAlpha = 0.3; g.strokeStyle = '#51cf66';
      for (const seg of fig.segs) { g.lineWidth = seg.w * f.t; g.beginPath(); seg.pts.forEach((pt, q) => (q ? g.lineTo(...pt) : g.moveTo(...pt))); g.stroke(); }
      g.fillStyle = '#51cf66'; g.beginPath(); g.arc(fig.head.x, fig.head.y, fig.head.r, 0, Math.PI * 2); g.fill();
    } else if (!result && p?.holdT > 0) {
      const need = sg.pose.t.RL === 'up' || sg.pose.t.LL === 'up' ? RULE.holdLeg : RULE.hold;
      g.globalAlpha = 1; g.strokeStyle = '#2b8a3e'; g.lineWidth = bw * 1.6;
      g.beginPath(); g.arc(fig.head.x, fig.head.y, fig.head.r + bw * 2.2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, p.holdT / need)); g.stroke();
    }
    g.restore();
  });
  c.save();
  c.globalAlpha = alpha;
  c.transform(s, 0, 0, s, L.VX * (1 - s), L.HY * (1 - s));
  c.drawImage(signCv, 0, 0, L.W, L.H);
  c.restore();
}

/** 트랙 맨 앞(발밑) 이름표: 이름 · 점수 (실시간) */
function drawLabel(c, i, p, now) {
  const x = laneX(i), w = laneW() - 12, y = (L.FY + L.H) / 2;
  const fs = Math.round(Math.max(14, Math.min(32, w * 0.13, (L.H - L.FY) * 0.45)));
  c.save();
  c.textAlign = 'center'; c.textBaseline = 'middle';
  const flash = p && now - p.flash < 0.8 ? 1 - (now - p.flash) / 0.8 : 0;
  c.fillStyle = flash ? `rgba(255,120,120,${0.25 + 0.3 * flash})` : 'rgba(5,10,20,.6)';
  c.beginPath(); roundRectPath(c, x - w / 2, y - fs * 0.95, w, fs * 1.9, 12); c.fill();
  if (!p) {
    c.fillStyle = 'rgba(255,255,255,.4)'; c.font = `700 ${Math.round(fs * 0.75)}px "Malgun Gothic", sans-serif`;
    c.fillText('빈 자리', x, y, w - 10);
  } else {
    c.fillStyle = p.color; c.font = `800 ${Math.round(fs * 0.8)}px "Malgun Gothic", sans-serif`;
    c.fillText(p.name, x - w * 0.18, y, w * 0.55);
    c.fillStyle = '#fff'; c.font = `900 ${fs}px "Malgun Gothic", sans-serif`;
    c.fillText(`${p.score}점`, x + w * 0.25, y, w * 0.42);
  }
  c.restore();
}

function drawStar(c, x, y, r, a = 0) {
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const t = a - Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r;
    i ? c.lineTo(x + Math.cos(t) * rr, y + Math.sin(t) * rr) : c.moveTo(x + Math.cos(t) * rr, y + Math.sin(t) * rr);
  }
  c.closePath(); c.fill();
}

function roundRectPath(c, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}

function shade(color, amt) {
  const m = /^#?([0-9a-f]{6})$/i.exec(color);
  if (!m) return color;
  const n = parseInt(m[1], 16);
  const f = v => Math.max(0, Math.min(255, Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt)));
  return `rgb(${f(n >> 16)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`;
}

function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]); }

// ───────── 효과음 ─────────
const sfx = {
  noise: null,
  ac() {
    const ac = sound.ctx();
    if (!this.noise) {
      this.noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    return ac;
  },
  burst({ dur, type, f0, f1 = f0, q = 1, gain = 0.3 }) {
    try {
      const ac = this.ac(), t = ac.currentTime;
      const src = ac.createBufferSource(), flt = ac.createBiquadFilter(), g = ac.createGain();
      src.buffer = this.noise; flt.type = type; flt.Q.value = q;
      flt.frequency.setValueAtTime(f0, t); flt.frequency.exponentialRampToValueAtTime(f1, t + dur);
      g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      src.connect(flt).connect(g).connect(ac.destination); src.start(t); src.stop(t + dur + 0.02);
    } catch { /* 무시 */ }
  },
  whoosh() { this.burst({ dur: 0.6, type: 'bandpass', f0: 200, f1: 700, q: 1.2, gain: 0.07 }); },
  // 통과: 맑은 "띵" — 통과할수록 음이 조금씩 올라감
  pass(n) {
    const s = [523, 587, 659, 784, 880, 988, 1047], f = s[n % s.length];
    sound.tone([f, f * 1.25, f * 1.5, f * 2], 0.07, 'triangle', 0.14);
    this.burst({ dur: 0.35, type: 'highpass', f0: 5000, f1: 8000, gain: 0.05 });
  },
  miss() { sound.fail(); },   // 놀라지 않게 부드러운 소리
};

// ───────── 소리 허용 ─────────
function checkSound() { show('soundBlocked', sound.blocked()); }
$('soundBlocked').onclick = () => { sound.unlock(); checkSound(); };
addEventListener('pointerdown', () => { sound.unlock(); checkSound(); });
setTimeout(checkSound, 1500);

// ───────── 시험용 (카메라 없이) ─────────
/** ?sim=N&autoplay=1: 입간판이 나올 때 가상 플레이어에게 그 포즈를 지시 (실력에 따라 가끔 틀림).
 *  가상 플레이어는 발을 옆으로 벌리지 못하므로, 이 게임에서만 발목·발·무릎을 옆으로 옮겨서 흉내 냄 */
function simAct(pose) {
  const target = {}, prev = {};
  for (const k of LIMBS) if (pose.t[k]) target[k] = pose.t[k] === 'side' && isLeg(k) ? 'down' : pose.t[k];
  client.sim.actTarget(target, { prev });
  for (const s of client.sim.players) {
    const ok = s.last?.ok ?? true;
    s.spreadTimer && clearTimeout(s.spreadTimer);
    s.spreadTimer = setTimeout(() => {
      s.spread = { RL: ok && pose.t.RL === 'side' ? 1 : 0, LL: ok && pose.t.LL === 'side' ? 1 : 0 };
    }, (s.last?.delay ?? 0.5) * 1000);
  }
}
if (AUTOPLAY) {
  const base = client.sim.pose.bind(client.sim);
  client.sim.pose = (s, t) => {
    const r = base(s, t);
    s.spreadCur ??= { RL: 0, LL: 0 };
    for (const [k, joints, sg] of [['RL', [J.KneeRight, J.AnkleRight, J.FootRight], -1], ['LL', [J.KneeLeft, J.AnkleLeft, J.FootLeft], 1]]) {
      s.spreadCur[k] += ((s.spread?.[k] ?? 0) - s.spreadCur[k]) * 0.35;
      const dx = sg * 0.2 * s.scale * 1000 * s.spreadCur[k];   // 사람의 왼쪽 = 카메라 +x
      joints.forEach((j, q) => {
        r.j[j * 4] += dx * (q ? 1 : 0.5);
        r.p2[j * 2] = 600 * r.j[j * 4] / r.j[j * 4 + 2] + 640;
      });
    }
    return r;
  };
}
if (SIM) {
  window.__pose = () => ({ phase, n: game?.n ?? 0, sign: sign && { name: sign.pose.name, d: +sign.d.toFixed(2), done: [...sign.done], live: sign.live },
    players: players.map(p => [p.name, p.lane, p.score, p.passed, accPct(p), +p.holdT.toFixed(2)]) });
  window.__poseStart = () => startGame();
  window.__poseClient = client;   // 시험용: 가상 플레이어 조작
}
setPhase('setup');
