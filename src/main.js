import * as THREE from 'three';
import { buildMaterials } from './textures.js';
import { buildWorld } from './world.js';
import { PostFX } from './post.js';
import { Weapon } from './weapon.js';
import { Effects } from './effects.js';
import { AudioEngine } from './audio.js';
import { EnemyManager } from './enemies.js';
import { t as tr, qualityName, intentName } from './ui/zh.js';
import { AgentSession } from './net/agent-session.js';
import { AgentDriver } from './drivers/agent-driver.js';
import { createMatchState, MatchStatus, updateEntity } from './core/match-state.js';
import { DuelSession } from './duel/duel-session.js';
import { NetworkOpponent, LocalOpponent, AgentOpponent } from './duel/duel-driver.js';
import { Soldier } from './duel/soldier.js';

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const nextFrame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));

/* ---------------- DOM ---------------- */
const canvas = $('gl');
const dom = {
  hud: $('hud'), cross: $('cross'), hit: $('hit'), hint: $('hint'),
  hpnum: $('hpnum'), hpbar: $('hpbar'), armorbar: $('armorbar'), hpstate: $('hpstate'),
  ammonum: $('ammonum'), wname: $('wname'), firemode: $('firemode'),
  reloadbar: $('reloadbar'), reloadfill: $('reloadbar').firstElementChild,
  score: $('scoreval'), obj: $('objtext'), perf: $('perf'), feed: $('feed'),
  damage: $('damage'), lowhp: $('lowhp'), flash: $('flash'),
  boot: $('bootscreen'), pause: $('pausescreen'), over: $('deathscreen'),
  bootload: $('bootload'), deploy: $('deploybtn'), resume: $('resumebtn'),
  restart: $('restartbtn'), again: $('againbtn'),
  lobbybtn: $('lobbybtn'), lobbyendbtn: $('lobbyendbtn'),
  endkicker: $('endkicker'), endtitle: $('endtitle'), endmsg: $('endmsg'),
  endkills: $('endkills'), endscore: $('endscore'), endacc: $('endacc'),
  oppgrid: $('oppgrid'), oppnote: $('oppnote'),
  oppHud: $('oppHud'), oppSource: $('oppSource'), oppThink: $('oppThink'), oppLease: $('oppLease'),
  invite: $('invitescreen'), inviteEntry: $('inviteEntry'), invitePrompt: $('invitePrompt'),
  inviteSpectator: $('inviteSpectator'), inviteSeat: $('inviteSeat'), inviteExpire: $('inviteExpire'),
  inviteStatus: $('invitestatus'), inviteStart: $('inviteStart'), inviteBack: $('inviteBack'),
  copyEntry: $('copyEntry'), copyPrompt: $('copyPrompt'), copySpectator: $('copySpectator'),
  inviteTitle: $('inviteTitle'), inviteDesc: $('inviteDesc'), inviteSteps: $('inviteSteps'),
  inviteEntryLabel: $('inviteEntryLabel'), invitePromptCard: $('invitePromptCard'),
  invitePromptLabel: $('invitePromptLabel'),
  invitePrompt2: $('invitePrompt2'), invitePromptCard2: $('invitePromptCard2'),
  invitePromptLabel2: $('invitePromptLabel2'), copyPrompt2: $('copyPrompt2'),
  sourcePick: $('sourcePick'), autoPick: $('autoPick'),
  specHud: $('specHud'), specClock: $('specClock'), specStatus: $('specStatus'),
  specRedName: $('specRedName'), specRedHp: $('specRedHp'), specRedBar: $('specRedBar'), specRedLabel: $('specRedLabel'),
  specBlueName: $('specBlueName'), specBlueHp: $('specBlueHp'), specBlueBar: $('specBlueBar'), specBlueLabel: $('specBlueLabel'),
  specFeed: $('specFeed'), specExit: $('specExit'),
  specBanner: $('specBanner'), specBannerKicker: $('specBannerKicker'),
  specBannerTitle: $('specBannerTitle'), specBannerMsg: $('specBannerMsg'),
  duelBarWrap: $('duelBarWrap'), duelHpText: $('duelHpText'), duelOppHp: $('duelOppHp'),
  duelGuestBanner: $('duelGuestBanner')
};

/* ---------------- renderer ---------------- */
const renderer = new THREE.WebGLRenderer({
  canvas, antialias: false, alpha: false, stencil: false,
  powerPreference: 'high-performance', preserveDrawingBuffer: false
});
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.autoClear = false;
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(innerWidth, innerHeight, false);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(74, innerWidth / innerHeight, .06, 500);
camera.rotation.order = 'YXZ';
scene.add(camera);

const weaponScene = new THREE.Scene();
const weaponCamera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, .01, 12);
weaponScene.add(weaponCamera);

/* ---------------- globals ---------------- */
let assets, world, post, weapon, effects, audio, enemies;
let state = 'boot';
let quality = (() => {
  const q = new URLSearchParams(location.search).get('q');
  return ['low', 'high', 'ultra'].includes(q) ? q : 'high';
})();
let t = 0, last = performance.now(), acc = 0, fade = 1, targetFade = 1;
const FIXED_DT = 1 / 60, MAX_FRAME = .25, MAX_STEPS = 15;
let hitT = 0, damageT = 0, muzzleShake = 0;
let fpsAcc = 0, fpsFrames = 0, fpsVal = 60, drawCalls = 0;

const keys = Object.create(null);
// 指针锁是否真的拿到过：requestPointerLock 可能被拒绝（无手势/内嵌/无头），
// 不能在「从没锁上」时判定为暂停，否则 ESC 恢复会立刻被弹回暂停页。
let pointerLocked = false;
const mouse = { dx: 0, dy: 0, down: false, right: false };
const player = {
  pos: new THREE.Vector3(0, 0, 9.2),
  vel: new THREE.Vector3(),
  yaw: 0, pitch: -0.02, roll: 0,
  feetY: 0, vy: 0, grounded: true,
  crouch: 0, sprint: false, bob: 0, landing: 0,
  hp: 100, armor: 100, alive: true,
  ammo: 30, reserve: 120, magSize: 30,
  reloading: false, reloadT: 0, fireT: 0, ads: 0,
  shots: 0, hits: 0, kills: 0, score: 0,
  recoilPitch: 0, recoilYaw: 0
};
const raycaster = new THREE.Raycaster();
raycaster.far = 140;
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3();
const forward = new THREE.Vector3(), right = new THREE.Vector3();

/* ---------------- opponent / agent session (v2) ---------------- */
// 线上为「静态站 + 网关」同源单端口服务，默认走相对路径（同源）。
// 本地把两个服务分开跑时，用 ?gw=http://127.0.0.1:8124 显式指向独立网关。
const GATEWAY = (() => {
  const g = new URLSearchParams(location.search).get('gw');
  return g ? g.replace(/\/$/, '') : '';
})();
let opponentKind = 'engine';       // engine | agent | duel-human | duel-ai | auto-duel
// 邀请页建的房间：房主返回/回大厅时主动注销，别让空房间挂满 TTL
let openRoom = null;               // { kind:'match'|'duel', id, token }
let session = null, agentDriver = null, matchState = null, roomInfo = null;
let agentWaitT = 0, lastOutcome = null, agentSeat = 'blue';
const AGENT_DRONE_INDEX = 0;

/* ---------------- 1v1 对决（v3） ----------------
   房主在作战准备里选「双人对战 / AI 单挑」；客端通过 ?duel=&seat=&k= 入座。
   所有对决逻辑都在 duel.active 分支内，原清剿战路径保持逐行等价。
--------------------------------------------------- */
const duelParams = (() => {
  const q = new URLSearchParams(location.search);
  const id = q.get('duel');
  if (!id || !/^[A-Za-z0-9_]+$/.test(id)) return null;
  return {
    matchId: id,
    seat: q.get('seat') === 'blue' ? 'blue' : 'red',
    key: q.get('k') || ''
  };
})();
/* ---------------- AI 对 AI 观战（v4） ----------------
   ?spectate=<match_id> 直达公开观战（无凭证）；作战准备里先建房再观战。
   执局完全在服务端（AutoReferee 10Hz），浏览器只读 /g/{id}/json 渲染。
--------------------------------------------------- */
const spectateParams = (() => {
  const q = new URLSearchParams(location.search);
  const id = q.get('spectate');
  return id && /^[A-Za-z0-9_]+$/.test(id) ? id : null;
})();
const spec = {
  active: false, matchId: null, poll: null, view: null, finished: false,
  soldiers: null, lastEventTick: -1, sawFirstView: false,
  orbitYaw: .6, orbitPitch: .42, radius: 13, dragging: false, lastX: 0, lastY: 0,
  waitSince: 0
};
const autoSources = { red: null, blue: null };

const duel = {
  active: false, session: null, opponent: null, soldier: null, view: null,
  seat: 'red', room: null, source: 'human',
  selfHp: 100, lastSelfHp: 100, lastCursor: 0, lastFireAt: 0,
  finished: false, joinPoll: null
};

/* ---------------- boot ---------------- */
async function boot() {
  try {
    dom.bootload.textContent = tr('bootAtlas');
    await nextFrame();
    assets = buildMaterials(renderer);

    dom.bootload.textContent = tr('bootWorld');
    await nextFrame();
    world = buildWorld(renderer, scene, quality);
    weaponScene.environment = scene.environment;   // IBL for the viewmodel too
    renderer.info.autoReset = false;               // accumulate draws across the whole frame

    dom.bootload.textContent = tr('bootPost');
    await nextFrame();
    post = new PostFX(renderer, scene, camera, weaponScene, weaponCamera);
    post.sun.copy(world.sunPos);
    post.setQuality(quality);

    effects = new Effects(scene, assets);
    weapon = new Weapon(assets.M, weaponScene, weaponCamera);
    audio = new AudioEngine();
    enemies = new EnemyManager(scene, effects, audio, assets.M, world.spawns, {
      onKill: (k, total) => {
        player.kills = k;
        addFeed(tr('feedHostile', { k, total }));
        if (k >= total) setTimeout(() => endGame(true), 900);
      },
      onPlayerHit: dmg => hurt(dmg)
    });
    enemies.reset();
    enemies.active = false;

    applyProjection();
    buildCompass();
    session = new AgentSession(GATEWAY, { onError: () => {} });
    bindOpponentUI();
    if (spectateParams) {
      // 观战直达：公开链接 ?spectate=<id>，无凭证，跳过对手选择
      dom.oppgrid.style.display = 'none';
      dom.oppnote.textContent = tr('specKicker');
      dom.bootload.textContent = tr('specKicker');
      dom.deploy.textContent = tr('autoDuelWatch');
      dom.deploy.disabled = false;
      dom.deploy.onclick = () => { audio.ui(); beginSpectate(spectateParams); };
    } else if (duelParams) {
      // 客端：不走对手选择，直接以蓝方席位加入既有对局
      dom.oppgrid.style.display = 'none';
      dom.oppnote.textContent = tr('duelGuestRole');
      dom.bootload.textContent = tr('duelGuestBanner');
      dom.deploy.textContent = tr('duelJoinBtn');
      dom.deploy.disabled = false;
      dom.deploy.onclick = () => { audio.ui(); joinDuelAsGuest(); };
      dom.duelGuestBanner.classList.add('on');
    } else {
      dom.bootload.textContent = tr('bootReady');
      dom.deploy.disabled = false;
      dom.deploy.textContent = tr('deploy');
      dom.deploy.onclick = () => { audio.ui(); onDeployClick(); };
    }
    requestAnimationFrame(loop);
  } catch (err) {
    console.error(err);
    dom.bootload.innerHTML = tr('bootFailed') + '<br><span style="color:#d64b3c">' +
      String(err && err.message || err) + '</span>';
  }
}

function applyProjection() {
  const h = renderer.getDrawingBufferSize(new THREE.Vector2()).y;
  effects.setProjection(h, camera.fov);
  const d = assets.dot;
  d.colorSpace = THREE.SRGBColorSpace;
}

function buildCompass() {
  const c = $('compass');
  for (let i = 0; i < 13; i++) {
    const d = document.createElement('div'); d.className = 'tick';
    d.style.left = (i / 12 * 100) + '%';
    d.style.height = (i % 3 === 0 ? 9 : 5) + 'px';
    c.appendChild(d);
  }
}

/* ---------------- 对手选择 / 邀请凭证 ---------------- */
const OPP_NAME = {
  engine: 'opponentEngine', agent: 'opponentAgent',
  'duel-human': 'duelHuman', 'duel-ai': 'duelAI', 'auto-duel': 'opponentSpectate'
};
const OPP_NOTE = {
  engine: 'noteEngine', agent: 'noteAgent',
  'duel-human': 'noteDuelHuman', 'duel-ai': 'noteDuelAI', 'auto-duel': 'noteSpectate'
};

function bindOpponentUI() {
  dom.oppgrid.querySelectorAll('.opt').forEach(card => {
    card.onclick = () => {
      audio.ui();
      const k = card.dataset.opp;
      opponentKind = k;
      dom.oppgrid.querySelectorAll('.opt').forEach(x => x.classList.toggle('sel', x === card));
      dom.oppnote.textContent = tr('pickerSelected', {
        name: tr(OPP_NAME[k] || 'opponentEngine'),
        note: tr(OPP_NOTE[k] || 'noteEngine')
      });
    };
  });

  // 「AI 单挑」的对手来源：外部 Agent / 内置算法，二者都是真正对等的 1v1 席位
  dom.sourcePick.querySelectorAll('[data-src]').forEach(el => {
    el.onclick = () => {
      audio.ui();
      duel.source = el.dataset.src;
      dom.sourcePick.querySelectorAll('[data-src]').forEach(x => x.classList.toggle('sel', x === el));
      prepareDuelAI(duel.source);
    };
  });

  const copy = (btn, getText) => {
    const orig = btn.textContent;
    btn.onclick = async () => {
      audio.ui();
      try {
        await navigator.clipboard.writeText(getText());
        btn.textContent = tr('copied');
      } catch (_) {
        btn.textContent = tr('copyFailed');
        const el = dom.invitePrompt;
        if (getText() === el.value) { el.focus(); el.select(); }
      }
      setTimeout(() => { btn.textContent = orig; }, 1600);
    };
  };
  copy(dom.copyEntry, () => dom.inviteEntry.textContent);
  copy(dom.copyPrompt, () => dom.invitePrompt.value);
  copy(dom.copySpectator, () => dom.inviteSpectator.textContent);
  copy(dom.copyPrompt2, () => dom.invitePrompt2.value);

  // 「AI 对 AI」：红蓝双方各选来源；两边都选定后自动建房
  dom.autoPick.querySelectorAll('[data-seat]').forEach(el => {
    el.onclick = () => {
      audio.ui();
      autoSources[el.dataset.seat] = el.dataset.src;
      el.parentElement.querySelectorAll('.opl').forEach(x => x.classList.toggle('sel', x === el));
      if (autoSources.red && autoSources.blue) createAutoDuel();
    };
  });

  dom.specExit.onclick = () => { audio.ui(); exitSpectate(); };

  dom.inviteBack.onclick = () => {
    audio.ui(); stopJoinPoll(); stopDuelPoll(); closeOpenRoom();
    duel.pendingStart = null;
    dom.invite.classList.remove('on'); dom.boot.classList.add('on');
  };
  dom.inviteStart.onclick = () => {
    audio.ui(); stopJoinPoll(); stopDuelPoll();
    openRoom = null;   // 房间即刻投入使用，不再注销
    dom.invite.classList.remove('on');
    if (typeof duel.pendingStart === 'function') {
      const fn = duel.pendingStart; duel.pendingStart = null; fn();
    } else deploy(true);
  };
}

async function onDeployClick() {
  if (opponentKind === 'engine') { deploy(true); return; }
  if (opponentKind === 'duel-human') { await prepareDuelHuman(); return; }
  if (opponentKind === 'duel-ai') { showDuelSourcePicker(); return; }
  if (opponentKind === 'auto-duel') { prepareAutoDuel(); return; }
  await prepareInvite();
}

let joinPoll = null;
function stopJoinPoll() { if (joinPoll) { clearInterval(joinPoll); joinPoll = null; } }

async function prepareInvite() {
  dom.deploy.disabled = true;
  const online = await session.ping();
  if (!online) {
    fallbackToEngine(tr('inviteGatewayOff') + (GATEWAY ? '（' + GATEWAY + '）' : ''));
    return;
  }
  try {
    const room = await session.createRoom({
      mode: 'elimination',
      seats: [
        { seat: 'player', kind: 'human', team: 'red', name: '我' },
        { seat: agentSeat, kind: 'agent', team: 'blue', name: '来访 Agent', droneIndex: AGENT_DRONE_INDEX }
      ],
      colliders: world.colliders,
      totalToKill: 6
    });
    roomInfo = room;
    openRoom = { kind: 'match', id: room.match_id, token: room.close_token };
    const e = room.entries[agentSeat];
    dom.inviteEntry.textContent = e.entry_url;
    dom.invitePrompt.value = e.prompt;
    dom.inviteSpectator.textContent = room.spectator_url;
    dom.inviteSeat.textContent = `${tr('seatLabel')} ${agentSeat}`;
    dom.inviteExpire.textContent = `${tr('expiresLabel')} ${new Date(room.expires_at).toLocaleTimeString('zh-CN')}`;
    dom.inviteStatus.textContent = tr('inviteWaiting');

    matchState = createMatchState({
      matchId: room.match_id, mode: 'elimination',
      seats: [
        { seat: 'player', kind: 'human', team: 'red', name: '我' },
        { seat: agentSeat, kind: 'agent', team: 'blue', name: '来访 Agent' }
      ],
      colliders: world.colliders, totalToKill: 6
    });
    agentDriver = new AgentDriver(agentSeat, room.lease_ms);
    enemies.detachDrivers();
    enemies.attachDriver(AGENT_DRONE_INDEX, agentDriver);

    dom.boot.classList.remove('on');
    dom.invite.classList.add('on');
    joinPoll = setInterval(async () => {
      try {
        const st = await session.status();
        if (st.joined?.includes(agentSeat)) {
          dom.inviteStatus.textContent = tr('inviteJoined') + ' · ' + tr('inviteStart');
          addFeed(`<b>${tr('inviteJoined')}</b>`);
          stopJoinPoll();
        }
      } catch (_) {}
    }, 1000);   // 入座反馈要够快：低帧率环境下定时器还会被拖慢
  } catch (err) {
    fallbackToEngine('接入服务异常：' + err.message + '；已回退为内置算法。');
    return;
  }
  dom.deploy.disabled = false;
}

function fallbackToEngine(reason) {
  opponentKind = 'engine';
  agentDriver = null; matchState = null; roomInfo = null;
  enemies.detachDrivers();
  dom.oppgrid.querySelectorAll('.opt').forEach(x => x.classList.toggle('sel', x.dataset.opp === 'engine'));
  dom.oppnote.textContent = reason;
  dom.deploy.disabled = false;
  deploy(true);
}

/* ---------------- 1v1 对决流程 ---------------- */

/** 注销仍在等待的邀请房间（已开打的房间不动）。 */
function closeOpenRoom() {
  if (!openRoom) return;
  const r = openRoom; openRoom = null;
  const url = r.kind === 'duel'
    ? `${GATEWAY}/api/duel/${r.id}/close`
    : `${GATEWAY}/api/matches/${r.id}/close`;
  const body = r.kind === 'duel' ? { host_key: r.token } : { close_token: r.token };
  try {
    fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(4000)
    }).catch(() => {});
  } catch (_) {}
}

function stopDuelPoll() {
  if (duel.joinPoll) { clearInterval(duel.joinPoll); duel.joinPoll = null; }
}

function configureInvitePage(cfg) {
  dom.inviteTitle.textContent = cfg.title;
  dom.inviteDesc.textContent = cfg.desc;
  const spans = (cfg.steps || []).map(s => {
    const el = document.createElement('span');
    el.className = 'step'; el.textContent = s;
    return el;
  });
  dom.inviteSteps.replaceChildren(...spans);
  dom.inviteEntryLabel.textContent = cfg.entryLabel;
  dom.inviteEntry.textContent = cfg.entry;
  dom.invitePrompt.value = cfg.prompt || '';
  dom.invitePromptCard.style.display = cfg.showPrompt ? '' : 'none';
  dom.inviteSpectator.textContent = cfg.watch;
  dom.inviteSeat.textContent = `${tr('seatLabel')} ${cfg.seat}`;
  dom.inviteExpire.textContent = `${tr('expiresLabel')} ${cfg.expire}`;
  dom.inviteStatus.textContent = cfg.status;
  dom.sourcePick.classList.remove('on');
  dom.autoPick.classList.remove('on');
  dom.invitePromptCard2.style.display = 'none';
  dom.inviteStart.textContent = tr('inviteStart');
  dom.inviteStart.disabled = false;
  dom.boot.classList.remove('on');
  dom.invite.classList.add('on');
}

const fmtExpire = ts => new Date(ts).toLocaleTimeString('zh-CN');

/** 真人对真人：生成客端入口；网关离线时如实降级为本地 1v1，不假装联机成功。 */
async function prepareDuelHuman() {
  dom.deploy.disabled = true;
  const ds = new DuelSession(GATEWAY);
  if (!await ds.ping()) {
    dom.deploy.disabled = false;
    dom.oppnote.textContent = tr('inviteGatewayOff') + ' · 已切换为「AI 单挑 / 内置算法」';
    beginDuelWith(new LocalOpponent());
    return;
  }
  try {
    const room = await ds.createRoom({ guest_kind: 'human', host_name: '我', guest_name: '朋友' });
    duel.session = ds; duel.room = room; duel.seat = 'red';
    openRoom = { kind: 'duel', id: room.match_id, token: room.host_key };
    configureInvitePage({
      title: tr('duelInviteTitle'), desc: tr('duelInviteDesc'),
      steps: ['1 复制客端入口', '2 发给朋友，对方点开加入', '3 双方入座后开始部署'],
      entryLabel: tr('duelGuestEntry'), entry: room.guest_entry_url,
      prompt: '', showPrompt: false,
      watch: room.spectator_url,
      seat: 'red（你）', expire: fmtExpire(room.expires_at),
      status: tr('duelWaiting')
    });
    dom.copyEntry.textContent = tr('duelCopyGuest');
    duel.pendingStart = () => beginDuelWith(
      new NetworkOpponent(ds, { name: '真人对手', kind: 'human' }));
    stopDuelPoll();
    duel.joinPoll = setInterval(async () => {
      try {
        const st = await fetch(`${GATEWAY}/api/duel/${room.match_id}/state`).then(r => r.json());
        if (st.seats?.blue?.joined) {
          dom.inviteStatus.textContent = tr('duelGuestReady');
          stopDuelPoll();
        }
      } catch (_) {}
    }, 1200);
  } catch (err) {
    dom.oppnote.textContent = '接入服务异常：' + err.message;
  }
  dom.deploy.disabled = false;
}

/** 「AI 单挑」：先让玩家选对手来源，再走对应准备流程。 */
function showDuelSourcePicker() {
  configureInvitePage({
    title: tr('duelSourceTitle'), desc: tr('duelAIDesc'),
    steps: ['1 选择对手来源', '2 外部 Agent 只需复制提示词（入口已内嵌）', '3 点「开始部署」'],
    entryLabel: '专属入口', entry: '选择上方来源后生成…',
    prompt: '', showPrompt: false, watch: '—',
    seat: 'blue（对手）', expire: '—',
    status: '请先在上方选择对手来源'
  });
  dom.sourcePick.classList.add('on');
  dom.sourcePick.querySelectorAll('[data-src]').forEach(x => x.classList.remove('sel'));
  dom.copyEntry.textContent = tr('copyEntry');
  duel.pendingStart = null;
}

async function prepareDuelAI(src) {
  if (src === 'engine') {
    configureInvitePage({
      title: tr('duelSourceTitle'), desc: tr('duelSourceEngineDesc'),
      steps: ['1 已选择内置算法', '2 无需联网，无需邀请', '3 点「开始部署」直接开打'],
      entryLabel: '对手来源', entry: tr('duelSourceEngine') + ' · ' + tr('duelLocal'),
      prompt: '', showPrompt: false, watch: '本地模拟，无观战页',
      seat: 'blue（对手）', expire: '—',
      status: '已选内置算法 · 点「开始部署」即可开打（离线可玩）'
    });
    dom.sourcePick.classList.add('on');
    dom.sourcePick.querySelectorAll('[data-src]').forEach(x => x.classList.toggle('sel', x.dataset.src === 'engine'));
    dom.copyEntry.textContent = tr('copyEntry');
    duel.pendingStart = () => beginDuelWith(new LocalOpponent());
    return;
  }

  // 外部 Agent：复用已验证 38 项的纯 GET 意图通道，但这次是真正对等的 1v1 席位
  dom.deploy.disabled = true;
  const as = new AgentSession(GATEWAY, { onError: () => {} });
  if (!await as.ping()) {
    dom.deploy.disabled = false;
    dom.inviteStatus.textContent = tr('inviteGatewayOff') + ' · 已可改用内置算法';
    return;
  }
  try {
    const room = await as.createRoom({
      mode: 'duel',
      seats: [
        { seat: 'player', kind: 'human', team: 'red', name: '我' },
        { seat: 'blue', kind: 'agent', team: 'blue', name: 'AI 对手' }
      ],
      colliders: world.colliders, totalToKill: 1,
      mode_cn: '1v1 对决',
      rules_cn: '这是 1v1 对决：你与红方各有独立血条，先把对方打到 0 血者获胜。你只能提交语义意图，命中与血量由裁定端结算；意图动作租约 1.5 秒，到期自动固守。'
    });
    openRoom = { kind: 'match', id: room.match_id, token: room.close_token };
    const e = room.entries.blue;
    configureInvitePage({
      title: tr('inviteTitle'), desc: tr('duelSourceAgentDesc'),
      steps: ['1 复制提示词（入口已内嵌）', '2 整段发给对方 Agent', '3 等它入座后开始部署'],
      entryLabel: '专属入口 · 仅蓝方可见', entry: e.entry_url,
      prompt: e.prompt, showPrompt: true,
      watch: room.spectator_url,
      seat: 'blue', expire: fmtExpire(room.expires_at),
      status: tr('inviteWaiting')
    });
    dom.sourcePick.classList.add('on');
    dom.sourcePick.querySelectorAll('[data-src]').forEach(x => x.classList.toggle('sel', x.dataset.src === 'agent'));
    dom.copyEntry.textContent = tr('copyEntry');
    duel.pendingStart = () => beginDuelWith(new AgentOpponent({
      session: as, room, colliders: world.colliders, name: '外部 Agent'
    }));
    stopDuelPoll();
    duel.joinPoll = setInterval(async () => {
      try {
        const st = await as.status();
        if (st.joined?.includes('blue')) {
          dom.inviteStatus.textContent = tr('inviteJoined') + ' · ' + tr('inviteStart');
          stopDuelPoll();
        }
      } catch (_) {}
    }, 1500);
  } catch (err) {
    dom.inviteStatus.textContent = '接入服务异常：' + err.message;
  }
  dom.deploy.disabled = false;
}

function beginDuelWith(opponent) {
  stopDuelPoll();
  duel.active = true;
  duel.opponent = opponent;
  duel.view = null; duel.finished = false;
  duel.selfHp = 100; duel.lastSelfHp = 100;
  duel.lastCursor = 0; duel.lastFireAt = t;
  duel.pendingStart = null;
  // 清剿战的会话/驱动不参与对决，避免两套状态机同时写 HUD 与快照
  matchState = null; agentDriver = null;
  enemies.detachDrivers();
  if (duel.soldier) duel.soldier.dispose();
  duel.soldier = new Soldier(scene, assets.M, {
    team: duel.seat === 'blue' ? 'red' : 'blue',
    name: opponent.name || '对手'
  });
  // 初始就摆到对方大致方位，避免第一帧从错误位置插值飘过来
  duel.soldier.snap(0, duel.seat === 'blue' ? 9.2 : -7.6, 0);
  dom.duelBarWrap.classList.add('on');
  dom.invite.classList.remove('on');
  // 外部 Agent 席位需要立刻把 LIVE 同步给网关，否则第一条意图会被 409 拒
  try { duel.opponent?.start?.(); } catch (_) {}
  deploy(true);
}

/** 客端：入口链接带 match_id / seat / key，验证凭证后直接入座。 */
async function joinDuelAsGuest() {
  // 席位链接失效（过期/被改/对局已结束）时，必须把大厅还回来：
  // 否则玩家只剩一个点不动的「加入对决」，只能刷新页面才能换玩法。
  const fail = msg => {
    backToBoot();
    dom.oppnote.textContent = tr('duelJoinFailed') + (msg ? '：' + msg : '');
  };
  if (!duelParams?.key) { fail('链接缺少席位凭证'); return; }
  dom.deploy.disabled = true;
  const ds = new DuelSession(GATEWAY);
  if (!await ds.ping()) { fail(tr('inviteGatewayOff')); return; }
  ds.attach(duelParams.matchId, duelParams.seat, duelParams.key);
  try {
    const v = await ds.pose({ x: 0, z: -8.4, y: 1.7, yaw: 0, firing: false });
    if (!v?.ok) throw new Error(v?.error || '席位凭证未被接受');
    duel.session = ds; duel.seat = duelParams.seat;
    dom.deploy.disabled = false;
    beginDuelWith(new NetworkOpponent(ds, {
      name: duelParams.seat === 'blue' ? '红方' : '蓝方', kind: 'human'
    }));
  } catch (e) {
    fail(e.message);
  }
}

/* ---------------- AI 对 AI 观战流程 ---------------- */

/** 作战准备入口：展示双来源选择，选定后自动建房。 */
function prepareAutoDuel() {
  autoSources.red = null; autoSources.blue = null;
  configureInvitePage({
    title: tr('autoDuelTitle'), desc: tr('autoDuelDesc'),
    steps: [tr('autoDuelStepPick'), tr('autoDuelStepSend'), tr('autoDuelStepWatch')],
    entryLabel: tr('autoDuelEntryLabel'), entry: '选择双方来源后生成…',
    prompt: '', showPrompt: false, watch: '—',
    seat: '观战者', expire: '—', status: tr('autoDuelPickFirst')
  });
  dom.autoPick.classList.add('on');
  dom.autoPick.querySelectorAll('.opl').forEach(x => x.classList.remove('sel'));
  dom.inviteStart.textContent = tr('autoDuelWatch');
  dom.inviteStart.disabled = true;
  duel.pendingStart = null;
}

/** 双方来源齐备 → 服务端建房，回填提示词与观战链接。 */
async function createAutoDuel() {
  dom.inviteStart.disabled = true;
  dom.inviteStatus.textContent = tr('autoDuelCreating');
  try {
    const r = await fetch(`${GATEWAY}/api/auto-duel`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        red_kind: autoSources.red, blue_kind: autoSources.blue,
        red_name: autoSources.red === 'agent' ? '红方 Agent' : '红方算法',
        blue_name: autoSources.blue === 'agent' ? '蓝方 Agent' : '蓝方算法',
        colliders: world.colliders, duration_sec: 90
      })
    }).then(x => x.json());
    if (!r.ok) throw new Error(r.error || '创建失败');
    openRoom = { kind: 'match', id: r.match_id, token: r.close_token };
    const eR = r.entries?.red, eB = r.entries?.blue;
    dom.inviteEntryLabel.textContent = eR ? tr('autoDuelEntryLabel') : '红方来源';
    dom.inviteEntry.textContent = eR ? eR.entry_url : tr('autoDuelEngineNote');
    dom.invitePromptCard.style.display = eR ? '' : 'none';
    if (eR) {
      dom.invitePrompt.value = eR.prompt;
      dom.invitePromptLabel.textContent = tr('autoDuelPromptLabel');
    }
    dom.invitePromptCard2.style.display = eB ? '' : 'none';
    if (eB) dom.invitePrompt2.value = eB.prompt;
    dom.inviteSpectator.textContent = r.spectator_url;
    dom.inviteSeat.textContent = '观战者 · 公开链接';
    dom.inviteExpire.textContent = `${tr('expiresLabel')} ${fmtExpire(r.expires_at)}`;
    dom.inviteStatus.textContent = (eR || eB) ? tr('autoDuelWaitingAgent') : tr('autoDuelCreated');
    dom.inviteStart.disabled = false;
    duel.pendingStart = () => beginSpectate(r.match_id);
  } catch (err) {
    dom.inviteStatus.textContent = tr('autoDuelGatewayOff') + '：' + err.message;
  }
}

/** 进入 3D 观战：双 Soldier + 环绕相机 + 600ms 只读轮询。 */
function beginSpectate(matchId) {
  stopDuelPoll(); stopJoinPoll();
  duel.active = false; matchState = null; agentDriver = null;
  enemies.detachDrivers(); enemies.active = false; enemies.clear();
  if (duel.soldier) { duel.soldier.dispose(); duel.soldier = null; }
  spec.active = true; spec.matchId = matchId;
  spec.finished = false; spec.view = null;
  spec.lastEventTick = -1; spec.sawFirstView = false;
  spec.orbitYaw = .6; spec.orbitPitch = .42; spec.radius = 13; spec.waitSince = 0;
  spec.soldiers = {
    red: new Soldier(scene, assets.M, { team: 'red', name: '红方' }),
    blue: new Soldier(scene, assets.M, { team: 'blue', name: '蓝方' })
  };
  // 出生点与执局器一致（红 0,9.2 / 蓝 2.4,-7.6），首帧不飘
  spec.soldiers.red.snap(0, 9.2, .14);
  spec.soldiers.blue.snap(2.4, -7.6, Math.PI + .14);
  dom.invite.classList.remove('on');
  dom.boot.classList.remove('on');
  dom.hud.classList.remove('on');
  dom.duelBarWrap.classList.remove('on');
  dom.duelGuestBanner.classList.remove('on');
  dom.specBanner.classList.remove('on');
  dom.specFeed.innerHTML = '';
  dom.specExit.textContent = tr('specExit');
  dom.specHud.classList.add('on');
  state = 'spectate';
  startSpectatePoll();
}

function startSpectatePoll() {
  stopSpectatePoll();
  spec.pollFails = 0; spec.lastPollError = null;
  spec.poll = setInterval(async () => {
    try {
      const r = await fetch(`${GATEWAY}/g/${spec.matchId}/json`,
        { signal: AbortSignal.timeout(4000) });
      const v = await r.json().catch(() => null);
      if (r.ok && v && v.ok) {
        spec.view = v; spec.pollFails = 0; spec.lastPollError = null;
        return;
      }
      spec.pollFails++;
      spec.lastPollError = (v && v.error) || ('HTTP ' + r.status);
    } catch (e) {
      spec.pollFails++;
      spec.lastPollError = '网络异常';
    }
    // 连续失败说明对局不存在或已过期：明说原因并可返回大厅
    if (spec.pollFails >= 3) spectateFailed();
  }, 600);
}

/** 观战无法继续时收尾：中文说明 + 返回大厅。 */
function spectateFailed() {
  stopSpectatePoll();
  if (spec.finished) return;
  spec.finished = true;
  dom.specBannerKicker.textContent = tr('specBannerKicker');
  dom.specBannerTitle.textContent = tr('spectateFailedTitle');
  dom.specBannerTitle.style.color = '#d64b3c';
  dom.specBannerMsg.textContent = tr('spectateFailedMsg', { reason: spec.lastPollError || '' });
  const hint = document.getElementById('specHint');
  if (hint) hint.textContent = '';
  dom.specBanner.classList.add('on');
  dom.specExit.textContent = tr('lobbyBack');
}
function stopSpectatePoll() { if (spec.poll) { clearInterval(spec.poll); spec.poll = null; } }

function addSpecFeed(html) {
  const e = document.createElement('div'); e.className = 'fe'; e.innerHTML = html;
  dom.specFeed.prepend(e);
  setTimeout(() => e.remove(), 3800);
  while (dom.specFeed.children.length > 6) dom.specFeed.lastChild.remove();
}

/** 每帧：环绕相机 + 士兵插值 + 事件回放 + HUD。 */
function updateSpectate(dt) {
  if (!spec.dragging) spec.orbitYaw += dt * .12;
  const mid = tmpV.set(0, 0, 0);
  let n = 0;
  for (const sol of Object.values(spec.soldiers || {})) { mid.add(sol.group.position); n++; }
  if (n) mid.multiplyScalar(1 / n);
  mid.y = 1.4;   // 看向胸口高度
  const pitch = clamp(spec.orbitPitch, .12, 1.2), r = spec.radius;
  camera.position.set(
    mid.x + Math.sin(spec.orbitYaw) * Math.cos(pitch) * r,
    mid.y + Math.sin(pitch) * r,
    mid.z + Math.cos(spec.orbitYaw) * Math.cos(pitch) * r
  );
  camera.lookAt(mid);
  camera.fov = 62; camera.updateProjectionMatrix();
  weapon.root.visible = false;

  const v = spec.view;
  if (!v) return;

  for (const seat of ['red', 'blue']) {
    const sv = v.seats?.[seat], sol = spec.soldiers?.[seat];
    if (!sv || !sol) continue;
    if (sv.pos) sol.setPose(sv.pos[0], sv.pos[1], sv.yaw);
    sol.setHp(sv.hp);
    if (sv.alive === false) sol.die();
    sol.update(dt, t);
  }

  // 首个视图只对齐事件水位，不回放历史枪口焰
  if (!spec.sawFirstView) {
    spec.sawFirstView = true;
    spec.lastEventTick = Math.max(-1, ...(v.events || []).map(e => e.tick));
  } else {
    for (const e of v.events || []) {
      if (e.tick <= spec.lastEventTick) continue;
      if (e.type === 'fire') {
        const sol = spec.soldiers?.[e.by];
        if (sol?.alive) {
          effects.burst(sol.muzzlePos(), new THREE.Vector3(0, 1, 0),
            new THREE.Color(1, .55, .2), 8, 2.4, .03, .25, 0);
          audio.enemyShot();
        }
      } else if (e.type === 'hit') {
        addSpecFeed(tr('specFeedHit', {
          who: v.seats?.[e.by]?.name || e.by,
          target: v.seats?.[e.at]?.name || e.at,
          dmg: Math.round(e.damage || 0)
        }));
      }
    }
    spec.lastEventTick = Math.max(spec.lastEventTick, ...(v.events || []).map(e => e.tick), v.tick);
  }

  updateSpecHUD(v);
  if (!spec.finished && v.status === 'resolved') endSpectate(v);
}

function updateSpecHUD(v) {
  const left = Math.max(0, (v.duration_sec || 0) - (v.clock_sec || 0));
  setText(dom.specClock, `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
  // 等待入座可能很久：超过 30 秒就明说还要等多久，并提示可退出
  if (v.status === 'waiting') {
    if (!spec.waitSince) spec.waitSince = Date.now();
    const waited = Math.round((Date.now() - spec.waitSince) / 1000);
    setText(dom.specStatus, waited >= 30 ? tr('specWaitingHint', { s: waited }) : tr('specStatusWaiting'));
  } else {
    spec.waitSince = 0;
    setText(dom.specStatus, v.status === 'live' ? tr('specStatusLive') : tr('specStatusResolved'));
  }
  for (const seat of ['red', 'blue']) {
    const sv = v.seats?.[seat];
    if (!sv) continue;
    const pre = seat === 'red' ? 'specRed' : 'specBlue';
    setText(dom[pre + 'Name'], sv.name || seat);
    setText(dom[pre + 'Hp'], String(Math.max(0, sv.hp ?? 100)));
    dom[pre + 'Bar'].style.width = Math.max(0, sv.hp ?? 100) + '%';
    setText(dom[pre + 'Label'], sv.label || (sv.joined ? '已入座' : '等待入座'));
  }
}

function endSpectate(v) {
  spec.finished = true;
  stopSpectatePoll();
  const w = v.winner;
  dom.specBannerKicker.textContent = tr('specBannerKicker');
  dom.specBannerTitle.textContent = w === 'red' ? tr('specWinRed')
    : w === 'blue' ? tr('specWinBlue') : tr('specWinDraw');
  dom.specBannerTitle.style.color = w === 'red' ? '#d6503c' : w === 'blue' ? '#7fb3c8' : '#e8e9e6';
  dom.specBannerMsg.textContent = w === 'red' ? tr('specBannerMsgRed')
    : w === 'blue' ? tr('specBannerMsgBlue')
    : (v.resolved_reason || tr('specBannerMsgDraw'));
  dom.specBanner.classList.add('on');
  dom.specExit.textContent = tr('specBack');
}

function exitSpectate() {
  stopSpectatePoll();
  spec.active = false; spec.finished = false; spec.view = null; spec.matchId = null;
  if (spec.soldiers) { for (const sol of Object.values(spec.soldiers)) sol.dispose(); spec.soldiers = null; }
  dom.specHud.classList.remove('on');
  dom.specBanner.classList.remove('on');
  backToBoot();
}

/** 每帧同步：三种对手源产出同一个 view，主循环完全不区分对面是谁。 */
function updateDuel(dt) {
  const self = {
    x: camera.position.x, z: camera.position.z, y: camera.position.y,
    yaw: player.yaw, firing: !!mouse.down
  };
  const v = duel.opponent?.tick(dt, self);
  if (v) duel.view = v;
  const view = duel.view;
  if (!view) return;

  if (duel.soldier) {
    if (view.opponent?.pose)
      duel.soldier.setPose(view.opponent.pose.x, view.opponent.pose.z, view.opponent.pose.yaw);
    duel.soldier.setHp(view.opponent?.hp ?? 100);
    if (view.opponent?.alive === false) duel.soldier.die();
    duel.soldier.update(dt, t);
  }

  // 自身血量以裁定端为准；只在下降时触发受击反馈，绝不二次扣血
  const hp = view.self?.hp ?? 100;
  player.hp = hp;
  if (hp < duel.lastSelfHp) duelDamage(duel.lastSelfHp - hp);
  duel.lastSelfHp = hp;
  duel.selfHp = hp;

  for (const e of view.events || []) {
    if (e.type === 'opponent_fire' && duel.soldier?.alive) {
      const from = duel.soldier.muzzlePos();
      effects.burst(from, new THREE.Vector3(0, 1, 0),
        new THREE.Color(1, .55, .2), 8, 2.4, .03, .25, 0);
      audio.enemyShot();
    }
  }

  if (!duel.finished) {
    if (view.self?.alive === false) endDuel(false);
    else if (view.status === 'resolved') endDuel(view.winner === duel.seat);
  }
}

function duelDamage(d) {
  damageT = .85;
  audio.hurt();
  addFeed(tr('feedDuelIncoming', { dmg: Math.round(d) }));
  player.armor = Math.max(0, player.armor - d * .45);
}

function endDuel(win) {
  duel.finished = true;
  try { duel.opponent?.finish?.(win); } catch (_) {}
  endGame(win);
}

/**
 * 返回大厅：把渲染态、网络态与大厅 UI 全部复位。
 * 任何模式（清剿战 / 双人对战 / AI 单挑 / AI 对 AI 观战）都必须能走回这里，
 * 否则玩家只能刷新页面才能换玩法。
 */
function backToBoot() {
  state = 'boot';
  closeOpenRoom();
  duel.active = false; duel.finished = false; duel.pendingStart = null;
  duel.seat = 'red'; duel.view = null; duel.selfHp = 100; duel.lastSelfHp = 100;
  stopDuelPoll(); stopJoinPoll(); stopSpectatePoll();

  if (spec.soldiers) { for (const sol of Object.values(spec.soldiers)) sol.dispose(); spec.soldiers = null; }
  spec.active = false; spec.finished = false; spec.view = null; spec.matchId = null;
  if (duel.soldier) { duel.soldier.dispose(); duel.soldier = null; }
  try { duel.opponent?.dispose?.(); } catch (_) {}
  duel.opponent = null; duel.session = null;

  // 清剿战的会话与驱动同样断开，避免旧房间继续写 HUD/快照
  matchState = null; agentDriver = null; roomInfo = null;
  enemies.detachDrivers();
  enemies.clear();
  enemies.active = false;
  dom.feed.innerHTML = '';

  dom.duelBarWrap.classList.remove('on');
  dom.duelGuestBanner.classList.remove('on');
  dom.specHud.classList.remove('on'); dom.specBanner.classList.remove('on');
  dom.oppHud.classList.remove('on'); dom.oppHud.classList.remove('warn');
  dom.over.classList.remove('on'); dom.pause.classList.remove('on');
  dom.invite.classList.remove('on');
  dom.hud.classList.remove('on'); dom.boot.classList.add('on');
  dom.cross.style.opacity = '0';

  // 大厅复原：对手卡重新可见，部署按钮回到「选卡 → 开打」的默认流程
  dom.oppgrid.style.display = '';
  dom.oppgrid.querySelectorAll('.opt').forEach(x =>
    x.classList.toggle('sel', x.dataset.opp === opponentKind));
  dom.oppnote.textContent = tr('pickerSelected', {
    name: tr(OPP_NAME[opponentKind] || 'opponentEngine'),
    note: tr(OPP_NOTE[opponentKind] || 'noteEngine')
  });
  dom.deploy.disabled = false;
  dom.deploy.textContent = tr('deploy');
  dom.deploy.onclick = () => { audio.ui(); onDeployClick(); };

  // 丢掉 ?duel / ?spectate：刷新后不会再落回客端或观战视角
  if (/[?&](duel|spectate)=/.test(location.search)) {
    const q = new URLSearchParams(location.search);
    q.delete('duel'); q.delete('seat'); q.delete('k'); q.delete('spectate');
    const qs = q.toString();
    history.replaceState(null, '', location.pathname + (qs ? '?' + qs : ''));
  }
  targetFade = 1;
}

/* 对局状态同步：把渲染侧的真相写进可序列化 MatchState，供网关生成快照 */
function syncMatchState(dt) {
  if (!matchState) return;
  matchState.tick++;
  matchState.clockSec += dt;
  updateEntity(matchState, 'player', {
    pos: { x: camera.position.x, z: camera.position.z },
    yaw: player.yaw, hp: player.hp, ammo: player.ammo,
    alive: player.alive, kills: player.kills
  });
  const d = enemies.drones.find(x => x.index === AGENT_DRONE_INDEX);
  if (d) updateEntity(matchState, agentSeat, {
    pos: { x: d.group.position.x, z: d.group.position.z },
    hp: Math.max(0, d.hp), alive: !d.dead, kills: 0
  });
}

function applyIntents(list) {
  if (!agentDriver || !list?.length) return;
  for (const it of list) {
    if (it.seat !== agentSeat) continue;
    const r = agentDriver.accept(it.intent, it.seq);
    lastOutcome = r.ok
      ? `意图已执行：${it.intent.op}${it.intent.arg ? '(' + it.intent.arg + ')' : ''}`
      : `意图被拒绝：${r.reason}`;
    if (r.ok && !r.duplicate) addFeed(tr('feedIntent', { op: intentName(it.intent.op) }));
  }
}

function updateOpponentHUD() {
  if (!agentDriver) { dom.oppHud.classList.remove('on'); return; }
  dom.oppHud.classList.add('on');
  setText(dom.oppSource, agentDriver.sourceTag);
  const st = enemies.driverStatus(AGENT_DRONE_INDEX);
  setText(dom.oppThink, !session.online ? tr('inviteGatewayOff') : (st?.label || '等待意图'));
  const secs = (agentDriver.remaining() / 1000).toFixed(1);
  setText(dom.oppLease, agentDriver.expired
    ? tr('inviteDisconnected')
    : tr('inviteLease', { s: secs }));
  dom.oppHud.classList.toggle('warn', !session.online || agentDriver.expired);
}

/* ---------------- state ---------------- */
// Pointer lock can legitimately fail (embedded frames, headless, permission denial).
// Swallow both the sync DOMException and the rejected promise so the game keeps running.
function lockPointer() {
  try {
    const p = canvas.requestPointerLock?.();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch (_) {}
}

function deploy(restart = false) {
  audio.init(); audio.resume();
  if (restart) {
    Object.assign(player, {
      pos: new THREE.Vector3(0, 0, 9.2), vel: new THREE.Vector3(),
      yaw: 0, pitch: -0.02, roll: 0, feetY: 0, vy: 0, grounded: true,
      crouch: 0, sprint: false, bob: 0, landing: 0,
      hp: 100, armor: 100, alive: true,
      ammo: 30, reserve: 120, reloading: false, reloadT: 0, fireT: 0, ads: 0,
      shots: 0, hits: 0, kills: 0, score: 0, recoilPitch: 0, recoilYaw: 0
    });
    // 1v1 对决：两个席位出生在对角并互相对向，避免开局贴脸重叠
    if (duel.active && duel.seat === 'blue') {
      player.pos.set(2.4, 0, -7.6);
      player.yaw = Math.PI;
    }
    if (duel.active) enemies.clear(); else enemies.reset();
    dom.feed.innerHTML = '';
    targetFade = 1;
  }
  enemies.active = !duel.active;
  state = 'playing';
  dom.boot.classList.remove('on');
  dom.pause.classList.remove('on');
  dom.over.classList.remove('on');
  dom.invite.classList.remove('on');
  dom.hud.classList.add('on');
  dom.cross.style.opacity = '1';
  if (matchState) {
    matchState.status = MatchStatus.LIVE;
    lastOutcome = '对局已开始，等待对方提交意图';
    session.push(matchState, lastOutcome).catch(() => {});
  }
  lockPointer();
}

function pauseGame() {
  if (state !== 'playing') return;
  state = 'paused';
  mouse.down = false; mouse.right = false;
  dom.pause.classList.add('on');
  dom.cross.style.opacity = '0';
  // 联机对决没法重开同一局（对手在另一台机器上），只保留「继续 / 返回大厅」
  dom.restart.style.display = duel.active ? 'none' : '';
  dom.lobbybtn.textContent = tr('lobbyBack');
  document.exitPointerLock?.();
}

function resumeGame() {
  if (state !== 'paused') return;
  state = 'playing';
  dom.pause.classList.remove('on');
  dom.cross.style.opacity = '1';
  lockPointer();
}

function endGame(win) {
  if (state === 'over') return;
  state = 'over';
  enemies.active = false;
  mouse.down = false; mouse.right = false;
  document.exitPointerLock?.();
  targetFade = .35;
  dom.hud.classList.remove('on');
  dom.cross.style.opacity = '0';
  const D = duel.active;
  dom.endkicker.textContent = tr(D ? (win ? 'duelWinKicker' : 'duelLoseKicker') : (win ? 'endWinKicker' : 'endLoseKicker'));
  dom.endtitle.textContent = tr(D ? (win ? 'duelWinTitle' : 'duelLoseTitle') : (win ? 'endWinTitle' : 'endLoseTitle'));
  dom.endtitle.style.color = win ? '#e0a458' : '#d64b3c';
  dom.endmsg.textContent = tr(D ? (win ? 'duelWinMsg' : 'duelLoseMsg') : (win ? 'endWinMsg' : 'endLoseMsg'));
  dom.again.textContent = D ? tr('duelBackBtn') : tr('redeploy');
  // 对决的 againbtn 自己就回大厅；清剿战另给一个显式「返回大厅」
  dom.lobbyendbtn.style.display = D ? 'none' : '';
  dom.lobbyendbtn.textContent = tr('lobbyBack');
  if (matchState) {
    matchState.status = MatchStatus.RESOLVED;
    matchState.resolvedReason = win ? '任务完成' : '玩家阵亡';
    session.finish(matchState, '对局结束，请进入赛后交流').catch(() => {});
  }
  dom.endkills.textContent = player.kills;
  dom.endscore.textContent = String(player.score).padStart(6, '0');
  dom.endacc.textContent = (player.shots ? Math.round(player.hits / player.shots * 100) : 0) + '%';
  dom.over.classList.add('on');
}

function addFeed(html) {
  const e = document.createElement('div'); e.className = 'fe'; e.innerHTML = html;
  dom.feed.prepend(e);
  setTimeout(() => e.remove(), 3800);
}

/* ---------------- input ---------------- */
addEventListener('keydown', e => {
  keys[e.code] = true;
  if (['Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ControlLeft', 'ShiftLeft'].includes(e.code)) e.preventDefault();
  if (e.code === 'KeyR' && state === 'playing') startReload();
  if (e.code === 'Escape') {
    if (state === 'playing') pauseGame();
    else if (state === 'paused') resumeGame();   // ESC 来回切换，不必非点按钮
    else if (state === 'spectate') exitSpectate();
  }
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouse.down = false; mouse.right = false; });

canvas.addEventListener('mousedown', e => {
  if (state !== 'playing') return;
  if (e.button === 0) mouse.down = true;
  if (e.button === 2) mouse.right = true;
  audio.resume();
});
addEventListener('mouseup', e => {
  if (e.button === 0) mouse.down = false;
  if (e.button === 2) mouse.right = false;
});
addEventListener('contextmenu', e => e.preventDefault());

/* 观战相机输入：不锁指针，拖动即旋转，滚轮缩放 */
canvas.addEventListener('mousedown', e => {
  if (state !== 'spectate') return;
  if (e.button === 0) { spec.dragging = true; spec.lastX = e.clientX; spec.lastY = e.clientY; }
});
addEventListener('mousemove', e => {
  if (state !== 'spectate' || !spec.dragging) return;
  spec.orbitYaw -= (e.clientX - spec.lastX) * .006;
  spec.orbitPitch = clamp(spec.orbitPitch + (e.clientY - spec.lastY) * .004, .12, 1.2);
  spec.lastX = e.clientX; spec.lastY = e.clientY;
});
addEventListener('mouseup', e => { if (e.button === 0) spec.dragging = false; });
addEventListener('wheel', e => {
  if (state !== 'spectate') return;
  spec.radius = clamp(spec.radius + e.deltaY * .01, 6, 24);
}, { passive: true });
addEventListener('mousemove', e => {
  if (state !== 'playing' || document.pointerLockElement !== canvas) return;
  const s = .00205;
  mouse.dx += e.movementX; mouse.dy += e.movementY;
  player.yaw -= e.movementX * s;
  player.pitch = clamp(player.pitch - e.movementY * s, -1.48, 1.48);
});
document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  const lost = pointerLocked && !locked;
  pointerLocked = locked;
  if (lost && state === 'playing') pauseGame();
});

dom.resume.onclick = () => { audio?.ui?.(); resumeGame(); };
dom.restart.onclick = () => { audio?.ui?.(); if (duel.active) backToBoot(); else deploy(true); };
dom.again.onclick = () => { audio?.ui?.(); if (duel.active) backToBoot(); else deploy(true); };
dom.lobbybtn.onclick = () => { audio?.ui?.(); backToBoot(); };
dom.lobbyendbtn.onclick = () => { audio?.ui?.(); backToBoot(); };
document.querySelectorAll('[data-q]').forEach(b => b.onclick = () => {
  audio?.ui?.(); setQuality(b.dataset.q);
});

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  weaponCamera.aspect = innerWidth / innerHeight; weaponCamera.updateProjectionMatrix();
  if (post) post.resize();
  if (effects) applyProjection();
});

function setQuality(q) {
  quality = q;
  const dpr = Math.min(window.devicePixelRatio || 1, q === 'ultra' ? 2 : q === 'low' ? 1 : 1.5);
  renderer.setPixelRatio(dpr);
  renderer.setSize(innerWidth, innerHeight, false);
  if (post) { post.setQuality(q); }
  if (world) world.setShadowQuality(q);
  if (effects) applyProjection();
  document.querySelectorAll('[data-q]').forEach(b => b.classList.toggle('sel', b.dataset.q === q));
}

/* ---------------- combat ---------------- */
function startReload() {
  if (player.reloading || player.ammo >= player.magSize || player.reserve <= 0) return;
  player.reloading = true; player.reloadT = 0;
  weapon.startReload();
  audio.reload(0);
  dom.reloadbar.style.display = 'block';
}

function muzzleWorld() {
  return camera.localToWorld(new THREE.Vector3(.15, -.07, -.98));
}

function shoot() {
  camera.updateMatrixWorld(true);
  player.fireT = .0706;
  player.ammo--; player.shots++;
  weapon.fire();
  audio.gunshot();
  muzzleShake = Math.min(1, muzzleShake + .55);
  // 让对手那边看到「有人在开火」；节流避免 850 发/分打爆事件通道
  if (duel.active && t - duel.lastFireAt > .22) {
    duel.lastFireAt = t;
    duel.opponent?.reportFire?.();
  }

  // recoil climb (player compensates with the mouse)
  player.recoilPitch += .0105 + Math.random() * .004;
  player.recoilYaw += (Math.random() - .5) * .010;
  player.pitch = clamp(player.pitch + .0065, -1.48, 1.48);

  const ads = player.ads;
  const moving = Math.min(1, player.vel.length() / 5);
  const spread = (0.0075 - ads * 0.0062) + moving * .0045 + (1 - player.crouch) * 0;
  const dir = new THREE.Vector3(
    (Math.random() - .5) * spread,
    (Math.random() - .5) * spread,
    -1
  ).applyQuaternion(camera.quaternion).normalize();

  const origin = camera.getWorldPosition(new THREE.Vector3());
  raycaster.set(origin, dir);
  const targets = world.hitMeshes.concat(enemies.hitMeshes);
  if (duel.active && duel.soldier?.alive) targets.push(...duel.soldier.hitMeshes);
  const hits = raycaster.intersectObjects(targets, false);
  const h = hits.find(o => o.object.userData.drone === undefined || !o.object.userData.drone.dead) || hits[0];
  const end = h ? h.point : origin.clone().addScaledVector(dir, 70);
  effects.tracer(muzzleWorld(), end);

  const mw = muzzleWorld();
  effects.muzzleSmoke(mw, dir);

  if (h) {
    const obj = h.object;
    const n = h.face ? h.face.normal.clone().transformDirection(obj.matrixWorld) : new THREE.Vector3(0, 1, 0);
    if (duel.active && obj.userData.soldier) {
      // 命中对等对手：只上报「我打中了」，血量由裁定端结算
      const dmg = obj.userData.head ? 100 : 34;
      duel.opponent?.reportHit?.(dmg);
      duel.soldier.hitFlash();
      player.hits++;
      player.score += 15;
      showHitmarker(false);
      audio.hitConfirm(false);
      addFeed(tr('feedDuelHit', { dmg }));
      effects.impact(h.point, n, 'metal');
      audio.impact(true);
    } else if (obj.userData.drone) {
      const res = enemies.hit(obj, h.point, n);
      if (res) {
        player.hits++;
        player.score += res.kill ? (res.head ? 450 : 300) : 15;
        showHitmarker(!!res.kill);
        audio.hitConfirm(!!res.kill);
        if (res.head) addFeed(tr('feedHeadshot'));
      }
    } else {
      const surf = obj.material?.userData?.surf || 'concrete';
      effects.impact(h.point, n, surf);
      audio.impact(surf === 'metal' || surf === 'wood');
      player.hits += 0; // world hits don't count towards accuracy
    }
  }

  if (player.ammo <= 0) setTimeout(() => { if (state === 'playing') startReload(); }, 180);
}

function showHitmarker(kill) {
  hitT = .18;
  dom.hit.classList.toggle('kill', kill);
  dom.hit.style.opacity = '1';
}

function hurt(dmg) {
  if (!player.alive) return;
  let d = dmg;
  if (player.armor > 0) {
    const absorbed = Math.min(player.armor, d * .45);
    player.armor -= absorbed; d -= absorbed;
  }
  player.hp = Math.max(0, player.hp - d);
  damageT = .85;
  audio.hurt();
  if (player.hp <= 0) { player.alive = false; setTimeout(() => endGame(false), 650); }
}

/* ---------------- collision ---------------- */
function resolveXZ(px, pz, feetY) {
  const R = .34, H = 1.74;
  for (const c of world.colliders) {
    if (feetY > c.max.y - .04 || feetY + H < c.min.y + .04) continue;
    const cx = clamp(px, c.min.x, c.max.x), cz = clamp(pz, c.min.z, c.max.z);
    const dx = px - cx, dz = pz - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 < R * R) {
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2), push = R - d;
        px += dx / d * push; pz += dz / d * push;
      } else {
        const l = px - c.min.x, r = c.max.x - px, b = pz - c.min.z, u = c.max.z - pz;
        const m = Math.min(l, r, b, u);
        if (m === l) px = c.min.x - R; else if (m === r) px = c.max.x + R;
        else if (m === b) pz = c.min.z - R; else pz = c.max.z + R;
      }
    }
  }
  return [clamp(px, -12.4, 12.4), clamp(pz, -12.4, 12.4)];
}

let stepAcc = 0;
function updatePlayer(dt) {
  const crouching = !!keys.ControlLeft || !!keys.ControlRight;
  player.crouch += ((crouching ? 1 : 0) - player.crouch) * Math.min(1, dt * 12);
  player.sprint = (!!keys.ShiftLeft || !!keys.ShiftRight) && !crouching && player.ads < .4;
  player.ads += ((mouse.right && !player.reloading && player.alive ? 1 : 0) - player.ads) * Math.min(1, dt * 14);

  forward.set(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  right.set(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
  const ix = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  const iz = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  tmpV.set(0, 0, 0).addScaledVector(forward, iz).addScaledVector(right, ix);
  if (tmpV.lengthSq() > 1) tmpV.normalize();

  let speed = crouching ? 2.25 : player.sprint ? 7.0 : 4.35;
  if (player.ads > .1) speed *= 1 - player.ads * .38;
  const accel = player.grounded ? 13 : 3.2;
  tmpV2.copy(tmpV).multiplyScalar(speed);
  player.vel.x += (tmpV2.x - player.vel.x) * (1 - Math.exp(-accel * dt));
  player.vel.z += (tmpV2.z - player.vel.z) * (1 - Math.exp(-accel * dt));
  if (!player.grounded && tmpV.lengthSq() < .01) { player.vel.x *= Math.exp(-.4 * dt); player.vel.z *= Math.exp(-.4 * dt); }

  if (keys.Space && player.grounded && player.alive) {
    player.vy = 6.15; player.grounded = false; audio.footstep(true);
  }
  player.vy -= 18.5 * dt;
  player.feetY += player.vy * dt;
  if (player.feetY <= 0) {
    if (!player.grounded && player.vy < -4) player.landing = Math.min(.12, -player.vy * .012);
    player.feetY = 0; player.vy = 0; player.grounded = true;
  }

  const [nx, nz] = resolveXZ(player.pos.x + player.vel.x * dt, player.pos.z + player.vel.z * dt, player.feetY);
  player.pos.x = nx; player.pos.z = nz;

  // footsteps
  const planar = Math.hypot(player.vel.x, player.vel.z);
  if (player.grounded && planar > .9) {
    stepAcc += dt * planar * (player.sprint ? 1.35 : 1.0);
    if (stepAcc > 2.05) { stepAcc = 0; audio.footstep(player.sprint); }
  } else stepAcc = 1.2;

  // head bob + landing dip + recoil recovery
  player.bob += dt * planar * 1.9;
  player.landing *= Math.exp(-9 * dt);
  player.recoilPitch *= Math.exp(-6.5 * dt);
  player.recoilYaw *= Math.exp(-6.5 * dt);
  const eye = 1.70 - player.crouch * .62;
  const bobY = Math.sin(player.bob * 2) * .026 * Math.min(1, planar / 4) * (1 - player.ads * .6);
  const bobX = Math.cos(player.bob) * .018 * Math.min(1, planar / 4);
  const roll = -player.vel.x * .0025 * 0 + Math.sin(player.bob) * .006 * Math.min(1, planar / 4)
             + (ix ? -ix * .012 * (1 - player.ads) : 0);

  camera.position.set(player.pos.x, player.feetY + eye + bobY - player.landing, player.pos.z);
  camera.rotation.set(player.pitch + player.recoilPitch * .22 + bobX * .06,
                      player.yaw + player.recoilYaw * .2, roll, 'YXZ');

  // FOV: sprint widen, ADS tighten
  const targetFov = 74 + (player.sprint ? 4 : 0) - player.ads * 29;
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 10);
  camera.updateProjectionMatrix();
  const wf = 55 - player.ads * 10;
  weaponCamera.fov += (wf - weaponCamera.fov) * Math.min(1, dt * 10);
  weaponCamera.updateProjectionMatrix();

  // firing / reload
  player.fireT -= dt;
  if (mouse.down && player.alive && !player.reloading && player.fireT <= 0) {
    if (player.ammo > 0) shoot();
    else { player.fireT = .25; audio.dryFire(); startReload(); }
  }
  if (player.reloading) {
    player.reloadT += dt;
    const q = clamp(player.reloadT / 1.85, 0, 1);
    dom.reloadfill.style.width = (q * 100) + '%';
    if (player.reloadT > .72 && player.reloadT - dt <= .72) audio.reload(1);
    if (q >= 1) {
      const need = player.magSize - player.ammo;
      const take = Math.min(need, player.reserve);
      player.ammo += take; player.reserve -= take;
      player.reloading = false; weapon.endReload();
      dom.reloadbar.style.display = 'none';
      audio.reload(2);
    }
  }
  muzzleShake *= Math.exp(-14 * dt);
}

/* ---------------- HUD ---------------- */
let lastHud = {};
function setText(el, v) { if (lastHud[el.id] !== v) { lastHud[el.id] = v; el.innerHTML = v; } }
function updateHUD(dt) {
  const hp = Math.ceil(player.hp);
  setText(dom.hpnum, `${hp}<small>HP</small>`);
  dom.hpbar.style.width = player.hp + '%';
  dom.armorbar.style.width = player.armor + '%';
  setText(dom.hpstate, tr(player.hp > 65 ? 'stable' : player.hp > 30 ? 'wounded' : 'critical'));
  setText(dom.ammonum, `${player.ammo}<small>/ ${player.reserve}</small>`);
  dom.ammonum.classList.toggle('low', player.ammo <= 6);
  setText(dom.score, String(player.score).padStart(6, '0'));
  setText(dom.obj, duel.active
    ? tr('duelObjective')
    : tr('objective', { k: player.kills, total: enemies.totalToKill }));
  dom.lowhp.style.opacity = player.hp < 30 && player.alive ? '1' : '0';

  if (hitT > 0) { hitT -= dt; dom.hit.style.opacity = String(clamp(hitT / .18, 0, 1)); }
  if (damageT > 0) { damageT -= dt; dom.damage.style.opacity = String(clamp(damageT / .85, 0, 1) * .9); }
  else dom.damage.style.opacity = '0';

  const spread = 3 + Math.min(1, Math.hypot(player.vel.x, player.vel.z) / 6) * 8 - player.ads * 9;
  dom.cross.style.transform = `translate(-50%,-50%) scale(${1 + spread / 22})`;
  dom.cross.style.opacity = player.ads > .7 ? '.25' : '1';
  dom.hint.textContent = player.reloading ? tr('reloading') :
    (player.ammo === 0 ? tr('pressReload') : '');
  dom.hint.style.opacity = (player.reloading || player.ammo === 0) && state === 'playing' ? '1' : '0';

  dom.perf.textContent = tr('fps', { fps: fpsVal | 0, draws: drawCalls, quality: qualityName(quality) });
}

/** 对决模式：对手来源、「谁在想」、链路状态与对手独立血条。 */
function updateDuelHUD() {
  const v = duel.view;
  dom.oppHud.classList.add('on');
  setText(dom.oppSource, duel.opponent?.tag || tr('opponentEngineTag'));
  setText(dom.oppThink, v?.label || tr('duelStatusWaiting'));
  setText(dom.oppLease, v?.lease || '');
  dom.oppHud.classList.toggle('warn', v?.online === false);
  const hp = Math.max(0, Math.round(v?.opponent?.hp ?? 100));
  dom.duelOppHp.style.width = hp + '%';
  setText(dom.duelHpText, `${tr('duelOpponent')} ${tr('vitals')} ${hp}`);
}

/* ---------------- boot-camera cinematic ---------------- */
function cinematic(dt) {
  const a = t * .075;
  camera.position.set(Math.sin(a) * 8.4, 2.55 + Math.sin(t * .22) * .22, Math.cos(a) * 8.4);
  camera.lookAt(0, 2.1, 0);
  camera.fov = 62; camera.updateProjectionMatrix();
  weapon.root.visible = false;
}

/* ---------------- main loop ---------------- */
function loop(now) {
  requestAnimationFrame(loop);
  const rawDt = Math.max(0, (now - last) / 1000);
  last = now;
  drawCalls = renderer.info.render.calls;   // total from the previous frame
  renderer.info.reset();

  fpsAcc += rawDt; fpsFrames++;
  if (fpsAcc > .5) { fpsVal = fpsFrames / fpsAcc; fpsAcc = 0; fpsFrames = 0; }

  // 固定时间步长：无头/后台等节流环境下 rAF 可能被压到几赫兹，
  // 可变 dt 会让整个游戏变慢动作；这里按真实时间把逻辑补齐到 60Hz。
  acc += Math.min(rawDt, MAX_FRAME);
  let steps = 0;
  while (acc >= FIXED_DT && steps < MAX_STEPS) {
    t += FIXED_DT;
    updateGame(FIXED_DT);
    acc -= FIXED_DT;
    steps++;
  }
  if (acc >= FIXED_DT) acc = 0;   // 极端掉帧不无限追帧，丢弃积压

  post.mPresent.uniforms.uFade.value = fade;
  post.render(t, 1);
}

function updateGame(dt) {
  fade += (targetFade - fade) * Math.min(1, dt * 3.5);

  if (state === 'playing') {
    weapon.root.visible = true;
    updatePlayer(dt);
  } else if (state === 'boot') {
    cinematic(dt);
  } else if (state === 'spectate') {
    updateSpectate(dt);
  }

  // weapon animation (uses last-known motion state)
  const planar = Math.hypot(player.vel.x, player.vel.z);
  weapon.update(dt, t, {
    ads: player.ads > .5 && state === 'playing',
    speed: state === 'playing' ? planar : 0,
    mouseDX: mouse.dx, mouseDY: mouse.dy
  });
  mouse.dx *= .55; mouse.dy *= .55;
  if (Math.abs(mouse.dx) < .01) mouse.dx = 0;
  if (Math.abs(mouse.dy) < .01) mouse.dy = 0;

  world.update(t, dt, camera);
  if (state === 'playing') {
    if (duel.active) {
      updateDuel(dt);
      updateDuelHUD();
    } else {
      enemies.update(dt, t, camera.position, player.alive);
      if (matchState && session) {
        syncMatchState(dt);
        // 网络往返绝不等在渲染路径上；失败由 AgentSession 内部吞掉
        session.tick(dt, matchState, lastOutcome).then(applyIntents).catch(() => {});
        updateOpponentHUD();
      } else dom.oppHud.classList.remove('on');
    }
    updateHUD(dt);
  }
  effects.update(dt, camera);
}

/* 只读诊断快照：供自动化验收与线上排障。不含任何席位凭证，也不提供写能力。 */
Object.defineProperty(window, '__section07', {
  configurable: false,
  get: () => ({
    state, quality,
    spectate: spec.active ? {
      active: true, matchId: spec.matchId,
      status: spec.view?.status || 'waiting',
      winner: spec.view?.winner || null,
      redHp: spec.view?.seats?.red?.hp ?? 100,
      blueHp: spec.view?.seats?.blue?.hp ?? 100,
      redPos: spec.soldiers?.red
        ? { x: spec.soldiers.red.group.position.x, z: spec.soldiers.red.group.position.z } : null,
      bluePos: spec.soldiers?.blue
        ? { x: spec.soldiers.blue.group.position.x, z: spec.soldiers.blue.group.position.z } : null
    } : { active: false },
    duel: duel.active ? {
      active: true, seat: duel.seat, finished: duel.finished,
      status: duel.view?.status || 'waiting',
      winner: duel.view?.winner || null,
      selfHp: duel.view?.self?.hp ?? 100,
      oppHp: duel.view?.opponent?.hp ?? 100,
      oppPose: duel.view?.opponent?.pose
        ? { x: duel.view.opponent.pose.x, z: duel.view.opponent.pose.z } : null,
      soldierPos: duel.soldier
        ? { x: duel.soldier.group.position.x, z: duel.soldier.group.position.z } : null,
      tag: duel.opponent?.tag || ''
    } : { active: false },
    draws: drawCalls,
    player: {
      hp: player.hp, ammo: player.ammo, kills: player.kills, score: player.score,
      x: player.pos.x, z: player.pos.z, yaw: player.yaw, pitch: player.pitch,
      alive: player.alive
    },
    // 只读敌人列表：自动瞄准验收要用，不含任何写能力
    enemies: (enemies && !duel.active) ? enemies.drones.map(d => ({
      i: d.index,
      x: Number(d.group.position.x.toFixed(2)),
      y: Number(d.group.position.y.toFixed(2)),
      z: Number(d.group.position.z.toFixed(2)),
      hp: Math.round(d.hp), alive: !d.dead
    })) : []
  })
});

boot();
