import * as THREE from 'three';
import { buildMaterials } from './textures.js';
import { buildWorld } from './world.js';
import { PostFX } from './post.js';
import { Weapon } from './weapon.js';
import { Effects } from './effects.js';
import { AudioEngine } from './audio.js';
import { EnemyManager } from './enemies.js';
import { t as tr, qualityName, intentName, getLang, setLang, applyUiLang } from './ui/zh.js';
import { AgentSession } from './net/agent-session.js';
import { AgentDriver } from './drivers/agent-driver.js';
import { createMatchState, MatchStatus, updateEntity } from './core/match-state.js';
import { DuelSession } from './duel/duel-session.js';
import { NetworkOpponent, LocalOpponent, AgentOpponent, AI_PERSONAS } from './duel/duel-driver.js';
import { Soldier } from './duel/soldier.js';
import { ARSENAL, MAX_GRENADES } from './arsenal.js';
import { loadSettings, saveSettings, DEFAULTS as SETTINGS_DEFAULTS, CROSSHAIR_COLORS } from './settings.js';
import { Career, MEDALS } from './career.js';
import { renderBattleCard } from './battle-card.js';
import { getMapConfig } from './maps.js';
import { SKINS, getSkin } from './skins.js';
import { Wingman, WINGMAN_ORDERS } from './duel/wingman.js';
import { ReplayRecorder, loadReplays } from './replay.js';
import { getDifficulty } from './core/tactical-ai.js';
import { getStage } from './stages.js';
import { ScoreTracker, COMBO_WINDOW } from './scoring.js';
import { BootScreen } from './boot-screen.js';
import { mountSiteStats, renderSiteStats, renderStarBadges } from './site-stats.js';
import { initGameFederation, setGameFederationLang, hydrateGameAboutModal } from './game-federation.js';

/* 求 Star 引流用到的固定地址与本地频控键（星数仍然实时读，不在这些常量里写死数字） */
const REPO_URL = 'https://github.com/hongmaple0820/maple-strike';
const SITE_URL = 'https://strike.hongmaple.top/';
const PLAY_URL = 'https://blacksite.hongmaple.top/';
const STAR_INVITE_KEY = 'maplestrike.star.invite';
const STAR_INVITE_OFF = 'maplestrike.star.invite.off';
const STAR_TAP_KEY = 'maplestrike.star.tap';
let lastInviteState = null;   /* { win, duel, tapped } —— 切语言时原地重刷结算 Star 邀约 */

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const nextFrame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));

/* ---------------- DOM ---------------- */
const canvas = $('gl');
const dom = {
  hud: $('hud'), cross: $('cross'), hit: $('hit'), hint: $('hint'),
  supplyHint: $('supplyHint'), scope: $('scope'), dmgArc: $('dmgArc'), dmgNums: $('dmgNums'),
  streakBanner: $('streakBanner'), streakTitle: $('streakTitle'), streakSub: $('streakSub'),
  roundBanner: $('roundBanner'), roundTitle: $('roundTitle'), roundSub: $('roundSub'),
  minimap: $('minimap'), objsub: $('objsub'), objKicker: $('objKicker'),
  bossHud: $('bossHud'), bossName: $('bossName'), bossHpText: $('bossHpText'),
  bossShieldBar: $('bossShieldBar'), bossHpBar: $('bossHpBar'),
  comboWrap: $('comboWrap'), comboVal: $('comboVal'), comboBar: $('comboBar'), scorePop: $('scorePop'),
  tacticBar: $('tacticBar'), stageNote: $('stageNote'), duelDiffPick: $('duelDiffPick'),
  endGradeBadge: $('endGradeBadge'), endGradeChar: $('endGradeChar'), endGradeNote: $('endGradeNote'),
  scoreBreakdown: $('scoreBreakdown'), nextStageBtn: $('nextStageBtn'),
  compassTrack: $('compassTrack'), weaponDock: $('weaponDock'), empSlot: $('empSlot'),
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
  endRank: $('endRank'), endElo: $('endElo'), endXp: $('endXp'), endXpBar: $('endXpBar'),
  shareCardBtn: $('shareCardBtn'), copyCardTextBtn: $('copyCardTextBtn'), endStarSlot: $('endStarSlot'),
  watchReplayBtn: $('watchReplayBtn'),
  wingmanHud: $('wingmanHud'), wingHp: $('wingHp'), wingBar: $('wingBar'),
  wingThink: $('wingThink'), wingOrders: $('wingOrders'),
  replayHud: $('replayHud'), replayMeta: $('replayMeta'), replaySeek: $('replaySeek'),
  replayPlayBtn: $('replayPlayBtn'), replaySpeedBtn: $('replaySpeedBtn'),
  replayExit: $('replayExit'), replayTime: $('replayTime'),
  oppgrid: $('oppgrid'), oppnote: $('oppnote'),
  oppHud: $('oppHud'), oppSource: $('oppSource'), oppThink: $('oppThink'), oppLease: $('oppLease'),
  invite: $('invitescreen'), inviteEntry: $('inviteEntry'), invitePrompt: $('invitePrompt'),
  inviteSpectator: $('inviteSpectator'), inviteSeat: $('inviteSeat'), inviteExpire: $('inviteExpire'),
  inviteStatus: $('invitestatus'), inviteStart: $('inviteStart'), inviteBack: $('inviteBack'),
  copyEntry: $('copyEntry'), copyPrompt: $('copyPrompt'), copySpectator: $('copySpectator'),
  copyFastAct: $('copyFastAct'), copyCli: $('copyCli'), inviteOpenLLM: $('inviteOpenLLM'),
  copyFastAct2: $('copyFastAct2'),
  inviteTitle: $('inviteTitle'), inviteDesc: $('inviteDesc'), inviteSteps: $('inviteSteps'),
  inviteEntryLabel: $('inviteEntryLabel'), invitePromptCard: $('invitePromptCard'),
  invitePromptLabel: $('invitePromptLabel'),
  invitePrompt2: $('invitePrompt2'), invitePromptCard2: $('invitePromptCard2'),
  invitePromptLabel2: $('invitePromptLabel2'), copyPrompt2: $('copyPrompt2'),
  inviteEntryCard: $('inviteEntryCard'), inviteWatchCard: $('inviteWatchCard'), inviteWarnBar: $('inviteWarnBar'),
  sourcePick: $('sourcePick'), personaPick: $('personaPick'), autoPick: $('autoPick'),
  specHud: $('specHud'), specClock: $('specClock'), specStatus: $('specStatus'),
  specRedName: $('specRedName'), specRedHp: $('specRedHp'), specRedBar: $('specRedBar'), specRedLabel: $('specRedLabel'), specRedThought: $('specRedThought'),
  specBlueName: $('specBlueName'), specBlueHp: $('specBlueHp'), specBlueBar: $('specBlueBar'), specBlueLabel: $('specBlueLabel'), specBlueThought: $('specBlueThought'),
  specFeed: $('specFeed'), specExit: $('specExit'), specCamBar: $('specCamBar'),
  specBanner: $('specBanner'), specBannerKicker: $('specBannerKicker'),
  specBannerTitle: $('specBannerTitle'), specBannerMsg: $('specBannerMsg'),
  duelBarWrap: $('duelBarWrap'), duelHpText: $('duelHpText'), duelOppHp: $('duelOppHp'),
  duelGuestBanner: $('duelGuestBanner'),
  lobbyRank: $('lobbyRank'), lobbyCallsign: $('lobbyCallsign'), lobbyStats: $('lobbyStats'),
  openCareer: $('openCareer'), openBoard: $('openBoard'), openSettings: $('openSettings'),
  openPlaza: $('openPlaza'), openLLM: $('openLLM'), openArmory: $('openArmory'),
  openAbout: $('openAbout'), openUpdates: $('openUpdates'),
  pauseSettings: $('pauseSettings'), loadoutBar: $('loadoutBar'),
  settingsModal: $('settingsModal'), careerModal: $('careerModal'),
  boardModal: $('boardModal'), cardModal: $('cardModal'),
  plazaModal: $('plazaModal'), llmModal: $('llmModal'), armoryModal: $('armoryModal'),
  aboutModal: $('aboutModal'), aboutBody: $('aboutBody'),
  updateModal: $('updateModal'), updateBody: $('updateBody'),
  skinGrid: $('skinGrid'), medalGrid: $('medalGrid'),
  plazaRooms: $('plazaRooms'), qmStatus: $('qmStatus'), quickMatchBtn: $('quickMatchBtn'),
  llmEnabled: $('llmEnabled'), llmBase: $('llmBase'), llmModel: $('llmModel'),
  llmKey: $('llmKey'), llmStyle: $('llmStyle'), saveLLMBtn: $('saveLLMBtn'),
  presetDeepSeek: $('presetDeepSeek'), presetQwen: $('presetQwen'), presetOllama: $('presetOllama'),
  careerBody: $('careerBody'), boardBody: $('boardBody'),
  cardPreview: $('cardPreview'), downloadCard: $('downloadCard'), copyCardBtn: $('copyCardBtn'),
  setCallsign: $('setCallsign'), setSens: $('setSens'), setSensVal: $('setSensVal'),
  setAds: $('setAds'), setAdsVal: $('setAdsVal'), setFov: $('setFov'), setFovVal: $('setFovVal'),
  setBright: $('setBright'), setBrightVal: $('setBrightVal'),
  setShadowLift: $('setShadowLift'), setShadowLiftVal: $('setShadowLiftVal'),
  setVignette: $('setVignette'), setVignetteVal: $('setVignetteVal'),
  setCrossColors: $('setCrossColors'),
  visPresetBright: $('visPresetBright'), visPresetBalanced: $('visPresetBalanced'),
  visPresetCinema: $('visPresetCinema'), resetSettingsBtn: $('resetSettingsBtn'),
  pauseBright: $('pauseBright'), pauseBrightVal: $('pauseBrightVal'),
  pauseVol: $('pauseVol'), pauseVolVal: $('pauseVolVal'),
  setVol: $('setVol'), setVolVal: $('setVolVal'),
  setSfxVol: $('setSfxVol'), setSfxVolVal: $('setSfxVolVal'),
  setAmbVol: $('setAmbVol'), setAmbVolVal: $('setAmbVolVal'),
  setMuted: $('setMuted'),
  setInvert: $('setInvert'), setDmgNum: $('setDmgNum'), setFps: $('setFps'),
  touchHud: $('touchHud'), joyZone: $('joyZone'), joyKnob: $('joyKnob'),
  tFire: $('tFire'), tAds: $('tAds'), tReload: $('tReload'), tSwap: $('tSwap'), tEmp: $('tEmp')
};

/* ---------------- settings & career ---------------- */
const settings = loadSettings();
const career = new Career();
let loadoutIndex = 0;
let selectedPersona = 'sentinel';
let selectedDifficulty = settings.difficulty || 'normal';
let selectedStageId = (() => {
  const s = new URLSearchParams(location.search).get('stage');
  return ['stage1', 'stage2', 'stage3', 'stage4', 'endless'].includes(s) ? s : (settings.stageId || 'stage1');
})();
let currentMapId = (() => {
  const m = new URLSearchParams(location.search).get('map');
  if (['section07', 'harbor', 'datacenter'].includes(m)) return m;
  return getStage(selectedStageId).mapId || 'section07';
})();
const scoreTracker = new ScoreTracker(getDifficulty(selectedDifficulty).scoreMul);
let wavesCleared = 0;
let bossKillsThisMatch = 0;
let duelBestOf = 1;
let wingmanEnabled = false;
let allyWing = null, enemyWing = null;
const recorder = new ReplayRecorder();
let lastSavedReplay = null;
const replayState = {
  active: false, data: null, cursor: 0, paused: false, speed: 1,
  camMode: 'orbit', orbitYaw: .7, orbitPitch: .42, radius: 13.5,
  actors: new Map(), playerActor: null, lastFrameIdx: -1
};
let roundBannerT = 0;
let lastBattleReport = null;
let lastCardUrl = '';
const LLM_KEY = 'maplestrike.llm.v1';
const llmConfig = (() => {
  try {
    const raw = JSON.parse(localStorage.getItem(LLM_KEY) || '{}');
    return { enabled: !!raw.enabled, api_base: raw.api_base || '', model: raw.model || 'deepseek-chat', api_key: raw.api_key || '', style: raw.style || '均衡战术' };
  } catch { return { enabled: false, api_base: '', model: 'deepseek-chat', api_key: '', style: '均衡战术' }; }
})();
function saveLLMConfig() { try { localStorage.setItem(LLM_KEY, JSON.stringify(llmConfig)); } catch (_) {} }
function activeLLMPayload() {
  return (llmConfig.enabled && llmConfig.api_base)
    ? { api_base: llmConfig.api_base, api_key: llmConfig.api_key, model: llmConfig.model, style: llmConfig.style }
    : null;
}

/* ---------------- 开机加载屏 ---------------- */
/* 遮罩在 index.html 里已先渲染，这里接管进度；最短 5 秒，可跳过 */
const bootScreen = new BootScreen({ minDuration: 5000 });

/* ---------------- renderer ---------------- */
const renderer = new THREE.WebGLRenderer({
  canvas, antialias: false, alpha: false, stencil: false,
  powerPreference: 'high-performance', preserveDrawingBuffer: false
});
bootScreen.setStage('renderer');
bootScreen.done('renderer');
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.autoClear = false;
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(innerWidth, innerHeight, false);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(settings.fov, innerWidth / innerHeight, .06, 500);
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
  if (['low', 'high', 'ultra'].includes(q)) return q;
  return settings.quality || 'high';
})();
let t = 0, last = performance.now(), acc = 0, fade = 1, targetFade = 1;
const FIXED_DT = 1 / 60, MAX_FRAME = .10, MAX_STEPS = 4;
let hitT = 0, damageT = 0, dmgArcT = 0, dmgArcPos = null, muzzleShake = 0;
let fpsAcc = 0, fpsFrames = 0, fpsVal = 60, drawCalls = 0;
let matchStartT = 0;

const keys = Object.create(null);
let pointerLocked = false;
const mouse = { dx: 0, dy: 0, down: false, right: false, semiLock: false };
const touchMove = { x: 0, z: 0 };
const grenades = [];

function makeWeaponSlots() {
  return ARSENAL.map(w => ({ ammo: w.mag, reserve: w.reserve }));
}

const player = {
  pos: new THREE.Vector3(0, 0, 9.2),
  vel: new THREE.Vector3(),
  yaw: 0, pitch: -0.02, roll: 0,
  feetY: 0, vy: 0, grounded: true,
  crouch: 0, sprint: false, bob: 0, landing: 0,
  hp: 100, armor: 100, alive: true,
  weaponIdx: 0, lastWeaponIdx: 1, weapons: makeWeaponSlots(),
  ammo: 30, reserve: 120, magSize: 30, grenades: MAX_GRENADES,
  reloading: false, reloadT: 0, fireT: 0, ads: 0,
  shots: 0, hits: 0, headshots: 0, damageDealt: 0, kills: 0, score: 0,
  streak: 0, streakT: 0, streakBannerT: 0,
  recoilPitch: 0, recoilYaw: 0
};
const curWeapon = () => ARSENAL[player.weaponIdx] || ARSENAL[0];
const raycaster = new THREE.Raycaster();
raycaster.far = 140;
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpProj = new THREE.Vector3();
const forward = new THREE.Vector3(), right = new THREE.Vector3();

/* ---------------- opponent / agent session (v2) ---------------- */
const GATEWAY = (() => {
  const g = new URLSearchParams(location.search).get('gw');
  return g ? g.replace(/\/$/, '') : '';
})();
let opponentKind = 'engine';
let openRoom = null;
let session = null, agentDriver = null, matchState = null, roomInfo = null;
let lastOutcome = null, agentSeat = 'blue';
const AGENT_DRONE_INDEX = 0;

/* ---------------- 1v1 对决（v3） & 观战（v4） ---------------- */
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
const spectateParams = (() => {
  const q = new URLSearchParams(location.search);
  const id = q.get('spectate');
  return id && /^[A-Za-z0-9_]+$/.test(id) ? id : null;
})();
const spec = {
  active: false, matchId: null, poll: null, view: null, finished: false,
  soldiers: null, lastEventTick: -1, sawFirstView: false,
  orbitYaw: .6, orbitPitch: .42, radius: 13, dragging: false, lastX: 0, lastY: 0,
  waitSince: 0, camMode: 'orbit'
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
    document.title = tr('docTitle');
    updateLobbyProfile();
    /* 统计行尽早挂上：大厅顶栏是开机屏的一部分，用户在整个加载过程都能看到，
       不必等 WebGL 资源就绪（软渲染下要几十秒，那时早就看完了） */
    mountSiteStats();
    bootScreen.setStage('materials');
    dom.bootload.textContent = tr('bootAtlas');
    await nextFrame();
    assets = buildMaterials(renderer);
    bootScreen.done('materials');

    bootScreen.setStage('world');
    dom.bootload.textContent = tr('bootWorld');
    await nextFrame();
    world = buildWorld(renderer, scene, quality, currentMapId);
    dom.objsub.textContent = `枫击 · ${world.mapConfig.sub}`;
    weaponScene.environment = scene.environment;
    renderer.info.autoReset = false;
    bootScreen.done('world');

    bootScreen.setStage('post');
    dom.bootload.textContent = tr('bootPost');
    await nextFrame();
    post = new PostFX(renderer, scene, camera, weaponScene, weaponCamera);
    post.sun.copy(world.sunPos);
    post.setQuality(quality);
    post.setVisuals({ brightness: settings.brightness, shadowLift: settings.shadowLift, vignette: settings.vignette });
    bootScreen.done('post');

    bootScreen.setStage('actors');
    effects = new Effects(scene, assets);
    weapon = new Weapon(assets.M, weaponScene, weaponCamera);
    weapon.setSkin(career.profile.skinId || 'tactical');
    audio = new AudioEngine();
    audio.setMix({ volume: settings.volume, sfxVolume: settings.sfxVolume, ambienceVolume: settings.ambienceVolume, muted: settings.muted });
    applyCrosshairColor(settings.crosshairColor);
    enemies = new EnemyManager(scene, effects, audio, assets.M, world.spawns, {
      onKill: (k, total, drone, res) => {
        player.kills = k;
        registerStreak();
        // 击杀战术回充：确保高强度清剿战有持续正反馈，不会打空弹匣变白板
        const slot = player.weapons[player.weaponIdx];
        if (slot) { slot.reserve = Math.min(curWeapon().reserve, slot.reserve + 12); player.reserve = slot.reserve; }
        player.armor = Math.min(100, player.armor + 15);
        if (player.feetY >= 1.5) announceMedals(career.bumpStat('highgroundKills', 1));
        if (res?.isBoss) bossKillsThisMatch++;
        const totalTxt = Number.isFinite(total) ? total : '∞';
        addFeed(tr('feedHostile', { k, total: totalTxt }) + (drone?.role ? ` · ${drone.role}` : ''));
        if (Number.isFinite(total) && k >= total) setTimeout(() => endGame(true), 900);
      },
      onWaveStart: (waveNum, _totalWaves, def) => {
        dom.roundTitle.textContent = def.title;
        dom.roundSub.textContent = def.sub || '';
        dom.roundBanner.classList.add('on');
        roundBannerT = 2.2;
        audio.waveStart(!!def.isBossWave);
        addFeed(`<b>${escHtml(def.title)}</b>`);
      },
      onWaveClear: (waveNum) => {
        wavesCleared = waveNum;
        const evs = scoreTracker.onWaveClear(waveNum);
        player.score = scoreTracker.score;
        for (const ev of evs) pushScorePop(ev.label, ev.awarded);
        // 波间战术补给回充
        player.hp = Math.min(100, player.hp + 28);
        player.armor = Math.min(100, player.armor + 40);
        player.grenades = Math.min(MAX_GRENADES, player.grenades + 1);
        ARSENAL.forEach((w, idx) => {
          const s = player.weapons[idx];
          if (s) s.reserve = Math.min(w.reserve, s.reserve + Math.ceil(w.reserve * 0.45));
        });
        player.reserve = player.weapons[player.weaponIdx]?.reserve ?? player.reserve;
        audio.supply();
        addFeed(`<b>第 ${waveNum} 波已肃清</b> · 生命/护甲/EMP 已战术回充`);
      },
      onBossEnrage: (boss) => {
        addFeed(`<b>⚠ ${escHtml(boss.role)}进入狂暴二阶段！</b>`);
        audio.waveStart(true);
      },
      onPlayerHit: (dmg, origin) => hurt(dmg, origin)
    });
    enemies.configureStage(getStage(selectedStageId), selectedDifficulty, false);
    enemies.reset();
    enemies.active = false;
    bootScreen.done('actors');

    applyProjection();
    bootScreen.setStage('net');
    session = new AgentSession(GATEWAY, { onError: () => {} });
    bindOpponentUI();
    bindSettingsAndModals();
    bindTouchControls();
    syncQualityButtons();
    dom.perf.style.display = settings.showFps ? '' : 'none';
    bootScreen.done('net');
    bootScreen.setStage('ready');

    if (spectateParams) {
      dom.oppgrid.style.display = 'none';
      dom.oppnote.textContent = tr('specKicker');
      dom.bootload.textContent = tr('specKicker');
      dom.deploy.textContent = tr('autoDuelWatch');
      dom.deploy.disabled = false;
      dom.deploy.onclick = () => { audio.ui(); beginSpectate(spectateParams); };
    } else if (duelParams) {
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

    /* 收尾：等满最短时长 → 淡出遮罩 → 启动主循环。
       warmup 先出一帧，让画面在遮罩褪去时已经显影，不会黑屏闪一下。 */
    await bootScreen.finish(() => {
      post.mPresent.uniforms.uFade.value = fade;
      post.render(t, 1);
    });
    requestAnimationFrame(loop);
  } catch (err) {
    console.error(err);
    bootScreen.fail(err && err.message ? err.message : String(err));
    dom.bootload.innerHTML = tr('bootFailed') + '<br><span style="color:#d64b3c">' +
      String(err && err.message || err) + '</span>';
  }
}

function applyProjection() {
  const h = renderer.getDrawingBufferSize(new THREE.Vector2()).y;
  effects.setProjection(h, camera.fov);
  assets.dot.colorSpace = THREE.SRGBColorSpace;
}

function syncQualityButtons() {
  document.querySelectorAll('[data-q]').forEach(b => b.classList.toggle('sel', b.dataset.q === quality));
}

function updateLobbyProfile() {
  const p = career.profile, snap = career.snapshot();
  dom.lobbyRank.textContent = snap.rank.name;
  dom.lobbyRank.style.color = snap.rank.color;
  dom.lobbyRank.style.borderColor = snap.rank.color;
  dom.lobbyCallsign.textContent = p.callsign;
  const wr = p.matches ? Math.round(p.wins / p.matches * 100) : 0;
  dom.lobbyStats.textContent = `Lv.${snap.level} · Elo ${snap.rating} · ${p.matches} 场 (${wr}% 胜)`;
}

/* ---------------- 生涯 / 天梯 / 设置 / 战报卡 / 关于 ---------------- */
// 所有弹窗的单一数据源：关闭、背景点击、打开判断共用，避免多处数组漂移
const ALL_MODALS = () => [dom.settingsModal, dom.careerModal, dom.boardModal, dom.cardModal,
  dom.plazaModal, dom.llmModal, dom.armoryModal, dom.aboutModal, dom.updateModal];
function openModal(el) { el.classList.add('on'); }
function closeModals() {
  ALL_MODALS().forEach(m => m?.classList.remove('on'));
}
function hasOpenModal() {
  return ALL_MODALS().some(m => m?.classList.contains('on'));
}

function announceMedals(list) {
  for (const m of list || []) {
    audio?.streak?.(3);
    addFeed(`<b>🏆 解锁勋章：${escHtml(m.name)}</b> · ${escHtml(m.desc)}`);
  }
}

function bindSettingsAndModals() {
  document.querySelectorAll('[data-close]').forEach(btn => {
    btn.onclick = () => { audio?.ui?.(); $(btn.dataset.close)?.classList.remove('on'); };
  });
  ALL_MODALS().forEach(m => {
    m?.addEventListener('click', e => { if (e.target === m) m.classList.remove('on'); });
  });

  const applyVisualSettings = () => {
    post?.setVisuals({ brightness: settings.brightness, shadowLift: settings.shadowLift, vignette: settings.vignette });
  };
  const applyAudioSettings = () => {
    audio?.setMix({ volume: settings.volume, sfxVolume: settings.sfxVolume, ambienceVolume: settings.ambienceVolume, muted: settings.muted });
  };

  if (dom.setCrossColors && !dom.setCrossColors.children.length) {
    for (const c of CROSSHAIR_COLORS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cswatch';
      b.title = c.name;
      b.dataset.color = c.id;
      b.style.background = c.id;
      b.onclick = () => {
        audio?.ui?.();
        settings.crosshairColor = c.id;
        applyCrosshairColor(c.id);
        saveSettings(settings);
        syncSettingsUI();
      };
      dom.setCrossColors.appendChild(b);
    }
  }

  const syncSettingsUI = () => {
    dom.setCallsign.value = career.profile.callsign;
    if (dom.setBright) { dom.setBright.value = settings.brightness; dom.setBrightVal.textContent = Math.round(settings.brightness * 100) + '%'; }
    if (dom.setShadowLift) { dom.setShadowLift.value = settings.shadowLift; dom.setShadowLiftVal.textContent = Math.round(settings.shadowLift * 100) + '%'; }
    if (dom.setVignette) { dom.setVignette.value = settings.vignette; dom.setVignetteVal.textContent = Math.round(settings.vignette * 100) + '%'; }
    if (dom.pauseBright) { dom.pauseBright.value = settings.brightness; dom.pauseBrightVal.textContent = Math.round(settings.brightness * 100) + '%'; }
    if (dom.pauseVol) { dom.pauseVol.value = settings.volume; dom.pauseVolVal.textContent = Math.round(settings.volume * 100) + '%'; }
    dom.setCrossColors?.querySelectorAll('.cswatch').forEach(x => x.classList.toggle('sel', x.dataset.color === settings.crosshairColor));
    dom.setSens.value = settings.sens; dom.setSensVal.textContent = settings.sens.toFixed(2);
    dom.setAds.value = settings.adsMul; dom.setAdsVal.textContent = settings.adsMul.toFixed(2);
    dom.setFov.value = settings.fov; dom.setFovVal.textContent = settings.fov + '°';
    dom.setVol.value = settings.volume; dom.setVolVal.textContent = Math.round(settings.volume * 100) + '%';
    if (dom.setSfxVol) { dom.setSfxVol.value = settings.sfxVolume; dom.setSfxVolVal.textContent = Math.round(settings.sfxVolume * 100) + '%'; }
    if (dom.setAmbVol) { dom.setAmbVol.value = settings.ambienceVolume; dom.setAmbVolVal.textContent = Math.round(settings.ambienceVolume * 100) + '%'; }
    dom.setMuted.textContent = settings.muted ? tr('on') : tr('off');
    dom.setInvert.textContent = settings.invertY ? tr('on') : tr('off');
    dom.setDmgNum.textContent = settings.dmgNumbers ? tr('on') : tr('off');
    dom.setFps.textContent = settings.showFps ? tr('on') : tr('off');
  };
  syncSettingsUI();

  const openSet = () => { audio?.ui?.(); syncSettingsUI(); openModal(dom.settingsModal); };
  dom.openSettings.onclick = openSet;
  initGameFederation({
    openAbout: () => { audio?.ui?.(); renderAboutModal(); openModal(dom.aboutModal); },
    openUpdates: () => { audio?.ui?.(); renderUpdateModal(); openModal(dom.updateModal); },
    getLang,
  });

  const toggleLangBtn = $('toggleLang');
  if (toggleLangBtn) {
    applyUiLang();
    toggleLangBtn.onclick = () => {
      audio?.ui?.();
      setLang(getLang() === 'en' ? 'zh' : 'en');
      renderSiteStats();
      applyEndStarLang();
      setGameFederationLang(getLang());
      if (dom.aboutModal?.classList.contains('on')) renderAboutModal();
      if (dom.updateModal?.classList.contains('on')) renderUpdateModal();
    };
  }
  dom.pauseSettings.onclick = openSet;

  const setBrightVal = v => {
    settings.brightness = clamp(Number(v) || 1.35, 0.7, 2.2);
    applyVisualSettings();
    saveSettings(settings);
    syncSettingsUI();
  };
  if (dom.setBright) dom.setBright.oninput = () => setBrightVal(dom.setBright.value);
  if (dom.pauseBright) dom.pauseBright.oninput = () => setBrightVal(dom.pauseBright.value);
  if (dom.setShadowLift) dom.setShadowLift.oninput = () => {
    settings.shadowLift = clamp(Number(dom.setShadowLift.value) || 1.15, 0.8, 1.6);
    applyVisualSettings(); saveSettings(settings); syncSettingsUI();
  };
  if (dom.setVignette) dom.setVignette.oninput = () => {
    settings.vignette = clamp(Number(dom.setVignette.value) ?? 0.22, 0, 0.85);
    applyVisualSettings(); saveSettings(settings); syncSettingsUI();
  };
  const applyVisPreset = (b, s, v) => {
    audio?.ui?.();
    settings.brightness = b; settings.shadowLift = s; settings.vignette = v;
    applyVisualSettings(); saveSettings(settings); syncSettingsUI();
  };
  if (dom.visPresetBright) dom.visPresetBright.onclick = () => applyVisPreset(1.65, 1.30, 0.08);
  if (dom.visPresetBalanced) dom.visPresetBalanced.onclick = () => applyVisPreset(1.35, 1.15, 0.22);
  if (dom.visPresetCinema) dom.visPresetCinema.onclick = () => applyVisPreset(1.05, 1.00, 0.42);
  if (dom.resetSettingsBtn) dom.resetSettingsBtn.onclick = () => {
    audio?.ui?.();
    Object.assign(settings, SETTINGS_DEFAULTS);
    applyVisualSettings();
    applyAudioSettings();
    applyCrosshairColor(settings.crosshairColor);
    dom.perf.style.display = settings.showFps ? '' : 'none';
    saveSettings(settings);
    syncSettingsUI();
  };

  dom.setCallsign.onchange = () => { career.setCallsign(dom.setCallsign.value); updateLobbyProfile(); };
  dom.setSens.oninput = () => { settings.sens = Number(dom.setSens.value); dom.setSensVal.textContent = settings.sens.toFixed(2); saveSettings(settings); };
  dom.setAds.oninput = () => { settings.adsMul = Number(dom.setAds.value); dom.setAdsVal.textContent = settings.adsMul.toFixed(2); saveSettings(settings); };
  dom.setFov.oninput = () => { settings.fov = Number(dom.setFov.value); dom.setFovVal.textContent = settings.fov + '°'; saveSettings(settings); };
  const setMainVol = v => {
    settings.volume = clamp(Number(v) ?? 0.8, 0, 1);
    applyAudioSettings(); saveSettings(settings); syncSettingsUI();
  };
  dom.setVol.oninput = () => setMainVol(dom.setVol.value);
  if (dom.pauseVol) dom.pauseVol.oninput = () => setMainVol(dom.pauseVol.value);
  if (dom.setSfxVol) dom.setSfxVol.oninput = () => {
    settings.sfxVolume = clamp(Number(dom.setSfxVol.value) ?? 0.9, 0, 1);
    applyAudioSettings(); saveSettings(settings); syncSettingsUI();
  };
  if (dom.setAmbVol) dom.setAmbVol.oninput = () => {
    settings.ambienceVolume = clamp(Number(dom.setAmbVol.value) ?? 0.45, 0, 1);
    applyAudioSettings(); saveSettings(settings); syncSettingsUI();
  };
  dom.setMuted.onclick = () => {
    settings.muted = !settings.muted;
    applyAudioSettings(); saveSettings(settings); syncSettingsUI();
  };
  dom.setInvert.onclick = () => {
    settings.invertY = !settings.invertY; dom.setInvert.textContent = settings.invertY ? tr('on') : tr('off');
    saveSettings(settings);
  };
  dom.setDmgNum.onclick = () => {
    settings.dmgNumbers = !settings.dmgNumbers; dom.setDmgNum.textContent = settings.dmgNumbers ? tr('on') : tr('off');
    saveSettings(settings);
  };
  dom.setFps.onclick = () => {
    settings.showFps = !settings.showFps; dom.setFps.textContent = settings.showFps ? tr('on') : tr('off');
    dom.perf.style.display = settings.showFps ? '' : 'none'; saveSettings(settings);
  };

  dom.openAbout.onclick = () => { audio?.ui?.(); renderAboutModal(); openModal(dom.aboutModal); };
  dom.openUpdates.onclick = () => {
    audio?.ui?.();
    renderUpdateModal();
    openModal(dom.updateModal);
    try { localStorage.setItem(UPDATE_SEEN_KEY, UPDATE_MARK); } catch (_) { /* 隐私模式下忽略 */ }
    syncUpdateDot();
  };
  syncUpdateDot();
  dom.openCareer.onclick = () => { audio?.ui?.(); renderCareerModal(); openModal(dom.careerModal); };
  dom.openArmory.onclick = () => { audio?.ui?.(); renderArmoryModal(); openModal(dom.armoryModal); };
  dom.openBoard.onclick = () => { audio?.ui?.(); openModal(dom.boardModal); loadLeaderboard(); };
  dom.openPlaza.onclick = () => { audio?.ui?.(); openModal(dom.plazaModal); loadPlazaRooms(); };
  dom.openLLM.onclick = () => {
    audio?.ui?.();
    dom.llmEnabled.textContent = llmConfig.enabled ? tr('on') : tr('off');
    dom.llmBase.value = llmConfig.api_base; dom.llmModel.value = llmConfig.model;
    dom.llmKey.value = llmConfig.api_key; dom.llmStyle.value = llmConfig.style;
    openModal(dom.llmModal);
  };
  dom.llmEnabled.onclick = () => {
    llmConfig.enabled = !llmConfig.enabled;
    dom.llmEnabled.textContent = llmConfig.enabled ? tr('on') : tr('off');
    saveLLMConfig();
  };
  if (dom.presetDeepSeek) dom.presetDeepSeek.onclick = () => {
    dom.llmBase.value = 'https://api.deepseek.com/v1';
    dom.llmModel.value = 'deepseek-chat';
    llmConfig.enabled = true; dom.llmEnabled.textContent = tr('on');
  };
  if (dom.presetQwen) dom.presetQwen.onclick = () => {
    dom.llmBase.value = 'https://dashscope.aliyuncs.com/compatible-mode/v1';
    dom.llmModel.value = 'qwen-plus';
    llmConfig.enabled = true; dom.llmEnabled.textContent = tr('on');
  };
  dom.presetOllama.onclick = () => {
    dom.llmBase.value = 'http://127.0.0.1:11434/v1';
    dom.llmModel.value = 'qwen2.5:7b';
    dom.llmKey.value = '';
    llmConfig.enabled = true; dom.llmEnabled.textContent = tr('on');
  };
  dom.saveLLMBtn.onclick = () => {
    llmConfig.api_base = dom.llmBase.value.trim();
    llmConfig.model = dom.llmModel.value.trim() || 'deepseek-chat';
    llmConfig.api_key = dom.llmKey.value.trim();
    llmConfig.style = dom.llmStyle.value.trim() || '均衡战术';
    saveLLMConfig();
    dom.llmModal.classList.remove('on');
  };
  dom.quickMatchBtn.onclick = () => { audio?.ui?.(); startQuickMatch(); };
  dom.shareCardBtn.onclick = () => { audio?.ui?.(); showBattleCard(); };
  dom.watchReplayBtn.onclick = () => { audio?.ui?.(); if (lastSavedReplay) beginReplay(lastSavedReplay); };
  dom.replayPlayBtn.onclick = () => {
    audio?.ui?.(); replayState.paused = !replayState.paused;
    dom.replayPlayBtn.textContent = replayState.paused ? '播放' : '暂停';
  };
  dom.replaySpeedBtn.onclick = () => {
    audio?.ui?.();
    replayState.speed = replayState.speed === 1 ? 2 : replayState.speed === 2 ? .5 : 1;
    dom.replaySpeedBtn.textContent = replayState.speed.toFixed(1) + 'x';
  };
  dom.replaySeek.oninput = () => {
    if (!replayState.data) return;
    replayState.cursor = (Number(dom.replaySeek.value) / 100) * (replayState.data.frames.length - 1);
    replayState.lastFrameIdx = Math.floor(replayState.cursor) - 1;
  };
  dom.replayExit.onclick = () => { audio?.ui?.(); exitReplay(); };
  document.querySelectorAll('[data-rcam]').forEach(btn => {
    btn.onclick = () => {
      audio?.ui?.(); replayState.camMode = btn.dataset.rcam;
      document.querySelectorAll('[data-rcam]').forEach(b => b.classList.toggle('sel', b === btn));
    };
  });

  dom.downloadCard.onclick = () => {
    if (!lastCardUrl) return;
    const a = document.createElement('a');
    a.href = lastCardUrl; a.download = `maplestrike-report-${Date.now()}.png`; a.click();
  };
  dom.copyCardBtn.onclick = async () => {
    if (!lastCardUrl) return;
    const orig = dom.copyCardBtn.textContent;
    try {
      const blob = await (await fetch(lastCardUrl)).blob();
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      dom.copyCardBtn.textContent = tr('copied');
    } catch (_) {
      dom.copyCardBtn.textContent = tr('copyFailed');
    }
    setTimeout(() => { dom.copyCardBtn.textContent = orig; }, 1600);
  };
  if (dom.copyCardTextBtn) dom.copyCardTextBtn.onclick = async () => {
    if (!lastBattleReport) return;
    const b = lastBattleReport;
    const text = tr('cardShareText', {
      grade: b.grade || '—', kills: b.kills, score: b.score,
      play: PLAY_URL, site: SITE_URL, repo: REPO_URL
    });
    let ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch (_) {}
    if (!ok) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text; ta.setAttribute('readonly', '');
        ta.style.position = 'fixed'; ta.style.left = '-9999px';
        document.body.appendChild(ta); ta.select();
        ok = document.execCommand && document.execCommand('copy');
        ta.remove();
      } catch (_) {}
    }
    dom.copyCardTextBtn.textContent = tr(ok ? 'cardCopied' : 'copyFailed');
    setTimeout(() => { dom.copyCardTextBtn.textContent = tr('copyCardTextBtn'); }, 1800);
  };
}

function escHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function renderCareerModal() {
  const p = career.profile, snap = career.snapshot();
  const wr = p.matches ? Math.round(p.wins / p.matches * 100) : 0;
  const acc = p.shots ? Math.round(p.hits / p.shots * 100) : 0;
  const hs = p.hits ? Math.round(p.headshots / p.hits * 100) : 0;
  const rows = p.history.map(h => `<tr>
    <td>${escHtml(h.modeCn)}</td><td>${escHtml(h.opponent || '—')}</td>
    <td class="${h.win ? 'win' : 'lose'}">${h.win ? '胜利' : '战败'}</td>
    <td class="mono">${h.kills}</td><td class="mono">${h.acc}%</td>
    <td class="mono ${h.dR >= 0 ? 'win' : 'lose'}">${h.dR >= 0 ? '+' : ''}${h.dR}</td>
  </tr>`).join('');

  dom.careerBody.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:10px">
      <div><span class="rankbadge" style="color:${snap.rank.color};border-color:${snap.rank.color}">${escHtml(snap.rank.name)}</span>
        <b style="margin-left:10px;font-size:15px">${escHtml(p.callsign)}</b></div>
      <div class="mono" style="font-size:11px;color:var(--dim)">Lv.${snap.level} (${snap.into}/${snap.need} XP) · Elo ${snap.rating}</div>
    </div>
    <div class="statgrid">
      <div class="statbox"><div class="lbl">总场次 / 胜率</div><div class="v mono">${p.matches} <small style="font-size:12px;color:var(--dim)">${wr}%</small></div></div>
      <div class="statbox"><div class="lbl">总击杀 / 爆头率</div><div class="v mono">${p.kills} <small style="font-size:12px;color:var(--dim)">${hs}%</small></div></div>
      <div class="statbox"><div class="lbl">平均命中率</div><div class="v mono">${acc}%</div></div>
      <div class="statbox"><div class="lbl">战胜 AI 战绩</div><div class="v mono">${p.aiWins}/${p.aiMatches}</div></div>
    </div>
    <div class="lbl" style="margin-top:14px">近期战绩（最近 12 场）</div>
    ${rows ? `<table class="mtab"><thead><tr><th>模式</th><th>对手</th><th>结果</th><th>击杀</th><th>命中</th><th>Elo</th></tr></thead><tbody>${rows}</tbody></table>`
      : `<div style="padding:18px 0;font-size:11px;color:var(--dim)">${tr('careerEmpty')}</div>`}`;
  const reps = loadReplays();
  if (reps.length) {
    const sec = document.createElement('div');
    sec.innerHTML = '<div class="lbl" style="margin:14px 0 8px">本地 3D 战局录像（最近 3 场）</div>';
    reps.forEach(rep => {
      const card = document.createElement('div'); card.className = 'roomcard';
      card.innerHTML = `<div><b>${escHtml(rep.meta.modeCn)} · ${rep.meta.win ? '胜利' : '战败'}</b>
        <div class="rmeta">战区 ${escHtml(getMapConfig(rep.meta.mapId).short)} · 对手 ${escHtml(rep.meta.opponent)} · 时长 ${rep.meta.duration}s</div></div>`;
      const btn = document.createElement('button'); btn.textContent = '3D 回放';
      btn.onclick = () => { audio.ui(); closeModals(); beginReplay(rep); };
      card.appendChild(btn); sec.appendChild(card);
    });
    dom.careerBody.appendChild(sec);
  }
}

/**
 * 关于页面：按当前语言渲染项目介绍、强制署名、许可摘要与联系方式。
 * 内容源为 README / LICENSE / THIRD-PARTY-NOTICES.md，文案统一从语言包取。
 */
function renderAboutModal() {
  const highlights = [1, 2, 3, 4, 5, 6].map(n => `
    <div class="aboutcard"><span class="tag">0${n}</span>
      <b>${escHtml(tr('aboutF' + n))}</b>
      <p>${escHtml(tr('aboutF' + n + 'Desc'))}</p>
    </div>`).join('');

  dom.aboutBody.innerHTML = `
    <div class="abouth">
      <div class="kicker" id="aboutKicker"></div>
      <div class="aboutver mono" id="aboutVersion"></div>
    </div>
    <p class="aboutlede" id="aboutLede"></p>

    <div class="aboutstar">
      <span class="as-ico" aria-hidden="true">★</span>
      <div class="as-copy">
        <b id="aboutStarTitle"></b>
        <p id="aboutStarDesc"></p>
        <p class="as-mile" data-star-mile hidden></p>
      </div>
      <a class="as-btn" id="aboutStarBtn" href="https://github.com/hongmaple0820/maple-strike" target="_blank" rel="noopener">
        <span aria-hidden="true">★</span><span id="aboutStarBtnTxt"></span><span class="star-count mono" data-star-count>—</span>
      </a>
    </div>

    <div class="lbl" id="aboutHighlightsLbl"></div>
    <div class="aboutgrid">${highlights}</div>

    <div class="lbl" id="aboutAttrTitle"></div>
    <div class="aboutattr mono">
      <div><i>▍</i> <span id="aboutAttr1"></span></div>
      <div><i>▍</i> <span id="aboutAttr2"></span></div>
      <div><i>▍</i> <span id="aboutAttr3"></span></div>
      <div><i>▍</i> <span id="aboutAttr4"></span></div>
    </div>

    <div class="lbl" id="aboutLicenseTitle"></div>
    <div class="aboutlic">
      <div><h4 id="aboutLicCan"></h4><p id="aboutLicCanDesc"></p></div>
      <div><h4 id="aboutLicMust"></h4><p id="aboutLicMustDesc"></p></div>
      <div><h4 id="aboutLicCannot"></h4><p id="aboutLicCannotDesc"></p></div>
    </div>
    <div class="aboutlic" style="grid-template-columns:1fr"><div><p id="aboutLicenseFull"></p></div></div>

    <div class="lbl" id="aboutContactTitle"></div>
    <div class="aboutcontact mono" id="aboutContactSub"></div>
    <div class="aboutcontact mono">
      <div><b>Email</b><a href="mailto:2496155694@qq.com">2496155694@qq.com</a></div>
      <div><b>WeChat</b><span>mapleCx330</span></div>
      <div><b>QQ</b><span>2496155694</span></div>
      <div><b id="aboutGroupLbl"></b><span>628043364</span></div>
      <div><b id="aboutSiteLbl"></b><a href="https://scale-os.hongmaple.top/" target="_blank" rel="noopener">scale-os.hongmaple.top</a></div>
      <div><b id="aboutProjectLbl"></b><a href="https://hongmaple0820.github.io/maple-strike/" target="_blank" rel="noopener">hongmaple0820.github.io/maple-strike</a></div>
      <div><b>GitHub</b><a href="https://github.com/hongmaple0820/maple-strike" target="_blank" rel="noopener">github.com/hongmaple0820/maple-strike</a></div>
      <div><b>Gitee</b><a href="https://gitee.com/hongmaple/maple-strike" target="_blank" rel="noopener">gitee.com/hongmaple/maple-strike</a></div>
      <div><b id="aboutXLbl"></b><a href="https://x.com/hongmaple0820" target="_blank" rel="noopener">x.com/hongmaple0820</a></div>
      <div><b id="aboutBiliLbl"></b><a href="https://space.bilibili.com/435181713" target="_blank" rel="noopener">space.bilibili.com/435181713</a></div>
    </div>

    <div class="lbl" id="aboutPartnerLbl"></div>
    <div class="aboutpartner">
      <div class="apmain">
        <b>OpenDesign Go</b>
        <p id="aboutPartnerDesc"></p>
      </div>
      <a class="apbtn" id="aboutPartnerCta" href="https://go.open-design.ai/?utm_source=affiliate&amp;utm_medium=creator&amp;utm_campaign=affiliate_evergreen&amp;utm_content=aff_097&amp;ref=899f3749b63f4190961a5d37396e860a" target="_blank" rel="noopener sponsored"></a>
      <div class="apnote" id="aboutPartnerNote"></div>
    </div>

    <div class="aboutfoot">
      <div id="aboutThird"></div>
      <div id="aboutDisclaimer"></div>
    </div>`;

  // 语言包字段 → 元素 id，集中赋值，避免逐条 getElementById 重复代码
  const fields = {
    aboutKicker: 'aboutKicker', aboutVersion: 'aboutVersion', aboutLede: 'aboutLede',
    aboutStarTitle: 'aboutStarTitle', aboutStarDesc: 'aboutStarDesc', aboutStarBtnTxt: 'aboutStarBtnTxt',
    aboutHighlights: 'aboutHighlightsLbl', aboutAttrTitle: 'aboutAttrTitle',
    aboutAttr1: 'aboutAttr1', aboutAttr2: 'aboutAttr2', aboutAttr3: 'aboutAttr3', aboutAttr4: 'aboutAttr4',
    aboutLicenseTitle: 'aboutLicenseTitle', aboutLicCan: 'aboutLicCan', aboutLicMust: 'aboutLicMust',
    aboutLicCannot: 'aboutLicCannot', aboutLicCanDesc: 'aboutLicCanDesc', aboutLicMustDesc: 'aboutLicMustDesc',
    aboutLicCannotDesc: 'aboutLicCannotDesc', aboutLicenseFull: 'aboutLicenseFull',
    aboutContactTitle: 'aboutContactTitle', aboutContactSub: 'aboutContactSub',
    aboutSite: 'aboutSiteLbl', aboutProject: 'aboutProjectLbl', aboutGroup: 'aboutGroupLbl',
    aboutX: 'aboutXLbl', aboutBilibili: 'aboutBiliLbl',
    aboutPartner: 'aboutPartnerLbl', aboutPartnerDesc: 'aboutPartnerDesc',
    aboutPartnerCta: 'aboutPartnerCta', aboutPartnerNote: 'aboutPartnerNote',
    aboutThird: 'aboutThird', aboutDisclaimer: 'aboutDisclaimer'
  };
  for (const [key, id] of Object.entries(fields)) {
    const el = $(id);
    if (el) el.textContent = tr(key);
  }
  /* 关于页里的 Star 计数与大厅顶栏共用同一次 GitHub 请求，弹窗重绘后立刻回填 */
  renderStarBadges();
  hydrateGameAboutModal(getLang());
}

/* ---------------- 版本更新 / 路线图 / 提醒 ---------------- */
// 内容有更新时改这个标记，红点会重新亮起（静态内置内容的“已读”判定依据）
const UPDATE_SEEN_KEY = 'maplestrike.updates.seen';
const UPDATE_MARK = '2.0.0-1';

/**
 * 同步「版本更新」按钮红点：未读版本时亮起，已读则熄灭。
 * 用 CSS 伪元素而非子元素，避免语言切换重写按钮文字时丢失红点。
 */
function syncUpdateDot() {
  if (!dom.openUpdates) return;
  let seen = '';
  try { seen = localStorage.getItem(UPDATE_SEEN_KEY) || ''; } catch (_) { /* 隐私模式下忽略 */ }
  dom.openUpdates.classList.toggle('new', seen !== UPDATE_MARK);
}

/**
 * 版本更新弹窗：按当前语言渲染已上线更新、规划方向与重要提醒。
 * 条目文案来自语言包，结构固定；红点在打开时标记已读。
 */
function renderUpdateModal() {
  const latest = [1, 2, 3, 4].map(n => `
    <div class="updrow"><span class="no">0${n}</span><div>
      <b id="updL${n}"></b><p id="updL${n}Desc"></p>
    </div></div>`).join('');
  const roadmap = [1, 2, 3].map(n => `
    <div class="updrow road"><span class="no">0${n}</span><div>
      <b id="updR${n}"></b><p id="updR${n}Desc"></p>
      <span class="updtag" id="updRTag${n}"></span>
    </div></div>`).join('');

  dom.updateBody.innerHTML = `
    <div class="updhead">
      <div class="kicker" id="updKicker"></div>
      <div class="updver mono" id="updVersion"></div>
    </div>
    <p class="updlede" id="updLede"></p>

    <div class="updsec" id="updSecLatest"></div>
    <div class="updlist">${latest}</div>

    <div class="updsec road" id="updSecRoad"></div>
    <div class="updlist">${roadmap}</div>

    <div class="updsec notice" id="updSecNotice"></div>
    <div class="updnotice"><b id="updNoticeTitle"></b><div id="updNoticeBody"></div></div>

    <div class="updfoot" id="updFoot"></div>`;

  // 语言包字段 → 元素 id，集中赋值
  const fields = {
    updKicker: 'updKicker', updVersion: 'updVersion', updLede: 'updLede',
    updSecLatest: 'updSecLatest', updSecRoad: 'updSecRoad', updSecNotice: 'updSecNotice',
    updNoticeTitle: 'updNoticeTitle', updNoticeBody: 'updNoticeBody', updFoot: 'updFoot'
  };
  for (let n = 1; n <= 4; n++) {
    fields['updL' + n] = 'updL' + n;
    fields['updL' + n + 'Desc'] = 'updL' + n + 'Desc';
  }
  for (let n = 1; n <= 3; n++) {
    fields['updR' + n] = 'updR' + n;
    fields['updR' + n + 'Desc'] = 'updR' + n + 'Desc';
  }
  for (const [key, id] of Object.entries(fields)) {
    const el = $(id);
    if (el) el.textContent = tr(key);
  }
  // 三张路线图卡片共用同一枚举文案，逐个填值（不能塞进上面的映射，key 会互相覆盖）
  dom.updateBody.querySelectorAll('.updtag').forEach(el => { el.textContent = tr('updTagPlan'); });
}

function renderArmoryModal() {
  const p = career.profile, snap = career.snapshot();
  dom.skinGrid.innerHTML = '';
  for (const sk of SKINS) {
    const unlocked = sk.isUnlocked(p, snap);
    const active = (p.skinId || 'tactical') === sk.id;
    const hex1 = '#' + sk.tint.toString(16).padStart(6, '0');
    const hex2 = '#' + sk.accent.toString(16).padStart(6, '0');
    const card = document.createElement('div');
    card.className = 'skincard' + (active ? ' sel' : '') + (unlocked ? '' : ' locked');
    card.innerHTML = `<div class="skinswatch" style="background:linear-gradient(120deg,${hex1} 55%,${hex2})"></div>
      <div style="display:flex;justify-content:space-between;align-items:center">
        <b style="font-size:11px">${escHtml(sk.name)}</b>
        <span style="font-size:9px;color:${sk.color}">${escHtml(sk.rarity)}</span>
      </div>
      <div style="font-size:9px;color:var(--dim);margin-top:4px">${unlocked ? (active ? '已装备' : '点击装备') : escHtml(sk.unlockText)}</div>`;
    if (unlocked) {
      card.onclick = () => {
        audio?.ui?.();
        career.setSkin(sk.id);
        weapon?.setSkin(sk.id);
        renderArmoryModal();
      };
    }
    dom.skinGrid.appendChild(card);
  }
  dom.medalGrid.innerHTML = MEDALS.map(m => {
    const got = p.medals.includes(m.id);
    return `<div class="medalcard${got ? ' got' : ''}">
      <b style="color:${got ? 'var(--accent)' : 'var(--dim)'}">${got ? '🏆 ' : '🔒 '}${escHtml(m.name)}</b>
      <span style="color:var(--dim)">${escHtml(m.desc)}</span>
    </div>`;
  }).join('');
}

async function loadLeaderboard() {
  dom.boardBody.innerHTML = '<div style="padding:14px 0;font-size:11px;color:var(--dim)">正在同步 AI 竞技场天梯…</div>';
  try {
    const r = await fetch(`${GATEWAY}/api/arena/leaderboard`, { signal: AbortSignal.timeout(3500) });
    const d = await r.json();
    if (!r.ok || !d.ok) throw new Error('offline');
    if (!d.players.length) {
      dom.boardBody.innerHTML = `<div style="padding:18px 0;font-size:11px;color:var(--dim)">${tr('boardEmpty')}</div>`;
      return;
    }
    const rows = d.players.map((p, i) => `<tr>
      <td class="mono">#${i + 1}</td>
      <td>${escHtml(p.name)}</td>
      <td><span class="tag ${p.kind === 'human' ? 'human' : ''}">${escHtml(p.kind_cn)}</span></td>
      <td class="mono" style="color:var(--accent)">${p.rating}</td>
      <td class="mono">${p.wins}胜 ${p.losses}负${p.draws ? ' ' + p.draws + '平' : ''}</td>
    </tr>`).join('');
    dom.boardBody.innerHTML = `
      <div style="font-size:10px;color:var(--dim);margin-bottom:8px">${tr('boardNote', { n: d.total })}</div>
      <table class="mtab"><thead><tr><th>排名</th><th>参赛者</th><th>类型</th><th>Elo</th><th>战绩</th></tr></thead><tbody>${rows}</tbody></table>`;
  } catch (_) {
    dom.boardBody.innerHTML = `<div style="padding:18px 0;font-size:11px;color:var(--dim)">${tr('boardOffline')}</div>`;
  }
}

function showBattleCard() {
  if (!lastBattleReport) return;
  lastCardUrl = renderBattleCard(lastBattleReport, career.profile, career.snapshot());
  dom.cardPreview.src = lastCardUrl;
  openModal(dom.cardModal);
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

let inviteFastAct = '', inviteFastAct2 = '', inviteCliText = '';

function syncModeControls(k) {
  const isCampaign = k === 'engine' || k === 'agent';
  if (dom.tacticBar) dom.tacticBar.style.display = isCampaign ? '' : 'none';
  if (dom.stageNote) dom.stageNote.style.display = isCampaign ? '' : 'none';
}

function bindOpponentUI() {
  syncModeControls(opponentKind);
  dom.oppgrid.querySelectorAll('.opt').forEach(card => {
    card.onclick = () => {
      audio.ui();
      const k = card.dataset.opp;
      opponentKind = k;
      dom.oppgrid.querySelectorAll('.opt').forEach(x => x.classList.toggle('sel', x === card));
      syncModeControls(k);
      dom.oppnote.textContent = tr('pickerSelected', {
        name: tr(OPP_NAME[k] || 'opponentEngine'),
        note: tr(OPP_NOTE[k] || 'noteEngine')
      });
    };
  });

  // 大厅首发军械 / 战区地图 / 赛制选择
  dom.loadoutBar.querySelectorAll('[data-w]').forEach(ch => {
    ch.onclick = () => {
      audio.ui();
      loadoutIndex = Number(ch.dataset.w) || 0;
      dom.loadoutBar.querySelectorAll('[data-w]').forEach(x => x.classList.toggle('sel', x === ch));
    };
  });
  dom.loadoutBar.querySelectorAll('[data-map]').forEach(ch => {
    ch.classList.toggle('sel', ch.dataset.map === currentMapId);
    ch.onclick = () => {
      audio.ui();
      switchMap(ch.dataset.map);
      dom.loadoutBar.querySelectorAll('[data-map]').forEach(x => x.classList.toggle('sel', x === ch));
    };
  });
  dom.loadoutBar.querySelectorAll('[data-bo]').forEach(ch => {
    ch.onclick = () => {
      audio.ui();
      duelBestOf = Number(ch.dataset.bo) || 1;
      dom.loadoutBar.querySelectorAll('[data-bo]').forEach(x => x.classList.toggle('sel', x === ch));
    };
  });
  dom.loadoutBar.querySelectorAll('[data-wing]').forEach(ch => {
    ch.onclick = () => {
      audio.ui();
      wingmanEnabled = ch.dataset.wing === '1';
      dom.loadoutBar.querySelectorAll('[data-wing]').forEach(x => x.classList.toggle('sel', x === ch));
    };
  });

  // AI 强度与战役关卡选择（大厅 & AI 单挑页双向同步）
  const syncDifficultyUI = (diffId) => {
    selectedDifficulty = getDifficulty(diffId).id;
    settings.difficulty = selectedDifficulty;
    saveSettings(settings);
    dom.tacticBar?.querySelectorAll('[data-diff]').forEach(x => x.classList.toggle('sel', x.dataset.diff === selectedDifficulty));
    dom.duelDiffPick?.querySelectorAll('[data-ddiff]').forEach(x => x.classList.toggle('sel', x.dataset.ddiff === selectedDifficulty));
    enemies?.setDifficulty(selectedDifficulty);
  };
  const syncStageUI = (stageId, syncMap = false) => {
    const stg = getStage(stageId);
    selectedStageId = stg.id;
    settings.stageId = stg.id;
    saveSettings(settings);
    dom.tacticBar?.querySelectorAll('[data-stage]').forEach(x => x.classList.toggle('sel', x.dataset.stage === stg.id));
    const rec = career.profile.stageRecords?.[stg.id];
    const recTxt = rec
      ? (stg.endless ? ` · 最佳波次 ${rec.bestWave}波` : rec.cleared ? ` · 已通关 (${rec.bestGrade})` : '')
      : '';
    if (dom.stageNote) dom.stageNote.textContent = `${stg.name}：${stg.desc}${recTxt}`;
    if (syncMap && stg.mapId && world && world.mapId !== stg.mapId) {
      switchMap(stg.mapId);
      dom.loadoutBar.querySelectorAll('[data-map]').forEach(x => x.classList.toggle('sel', x.dataset.map === stg.mapId));
    }
  };
  syncDifficultyUI(selectedDifficulty);
  syncStageUI(selectedStageId, false);

  dom.tacticBar?.querySelectorAll('[data-diff]').forEach(ch => {
    ch.onclick = () => { audio.ui(); syncDifficultyUI(ch.dataset.diff); };
  });
  dom.tacticBar?.querySelectorAll('[data-stage]').forEach(ch => {
    ch.onclick = () => { audio.ui(); syncStageUI(ch.dataset.stage, true); };
  });
  dom.duelDiffPick?.querySelectorAll('[data-ddiff]').forEach(el => {
    el.onclick = () => {
      audio.ui();
      syncDifficultyUI(el.dataset.ddiff);
      if (duel.source === 'engine') prepareDuelAI('engine');
    };
  });

  // 「AI 单挑」的对手来源：外部 Agent / 内置算法
  dom.sourcePick.querySelectorAll('[data-src]').forEach(el => {
    el.onclick = () => {
      audio.ui();
      duel.source = el.dataset.src;
      dom.sourcePick.querySelectorAll('[data-src]').forEach(x => x.classList.toggle('sel', x === el));
      prepareDuelAI(duel.source);
    };
  });

  // 内置算法战术人格选择
  dom.personaPick.querySelectorAll('[data-persona]').forEach(el => {
    el.onclick = () => {
      audio.ui();
      selectedPersona = el.dataset.persona;
      dom.personaPick.querySelectorAll('[data-persona]').forEach(x => x.classList.toggle('sel', x === el));
      if (duel.source === 'engine') prepareDuelAI('engine');
    };
  });

  // 观战机位切换
  dom.specCamBar.querySelectorAll('[data-cam]').forEach(btn => {
    btn.onclick = () => {
      audio.ui();
      setSpecCam(btn.dataset.cam);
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
  if (dom.copyFastAct) copy(dom.copyFastAct, () => inviteFastAct);
  if (dom.copyFastAct2) copy(dom.copyFastAct2, () => inviteFastAct2);
  if (dom.copyCli) copy(dom.copyCli, () => inviteCliText);
  if (dom.inviteOpenLLM) dom.inviteOpenLLM.onclick = () => { audio.ui(); dom.openLLM?.click(); };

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
    openRoom = null;
    dom.invite.classList.remove('on');
    if (typeof duel.pendingStart === 'function') {
      const fn = duel.pendingStart; duel.pendingStart = null; fn();
    } else deploy(true);
  };
}

function switchMap(mapId) {
  const cfg = getMapConfig(mapId);
  if (world && world.mapId === cfg.id) return;
  currentMapId = cfg.id;
  if (world) world.dispose();
  world = buildWorld(renderer, scene, quality, currentMapId);
  weaponScene.environment = scene.environment;
  if (post) post.sun.copy(world.sunPos);
  if (enemies) { enemies.spawns = world.spawns; enemies.reset(); enemies.active = false; }
  dom.objsub.textContent = `枫击 · ${cfg.sub}`;
}

let qmPoll = null;
async function loadPlazaRooms() {
  dom.plazaRooms.innerHTML = '<div style="font-size:11px;color:var(--dim);padding:10px 0">正在刷新公开房间…</div>';
  try {
    const d = await fetch(`${GATEWAY}/api/lobby/rooms`, { signal: AbortSignal.timeout(3500) }).then(r => r.json());
    if (!d.ok || !d.rooms?.length) {
      dom.plazaRooms.innerHTML = '<div style="font-size:11px;color:var(--dim);padding:10px 0">暂无进行中的公开 AI 对局，可在大厅发起一场「AI 对 AI · 观战」</div>';
      return;
    }
    dom.plazaRooms.innerHTML = '';
    for (const r of d.rooms) {
      const card = document.createElement('div');
      card.className = 'roomcard';
      card.innerHTML = `<div><b>${escHtml(r.red.name)} (${r.red.hp}HP) VS ${escHtml(r.blue.name)} (${r.blue.hp}HP)</b>
        <div class="rmeta">战区 ${escHtml(getMapConfig(r.map_id).short)} · 状态 ${escHtml(r.status)} · ${r.clock_sec}s</div></div>`;
      const btn = document.createElement('button');
      btn.textContent = '3D 观战';
      btn.onclick = () => { audio.ui(); closeModals(); switchMap(r.map_id); beginSpectate(r.match_id); };
      card.appendChild(btn);
      dom.plazaRooms.appendChild(card);
    }
  } catch (_) {
    dom.plazaRooms.innerHTML = '<div style="font-size:11px;color:var(--dim);padding:10px 0">接入服务离线，无法拉取广场房间</div>';
  }
}

async function startQuickMatch() {
  if (qmPoll) { clearInterval(qmPoll); qmPoll = null; }
  dom.qmStatus.textContent = '正在匹配在线对手（30Hz WebSocket）…';
  const enter = m => {
    if (qmPoll) { clearInterval(qmPoll); qmPoll = null; }
    closeModals();
    switchMap(m.map_id || currentMapId);
    const ds = new DuelSession(GATEWAY);
    ds.attach(m.match_id, m.seat, m.key);
    duel.session = ds; duel.seat = m.seat;
    beginDuelWith(new NetworkOpponent(ds, { name: m.opponent || '联机对手', kind: 'human' }));
  };
  try {
    const r = await fetch(`${GATEWAY}/api/duel/quickmatch`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ callsign: career.profile.callsign, map_id: currentMapId, best_of: duelBestOf })
    }).then(x => x.json());
    if (r.matched) { enter(r); return; }
    let waited = 0;
    qmPoll = setInterval(async () => {
      waited += 1.5;
      dom.qmStatus.textContent = `排队中（${Math.round(waited)}s）… 另一位点击快速匹配的玩家将立即与你开战`;
      try {
        const p = await fetch(`${GATEWAY}/api/duel/quickmatch`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ticket_id: r.ticket_id })
        }).then(x => x.json());
        if (p.matched) enter(p);
        else if (p.expired || waited >= 25) {
          clearInterval(qmPoll); qmPoll = null;
          dom.qmStatus.textContent = '匹配超时，当前无空闲真人对手；可直接点击「AI 单挑」开打';
        }
      } catch (_) {}
    }, 1500);
  } catch (_) {
    dom.qmStatus.textContent = '网关离线 · 请直接选择内置算法或本地 1v1';
  }
}

function setSpecCam(mode) {
  spec.camMode = mode;
  dom.specCamBar.querySelectorAll('[data-cam]').forEach(b => b.classList.toggle('sel', b.dataset.cam === mode));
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
    const llm = activeLLMPayload();
    const room = await session.createRoom({
      mode: 'elimination',
      seats: [
        { seat: 'player', kind: 'human', team: 'red', name: career.profile.callsign },
        { seat: agentSeat, kind: 'agent', team: 'blue', name: llm?.model || '来访 Agent', droneIndex: AGENT_DRONE_INDEX }
      ],
      colliders: world.colliders,
      totalToKill: 6,
      llm_config: llm
    });
    roomInfo = room;
    openRoom = { kind: 'match', id: room.match_id, token: room.close_token };
    const e = room.entries[agentSeat];
    configureInvitePage({
      title: tr('inviteTitle'), desc: tr('inviteDesc'),
      steps: ['1 复制免授权提示词或直连 URL', '2 发给任意 Agent（或启用托管大模型）', '3 点「开始部署」立即开战'],
      entryLabel: tr('inviteEntry'), entry: e.entry_url,
      prompt: e.prompt, showPrompt: true,
      fastAct: e.fast_act_url, cli: e.quick_cli || e.cli_snippet || '', showLLM: true,
      watch: room.spectator_url,
      seat: agentSeat, expire: fmtExpire(room.expires_at),
      status: llm ? `已启用托管大模型（${llm.model}）· 可直接点击「开始部署」` : tr('inviteWaiting')
    });

    matchState = createMatchState({
      matchId: room.match_id, mode: 'elimination',
      seats: [
        { seat: 'player', kind: 'human', team: 'red', name: career.profile.callsign },
        { seat: agentSeat, kind: 'agent', team: 'blue', name: '来访 Agent' }
      ],
      colliders: world.colliders, totalToKill: 6
    });
    agentDriver = new AgentDriver(agentSeat, room.lease_ms);
    enemies.detachDrivers();
    enemies.attachDriver(AGENT_DRONE_INDEX, agentDriver);

    joinPoll = setInterval(async () => {
      try {
        const st = await session.status();
        if (st.joined?.includes(agentSeat)) {
          dom.inviteStatus.textContent = tr('inviteJoined') + ' · ' + tr('inviteStart');
          addFeed(`<b>${tr('inviteJoined')}</b>`);
          stopJoinPoll();
        }
      } catch (_) {}
    }, 1000);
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
  inviteFastAct = cfg.fastAct || '';
  inviteFastAct2 = cfg.fastAct2 || '';
  inviteCliText = cfg.cli || '';
  if (dom.copyFastAct) dom.copyFastAct.style.display = inviteFastAct ? '' : 'none';
  if (dom.copyFastAct2) dom.copyFastAct2.style.display = inviteFastAct2 ? '' : 'none';
  if (dom.copyCli) dom.copyCli.style.display = inviteCliText ? '' : 'none';
  if (dom.inviteOpenLLM) dom.inviteOpenLLM.style.display = cfg.showLLM ? '' : 'none';
  dom.inviteEntryCard.style.display = cfg.hideCreds ? 'none' : '';
  dom.inviteWatchCard.style.display = cfg.hideCreds ? 'none' : '';
  dom.inviteWarnBar.style.display = cfg.hideCreds ? 'none' : '';
  dom.inviteSpectator.textContent = cfg.watch;
  dom.inviteSeat.textContent = `${tr('seatLabel')} ${cfg.seat}`;
  dom.inviteExpire.textContent = `${tr('expiresLabel')} ${cfg.expire}`;
  dom.inviteStatus.textContent = cfg.status;
  dom.sourcePick.classList.remove('on');
  dom.duelDiffPick?.classList.remove('on');
  dom.personaPick.classList.remove('on');
  dom.autoPick.classList.remove('on');
  dom.invitePromptCard2.style.display = 'none';
  dom.inviteStart.textContent = tr('inviteStart');
  dom.inviteStart.disabled = false;
  dom.boot.classList.remove('on');
  dom.invite.classList.add('on');
}

const fmtExpire = ts => new Date(ts).toLocaleTimeString('zh-CN');

async function prepareDuelHuman() {
  dom.deploy.disabled = true;
  const ds = new DuelSession(GATEWAY);
  if (!await ds.ping()) {
    dom.deploy.disabled = false;
    dom.oppnote.textContent = tr('inviteGatewayOff') + ' · 已切换为「AI 单挑 / 内置算法」';
    beginDuelWith(new LocalOpponent({ persona: selectedPersona, difficulty: selectedDifficulty, colliders: world.colliders }));
    return;
  }
  try {
    const room = await ds.createRoom({
      guest_kind: 'human', host_name: career.profile.callsign, guest_name: '朋友',
      best_of: duelBestOf, map_id: currentMapId
    });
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

function showDuelSourcePicker() {
  configureInvitePage({
    title: tr('duelSourceTitle'), desc: tr('duelAIDesc'),
    steps: ['1 选择对手来源', '2 外部 Agent 复制提示词 · 内置算法可选战术人格', '3 点「开始部署」'],
    entryLabel: '专属入口', entry: '选择上方来源后生成…',
    prompt: '', showPrompt: false, watch: '—',
    seat: 'blue（对手）', expire: '—',
    status: '请先在上方选择对手来源', hideCreds: true
  });
  dom.sourcePick.classList.add('on');
  dom.sourcePick.querySelectorAll('[data-src]').forEach(x => x.classList.remove('sel'));
  dom.copyEntry.textContent = tr('copyEntry');
  duel.pendingStart = null;
}

async function prepareDuelAI(src) {
  if (src === 'engine') {
    const p = AI_PERSONAS[selectedPersona] || AI_PERSONAS.sentinel;
    const d = getDifficulty(selectedDifficulty);
    configureInvitePage({
      title: tr('duelSourceTitle'), desc: tr('duelSourceEngineDesc'),
      steps: ['1 已选内置算法', '2 选择下方强度与战术人格', '3 点「开始部署」直接开打'],
      entryLabel: '对手来源', entry: `${tr('duelSourceEngine')} · ${p.name} · ${d.label}`,
      prompt: '', showPrompt: false, watch: '本地模拟，无观战页',
      seat: 'blue（对手）', expire: '—',
      status: `已选内置算法（${p.name} · ${d.label}） · 点「开始部署」即可开打（离线可玩）`,
      hideCreds: true
    });
    dom.sourcePick.classList.add('on');
    dom.duelDiffPick?.classList.add('on');
    dom.personaPick.classList.add('on');
    dom.sourcePick.querySelectorAll('[data-src]').forEach(x => x.classList.toggle('sel', x.dataset.src === 'engine'));
    dom.duelDiffPick?.querySelectorAll('[data-ddiff]').forEach(x => x.classList.toggle('sel', x.dataset.ddiff === selectedDifficulty));
    dom.copyEntry.textContent = tr('copyEntry');
    duel.pendingStart = () => beginDuelWith(new LocalOpponent({
      persona: selectedPersona, difficulty: selectedDifficulty, colliders: world.colliders, bestOf: duelBestOf
    }));
    return;
  }

  dom.deploy.disabled = true;
  const as = new AgentSession(GATEWAY, { onError: () => {} });
  if (!await as.ping()) {
    dom.deploy.disabled = false;
    dom.inviteStatus.textContent = tr('inviteGatewayOff') + ' · 已可改用内置算法';
    return;
  }
  try {
    const llm = activeLLMPayload();
    const agentLabel = llm?.model || '外部 Agent';
    const room = await as.createRoom({
      mode: 'duel',
      seats: [
        { seat: 'player', kind: 'human', team: 'red', name: career.profile.callsign },
        { seat: 'blue', kind: 'agent', team: 'blue', name: agentLabel }
      ],
      colliders: world.colliders, totalToKill: 1,
      llm_config: llm,
      mode_cn: `1v1 对决（BO${duelBestOf}）`,
      rules_cn: '这是 1v1 对决：你与红方各有独立血条，先把对方打到 0 血者获胜。你只需提交高层战术意图，底层引擎自动执行碰撞避障与瞄准交火；意图动作租约 5 秒，到期自动固守。'
    });
    openRoom = { kind: 'match', id: room.match_id, token: room.close_token };
    const e = room.entries.blue;
    configureInvitePage({
      title: tr('inviteTitle'), desc: tr('duelSourceAgentDesc'),
      steps: ['1 复制免授权提示词或直连 URL', '2 发给对方 Agent（或启用托管大模型）', '3 入座后点「开始部署」开战'],
      entryLabel: '专属入口 · 仅蓝方可见', entry: e.entry_url,
      prompt: e.prompt, showPrompt: true,
      fastAct: e.fast_act_url, cli: e.quick_cli || e.cli_snippet || '', showLLM: true,
      watch: room.spectator_url,
      seat: 'blue', expire: fmtExpire(room.expires_at),
      status: llm ? `已启用托管大模型（${llm.model}）· 点「开始部署」直接开打` : tr('inviteWaiting')
    });
    dom.sourcePick.classList.add('on');
    dom.sourcePick.querySelectorAll('[data-src]').forEach(x => x.classList.toggle('sel', x.dataset.src === 'agent'));
    dom.copyEntry.textContent = tr('copyEntry');
    duel.pendingStart = () => beginDuelWith(new AgentOpponent({
      session: as, room, colliders: world.colliders, name: agentLabel, bestOf: duelBestOf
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
  matchState = null; agentDriver = null;
  enemies.detachDrivers();
  if (duel.soldier) duel.soldier.dispose();
  duel.soldier = new Soldier(scene, assets.M, {
    team: duel.seat === 'blue' ? 'red' : 'blue',
    name: opponent.name || '对手'
  });
  duel.soldier.snap(0, duel.seat === 'blue' ? 9.2 : -7.6, 0);
  dom.duelBarWrap.classList.add('on');
  dom.invite.classList.remove('on');
  try { duel.opponent?.start?.(); } catch (_) {}
  deploy(true);
}

async function joinDuelAsGuest() {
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

async function createAutoDuel() {
  dom.inviteStart.disabled = true;
  dom.inviteStatus.textContent = tr('autoDuelCreating');
  try {
    const r = await fetch(`${GATEWAY}/api/auto-duel`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        red_kind: autoSources.red, blue_kind: autoSources.blue,
        red_name: autoSources.red === 'agent' ? (activeLLMPayload()?.model || '红方 Agent') : '红方算法',
        blue_name: autoSources.blue === 'agent' ? (activeLLMPayload()?.model || '蓝方 Agent') : '蓝方算法',
        llm_red: autoSources.red === 'agent' ? activeLLMPayload() : null,
        llm_blue: autoSources.blue === 'agent' ? activeLLMPayload() : null,
        map_id: currentMapId,
        colliders: world.colliders, duration_sec: 90
      })
    }).then(x => x.json());
    if (!r.ok) throw new Error(r.error || '创建失败');
    openRoom = { kind: 'match', id: r.match_id, token: r.close_token };
    const eR = r.entries?.red, eB = r.entries?.blue;
    dom.inviteEntryLabel.textContent = eR ? tr('autoDuelEntryLabel') : '红方来源';
    dom.inviteEntry.textContent = eR ? eR.entry_url : tr('autoDuelEngineNote');
    dom.invitePromptCard.style.display = eR ? '' : 'none';
    inviteFastAct = eR?.fast_act_url || '';
    inviteFastAct2 = eB?.fast_act_url || '';
    inviteCliText = eR?.quick_cli || eR?.cli_snippet || '';
    if (dom.copyFastAct) dom.copyFastAct.style.display = inviteFastAct ? '' : 'none';
    if (dom.copyFastAct2) dom.copyFastAct2.style.display = inviteFastAct2 ? '' : 'none';
    if (dom.copyCli) dom.copyCli.style.display = inviteCliText ? '' : 'none';
    if (dom.inviteOpenLLM) dom.inviteOpenLLM.style.display = (eR || eB) ? '' : 'none';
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

function beginSpectate(matchId) {
  stopDuelPoll(); stopJoinPoll();
  duel.active = false; matchState = null; agentDriver = null;
  enemies.detachDrivers(); enemies.active = false; enemies.clear();
  if (duel.soldier) { duel.soldier.dispose(); duel.soldier = null; }
  spec.active = true; spec.matchId = matchId;
  spec.finished = false; spec.view = null;
  spec.lastEventTick = -1; spec.sawFirstView = false;
  spec.orbitYaw = .6; spec.orbitPitch = .42; spec.radius = 13; spec.waitSince = 0;
  setSpecCam('orbit');
  spec.soldiers = {
    red: new Soldier(scene, assets.M, { team: 'red', name: '红方' }),
    blue: new Soldier(scene, assets.M, { team: 'blue', name: '蓝方' })
  };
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
  // 优先走 10Hz 原生 WebSocket 实时推送，断线或受阻时自动降级 HTTP 轮询
  if (typeof WebSocket !== 'undefined' && spec.matchId) {
    try {
      const origin = GATEWAY || location.origin;
      const wsUrl = `${origin.replace(/^http/, 'ws')}/ws/spectate/${encodeURIComponent(spec.matchId)}`;
      const ws = new WebSocket(wsUrl);
      spec.ws = ws;
      ws.onopen = () => { spec.wsReady = true; spec.pollFails = 0; };
      ws.onmessage = e => {
        try {
          const v = JSON.parse(e.data);
          if (v && v.ok) { spec.view = v; spec.pollFails = 0; spec.lastPollError = null; }
        } catch (_) {}
      };
      ws.onerror = () => { spec.wsReady = false; };
      ws.onclose = () => { spec.wsReady = false; if (spec.ws === ws) spec.ws = null; };
    } catch (_) {}
  }
  const fetchOnce = async () => {
    if (spec.wsReady && spec.ws?.readyState === 1 && spec.view) return;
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
    if (spec.pollFails >= 3) spectateFailed();
  };
  fetchOnce();
  spec.poll = setInterval(fetchOnce, 500);
}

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
function stopSpectatePoll() {
  if (spec.poll) { clearInterval(spec.poll); spec.poll = null; }
  spec.wsReady = false;
  if (spec.ws) { try { spec.ws.close(); } catch (_) {} spec.ws = null; }
}

function addSpecFeed(html) {
  const e = document.createElement('div'); e.className = 'fe'; e.innerHTML = html;
  dom.specFeed.prepend(e);
  setTimeout(() => e.remove(), 3800);
  while (dom.specFeed.children.length > 6) dom.specFeed.lastChild.remove();
}

function updateSpectate(dt) {
  const redSol = spec.soldiers?.red, blueSol = spec.soldiers?.blue;
  if (spec.camMode === 'top') {
    camera.position.set(0, 21.5, .01);
    camera.lookAt(0, 0, 0);
    camera.fov = 66;
  } else if ((spec.camMode === 'red' && redSol) || (spec.camMode === 'blue' && blueSol)) {
    const focus = spec.camMode === 'red' ? redSol : blueSol;
    const p = focus.group.position;
    const yaw = focus.group.rotation.y;
    camera.position.set(p.x - Math.sin(yaw) * 3.8, 2.75, p.z - Math.cos(yaw) * 3.8);
    camera.lookAt(p.x + Math.sin(yaw) * 4, 1.35, p.z + Math.cos(yaw) * 4);
    camera.fov = 66;
  } else {
    if (!spec.dragging) spec.orbitYaw += dt * .12;
    const mid = tmpV.set(0, 0, 0);
    let n = 0;
    for (const sol of Object.values(spec.soldiers || {})) { mid.add(sol.group.position); n++; }
    if (n) mid.multiplyScalar(1 / n);
    mid.y = 1.4;
    const pitch = clamp(spec.orbitPitch, .12, 1.2), r = spec.radius;
    camera.position.set(
      mid.x + Math.sin(spec.orbitYaw) * Math.cos(pitch) * r,
      mid.y + Math.sin(pitch) * r,
      mid.z + Math.cos(spec.orbitYaw) * Math.cos(pitch) * r
    );
    camera.lookAt(mid);
    camera.fov = 62;
  }
  camera.updateProjectionMatrix();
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

  if (!spec.sawFirstView) {
    spec.sawFirstView = true;
    spec.lastEventTick = Math.max(-1, ...(v.events || []).map(e => e.tick));
  } else {
    for (const e of v.events || []) {
      if (e.tick <= spec.lastEventTick) continue;
      if (e.type === 'fire') {
        const sol = spec.soldiers?.[e.by];
        if (sol?.alive) {
          sol.fireFlash();
          effects.burst(sol.muzzlePos(), new THREE.Vector3(0, 1, 0),
            new THREE.Color(1, .55, .2), 8, 2.4, .03, .25, 0);
          audio.enemyShot(sol.muzzlePos());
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
    if (dom[pre + 'Thought']) setText(dom[pre + 'Thought'], sv.thought || '战术推演待机中…');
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

function updateDuel(dt) {
  const self = {
    x: camera.position.x, z: camera.position.z, y: camera.position.y,
    yaw: player.yaw, pitch: player.pitch,
    vx: player.vel.x, vz: player.vel.z,
    firing: !!mouse.down && !player.reloading,
    reloading: !!player.reloading,
    grenades: grenades.map(g => ({ x: g.pos.x, z: g.pos.z }))
  };
  const v = duel.opponent?.tick(dt, self);
  if (v) duel.view = v;
  const view = duel.view;
  if (!view) return;

  if (duel.soldier) {
    if (view.opponent?.pose)
      duel.soldier.setPose(view.opponent.pose.x, view.opponent.pose.z, view.opponent.pose.yaw, view.opponent.pose.crouch || 0);
    duel.soldier.setHp(view.opponent?.hp ?? 100);
    if (view.opponent?.alive === false) duel.soldier.die();
    duel.soldier.update(dt, t);
  }

  const hp = view.self?.hp ?? 100;
  player.hp = hp;
  if (hp < duel.lastSelfHp) duelDamage(duel.lastSelfHp - hp, duel.soldier?.group.position);
  duel.lastSelfHp = hp;
  duel.selfHp = hp;

  for (const e of view.events || []) {
    if (e.type === 'opponent_fire' && duel.soldier?.alive) {
      const from = duel.soldier.muzzlePos();
      duel.soldier.fireFlash();
      if (e.to) effects.tracer(from, new THREE.Vector3(e.to.x, e.to.y, e.to.z));
      effects.burst(from, new THREE.Vector3(0, 1, 0),
        new THREE.Color(1, .55, .2), 8, 2.4, .03, .25, 0);
      audio.enemyShot(from);
    } else if (e.type === 'round_end') {
      // BO3 / BO5 回合切换：满血复位位置并播报比分
      const won = e.winner === duel.seat;
      const rs = e.scores?.red ?? 0, bs = e.scores?.blue ?? 0;
      dom.roundTitle.textContent = won ? `第 ${e.round - 1} 回合获胜` : `第 ${e.round - 1} 回合失利`;
      dom.roundSub.textContent = `红 ${rs} : ${bs} 蓝 · 进入第 ${e.round} 回合`;
      dom.roundBanner.classList.add('on');
      roundBannerT = 2.4;
      const sp = duel.seat === 'blue' ? world.mapConfig.blueSpawn : world.mapConfig.redSpawn;
      player.pos.set(sp[0], 0, sp[1]); player.feetY = 0; player.vy = 0;
      player.armor = 100; duel.lastSelfHp = 100;
      audio.supply();
    }
  }

  if (!duel.finished) {
    if (view.self?.alive === false) endDuel(false);
    else if (view.status === 'resolved') endDuel(view.winner === duel.seat);
  }
}

function duelDamage(d, sourcePos = null) {
  damageT = .85;
  if (sourcePos) { dmgArcPos = sourcePos.clone(); dmgArcT = .9; }
  audio.hurt();
  addFeed(tr('feedDuelIncoming', { dmg: Math.round(d) }));
  player.armor = Math.max(0, player.armor - d * .45);
}

function endDuel(win) {
  duel.finished = true;
  if (win) player.kills = Math.max(1, player.kills);
  try { duel.opponent?.finish?.(win); } catch (_) {}
  endGame(win);
}

function clearGrenades() {
  for (const g of grenades) scene.remove(g.mesh);
  grenades.length = 0;
}

function clearWingmen() {
  if (allyWing) { allyWing.dispose(); allyWing = null; }
  if (enemyWing) { enemyWing.dispose(); enemyWing = null; }
  dom.wingmanHud.classList.remove('on');
}

function issueWingmanOrder(ord) {
  if (!allyWing || !allyWing.alive) return;
  const info = allyWing.setOrder(ord);
  if (!info) return;
  audio.ui();
  addFeed(`<b>[僚机 · 猎隼]</b> ${info.radio}`);
  dom.wingOrders.querySelectorAll('[data-ord]').forEach(el =>
    el.classList.toggle('sel', el.dataset.ord === ord));
}

function updateWingmen(dt) {
  if (!allyWing) return;
  // 构建友方僚机的攻击目标清单
  const targets = [];
  if (duel.active) {
    if (duel.soldier?.alive && duel.opponent) {
      targets.push({
        id: 'opp', pos: duel.soldier.group.position, alive: duel.soldier.alive,
        onHit: (dmg, pt) => {
          duel.opponent.reportHit?.(dmg);
          duel.soldier.hitFlash();
          effects.impact(pt, new THREE.Vector3(0, 1, 0), 'metal');
        }
      });
    }
    if (enemyWing?.alive) {
      targets.push({
        id: 'ewing', pos: enemyWing.pos, alive: enemyWing.alive,
        onHit: (dmg, pt) => { enemyWing.damage(dmg); effects.impact(pt, new THREE.Vector3(0, 1, 0), 'metal'); }
      });
    }
  } else {
    for (const d of enemies.drones) {
      if (d.dead) continue;
      targets.push({
        id: 'd' + d.index, pos: d.group.position, alive: !d.dead,
        onHit: (dmg, pt) => {
          const hitMesh = d.hitMeshes[0];
          if (hitMesh) enemies.hit(hitMesh, pt, new THREE.Vector3(0, 1, 0), dmg);
        }
      });
    }
  }
  allyWing.update(dt, t, player.pos, targets, effects, audio);
  setText(dom.wingHp, String(Math.round(allyWing.hp)));
  dom.wingBar.style.width = Math.max(0, allyWing.hp) + '%';
  setText(dom.wingThink, allyWing.thought);

  if (enemyWing && duel.active && duel.soldier) {
    const eTargets = [{
      id: 'player', pos: camera.position, alive: player.alive,
      onHit: (dmg) => { if (duel.opponent?.isLocal) duelDamage(dmg * .65, enemyWing.pos); }
    }];
    if (allyWing.alive) eTargets.push({ id: 'ally', pos: allyWing.pos, alive: allyWing.alive, onHit: dmg => allyWing.damage(dmg) });
    enemyWing.update(dt, t, duel.soldier.group.position, eTargets, effects, audio);
  }
}

/* ---------------- 3D 战局录像回放引擎 ---------------- */
function beginReplay(rep) {
  if (!rep || !rep.frames?.length) return;
  closeModals();
  stopDuelPoll(); stopJoinPoll(); stopSpectatePoll();
  clearGrenades(); clearWingmen();
  duel.active = false; matchState = null; agentDriver = null;
  enemies.detachDrivers(); enemies.active = false; enemies.clear();
  if (duel.soldier) { duel.soldier.dispose(); duel.soldier = null; }
  switchMap(rep.meta.mapId || 'section07');

  clearReplayActors();
  replayState.active = true; replayState.data = rep;
  replayState.cursor = 0; replayState.paused = false; replayState.speed = 1;
  replayState.camMode = 'orbit'; replayState.lastFrameIdx = -1;
  replayState.playerActor = new Soldier(scene, assets.M, { team: 'red', name: career.profile.callsign });

  dom.boot.classList.remove('on'); dom.over.classList.remove('on');
  dom.pause.classList.remove('on'); dom.hud.classList.remove('on');
  dom.specHud.classList.remove('on'); dom.replayHud.classList.add('on');
  dom.replayMeta.textContent = `${rep.meta.modeCn} · ${getMapConfig(rep.meta.mapId).short} · 对手 ${rep.meta.opponent} · ${rep.meta.win ? '胜利' : '战败'}`;
  dom.replayPlayBtn.textContent = '暂停'; dom.replaySpeedBtn.textContent = '1.0x';
  document.querySelectorAll('[data-rcam]').forEach(b => b.classList.toggle('sel', b.dataset.rcam === 'orbit'));
  state = 'replay';
}

function clearReplayActors() {
  if (replayState.playerActor) { replayState.playerActor.dispose(); replayState.playerActor = null; }
  for (const a of replayState.actors.values()) a.dispose();
  replayState.actors.clear();
}

function updateReplay(dt) {
  const rep = replayState.data;
  if (!rep || !rep.frames.length) return;
  const maxIdx = rep.frames.length - 1;
  if (!replayState.paused) {
    replayState.cursor = Math.min(maxIdx, replayState.cursor + dt * 10 * replayState.speed);
    if (replayState.cursor >= maxIdx) {
      replayState.paused = true; dom.replayPlayBtn.textContent = '重播';
    }
  }
  const idx = Math.min(maxIdx, Math.floor(replayState.cursor));
  const f = rep.frames[idx];
  const [px, py, pz, pyaw, ppitch, php] = f.p;

  const pa = replayState.playerActor;
  if (pa) {
    pa.setPose(px, pz, pyaw + Math.PI);
    pa.group.position.y = py;
    pa.setHp(php);
    pa.group.visible = replayState.camMode !== 'pov';
    pa.update(dt, t);
  }

  for (const u of f.u) {
    const [uid, uteam, ux, uy, uz, uyaw, uhp, ualive] = u;
    let act = replayState.actors.get(uid);
    if (!act) {
      act = new Soldier(scene, assets.M, { team: uteam === 'red' ? 'red' : 'blue', name: uid });
      act.snap(ux, uz, uyaw);
      replayState.actors.set(uid, act);
    }
    act.setPose(ux, uz, uyaw);
    act.setHp(uhp);
    if (!ualive) act.die();
    act.update(dt, t);
  }

  // 回放关键事件（开火/爆炸/EMP）
  if (idx !== replayState.lastFrameIdx) {
    replayState.lastFrameIdx = idx;
    for (const ev of f.ev || []) {
      if (ev.type === 'fire' && pa) { pa.fireFlash(); audio.gunshot(ev.w || 'mk18'); }
      else if (ev.type === 'explosion' && ev.p) { effects.explosion(new THREE.Vector3(...ev.p)); audio.explosion(); }
      else if (ev.type === 'emp' && ev.p) { effects.emp(new THREE.Vector3(...ev.p)); audio.emp(); }
    }
  }

  // 相机机位：自由环绕 / 主视角重播 / 战术俯视
  weapon.root.visible = false;
  if (replayState.camMode === 'pov') {
    camera.position.set(px, py + 1.68, pz);
    camera.rotation.set(ppitch, pyaw, 0, 'YXZ');
    camera.fov = settings.fov || 74;
  } else if (replayState.camMode === 'top') {
    camera.position.set(0, 21.5, .01);
    camera.lookAt(0, 0, 0); camera.fov = 66;
  } else {
    replayState.orbitYaw += dt * .16;
    const r = replayState.radius, p = replayState.orbitPitch;
    camera.position.set(px + Math.sin(replayState.orbitYaw) * Math.cos(p) * r,
      2.2 + Math.sin(p) * r, pz + Math.cos(replayState.orbitYaw) * Math.cos(p) * r);
    camera.lookAt(px, py + 1.3, pz); camera.fov = 64;
  }
  camera.updateProjectionMatrix();

  dom.replaySeek.value = String(maxIdx ? Math.round((replayState.cursor / maxIdx) * 100) : 0);
  setText(dom.replayTime, `${(replayState.cursor * .1).toFixed(1)}s / ${(maxIdx * .1).toFixed(1)}s`);
}

function exitReplay() {
  replayState.active = false; replayState.data = null;
  clearReplayActors();
  dom.replayHud.classList.remove('on');
  backToBoot();
}

function backToBoot() {
  state = 'boot';
  closeModals();
  closeOpenRoom();
  clearGrenades();
  clearWingmen();
  clearReplayActors();
  replayState.active = false; dom.replayHud.classList.remove('on');
  duel.active = false; duel.finished = false; duel.pendingStart = null;
  duel.seat = 'red'; duel.view = null; duel.selfHp = 100; duel.lastSelfHp = 100;
  stopDuelPoll(); stopJoinPoll(); stopSpectatePoll();

  if (spec.soldiers) { for (const sol of Object.values(spec.soldiers)) sol.dispose(); spec.soldiers = null; }
  spec.active = false; spec.finished = false; spec.view = null; spec.matchId = null;
  if (duel.soldier) { duel.soldier.dispose(); duel.soldier = null; }
  try { duel.opponent?.dispose?.(); } catch (_) {}
  duel.opponent = null; duel.session = null;

  matchState = null; agentDriver = null; roomInfo = null;
  enemies.detachDrivers();
  enemies.clear();
  enemies.active = false;
  dom.feed.innerHTML = '';
  dom.scope.classList.remove('on');
  dom.touchHud.classList.remove('on');

  dom.duelBarWrap.classList.remove('on');
  dom.duelGuestBanner.classList.remove('on');
  dom.specHud.classList.remove('on'); dom.specBanner.classList.remove('on');
  dom.oppHud.classList.remove('on'); dom.oppHud.classList.remove('warn');
  dom.over.classList.remove('on'); dom.pause.classList.remove('on');
  dom.invite.classList.remove('on');
  dom.hud.classList.remove('on'); dom.boot.classList.add('on');
  dom.cross.style.opacity = '0';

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
  updateLobbyProfile();

  if (/[?&](duel|spectate)=/.test(location.search)) {
    const q = new URLSearchParams(location.search);
    q.delete('duel'); q.delete('seat'); q.delete('k'); q.delete('spectate');
    const qs = q.toString();
    history.replaceState(null, '', location.pathname + (qs ? '?' + qs : ''));
  }
  targetFade = 1;
}

/* 对局状态同步 */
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
function lockPointer() {
  try {
    const p = canvas.requestPointerLock?.();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch (_) {}
}

function switchWeapon(idx, silent = false) {
  if (idx < 0 || idx >= ARSENAL.length) return;
  if (idx === player.weaponIdx && !silent) return;
  player.weapons[player.weaponIdx].ammo = player.ammo;
  player.weapons[player.weaponIdx].reserve = player.reserve;
  if (idx !== player.weaponIdx) player.lastWeaponIdx = player.weaponIdx;
  player.weaponIdx = idx;
  const w = curWeapon();
  const s = player.weapons[idx];
  player.ammo = s.ammo; player.reserve = s.reserve; player.magSize = w.mag;
  player.reloading = false; player.reloadT = 0; player.fireT = .18;
  dom.reloadbar.style.display = 'none';
  weapon.endReload();
  weapon.setVariant(w.id);
  weapon.draw();
  setText(dom.wname, `${w.name} · ${w.caliber}`);
  setText(dom.firemode, `${w.mode} · ${w.rpm} 发/分`);
  dom.weaponDock.querySelectorAll('[data-slot]').forEach(el =>
    el.classList.toggle('sel', Number(el.dataset.slot) === idx));
  if (!silent) audio?.ui?.();
}

function applyCrosshairColor(hex) {
  if (!dom.cross) return;
  dom.cross.querySelectorAll('.b').forEach(el => { el.style.background = hex || '#f0f4f0'; });
}

function deploy(restart = false) {
  audio.init(); audio.resume();
  audio.setMix({ volume: settings.volume, sfxVolume: settings.sfxVolume, ambienceVolume: settings.ambienceVolume, muted: settings.muted });
  applyCrosshairColor(settings.crosshairColor);
  closeModals();
  if (restart) {
    clearGrenades();
    clearWingmen();
    world.resetBarrels();
    Object.assign(player, {
      pos: new THREE.Vector3(0, 0, 9.2), vel: new THREE.Vector3(),
      yaw: 0, pitch: -0.02, roll: 0, feetY: 0, vy: 0, grounded: true,
      crouch: 0, sprint: false, bob: 0, landing: 0,
      hp: 100, armor: 100, alive: true,
      weapons: makeWeaponSlots(), grenades: MAX_GRENADES,
      reloading: false, reloadT: 0, fireT: 0, ads: 0,
      shots: 0, hits: 0, headshots: 0, damageDealt: 0, kills: 0, score: 0,
      streak: 0, streakT: 0, streakBannerT: 0, recoilPitch: 0, recoilYaw: 0
    });
    matchStartT = t;
    switchWeapon(loadoutIndex, true);
    if (duel.active && duel.seat === 'blue') {
      player.pos.set(2.4, 0, -7.6);
      player.yaw = Math.PI;
    }
    if (duel.active) enemies.clear();
    else {
      enemies.configureStage(getStage(selectedStageId), selectedDifficulty, opponentKind === 'agent' || !!agentDriver);
      enemies.reset();
    }
    scoreTracker.reset(getDifficulty(selectedDifficulty).scoreMul);
    wavesCleared = 0; bossKillsThisMatch = 0;
    dom.bossHud?.classList.remove('on');
    dom.comboWrap?.classList.remove('on');
    if (dom.scorePop) dom.scorePop.innerHTML = '';
    const stg = getStage(selectedStageId);
    if (dom.objKicker) dom.objKicker.textContent = duel.active ? '对决 // 1v1' : `${stg.short} · ${getDifficulty(selectedDifficulty).label}`;
    if (wingmanEnabled) {
      allyWing = new Wingman(scene, assets.M, { team: 'red', name: '猎隼 · 僚机', colliders: world.colliders });
      dom.wingmanHud.classList.add('on');
      if (duel.active && duel.opponent?.isLocal) {
        enemyWing = new Wingman(scene, assets.M, { team: 'blue', name: '铁鸦 · 敌僚机', colliders: world.colliders });
      }
    }
    recorder.start({
      mapId: world.mapId,
      mode: duel.active ? 'duel-ai' : opponentKind,
      modeCn: duel.active ? '1v1 对决' : '清剿战',
      opponent: duel.active ? (duel.opponent?.name || '对手') : (agentDriver ? '来访 Agent' : tr('swarmName'))
    });
    dom.feed.innerHTML = '';
    dom.dmgNums.innerHTML = '';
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
  dom.scope.classList.remove('on');
  if (dom.pauseBright) { dom.pauseBright.value = settings.brightness; dom.pauseBrightVal.textContent = Math.round(settings.brightness * 100) + '%'; }
  if (dom.pauseVol) { dom.pauseVol.value = settings.volume; dom.pauseVolVal.textContent = Math.round(settings.volume * 100) + '%'; }
  dom.pause.classList.add('on');
  dom.cross.style.opacity = '0';
  dom.restart.style.display = duel.active ? 'none' : '';
  dom.lobbybtn.textContent = tr('lobbyBack');
  document.exitPointerLock?.();
}

function resumeGame() {
  if (state !== 'paused') return;
  closeModals();
  state = 'playing';
  dom.pause.classList.remove('on');
  dom.cross.style.opacity = '1';
  lockPointer();
}

/* ---------------- 结算页胜利 Star 邀约（场景化求 Star，适度不骚扰） ----------------
   · 只在胜利结算出现（1v1 对战与代打观战不打扰）
   · 两次出现至少间隔 1 天；关闭或点过 Star 后 30 天内不再出现
   · 星数仍由 renderStarBadges() 回填，拿不到就是「—」；里程碑行随星数更新 */
function renderEndStarInvite(win, duel) {
  const slot = dom.endStarSlot;
  lastInviteState = null;
  if (!slot) return;
  if (!win || duel) { slot.innerHTML = ''; return; }
  let show = true;
  try {
    const off = Number(localStorage.getItem(STAR_INVITE_OFF) || 0);
    const last = Number(localStorage.getItem(STAR_INVITE_KEY) || 0);
    if (off && Date.now() < off) show = false;
    if (last && Date.now() - last < 864e5) show = false;
    if (show) localStorage.setItem(STAR_INVITE_KEY, String(Date.now()));
  } catch (_) {}
  if (!show) { slot.innerHTML = ''; return; }
  slot.innerHTML = `
    <div class="endstar" id="endStarCta">
      <span class="es-ico" aria-hidden="true">★</span>
      <div class="es-copy"><b></b><span></span></div>
      <a class="es-btn" href="${REPO_URL}" target="_blank" rel="noopener">
        <span aria-hidden="true">★</span><span></span><span class="star-count mono" data-star-count>—</span>
      </a>
      <button class="es-close" type="button">×</button>
    </div>`;
  const box = slot.querySelector('#endStarCta');
  lastInviteState = { win: true, duel: false, tapped: false };
  box.querySelector('.es-close').onclick = () => {
    try { localStorage.setItem(STAR_INVITE_OFF, String(Date.now() + 30 * 864e5)); } catch (_) {}
    slot.innerHTML = '';
    lastInviteState = null;
  };
  box.querySelector('.es-btn').addEventListener('click', () => {
    try {
      localStorage.setItem(STAR_INVITE_OFF, String(Date.now() + 30 * 864e5));
      localStorage.setItem(STAR_TAP_KEY, JSON.stringify({ at: Date.now() }));
    } catch (_) {}
    if (lastInviteState) lastInviteState.tapped = true;
    applyEndStarLang();
  });
  applyEndStarLang();
  renderStarBadges();
}

function applyEndStarLang() {
  const slot = dom.endStarSlot;
  if (!slot || !lastInviteState) return;
  const box = slot.querySelector('#endStarCta');
  if (!box) return;
  const tapped = !!lastInviteState.tapped;
  const title = box.querySelector('.es-copy b');
  const sub = box.querySelector('.es-copy span');
  const btnTxt = box.querySelector('.es-btn span:nth-of-type(2)');
  if (title) title.textContent = tr(tapped ? 'endStarThanks' : 'endStarTitle');
  if (sub) sub.textContent = tapped ? '' : tr('endStarSub');
  if (btnTxt) btnTxt.textContent = tr('endStarBtn');
  const close = box.querySelector('.es-close');
  if (close) close.setAttribute('aria-label', tr('endStarClose'));
}

function endGame(win) {
  if (state === 'over') return;
  state = 'over';
  enemies.active = false;
  mouse.down = false; mouse.right = false;
  dom.scope.classList.remove('on');
  dom.touchHud.classList.remove('on');
  document.exitPointerLock?.();
  targetFade = .35;
  dom.hud.classList.remove('on');
  dom.cross.style.opacity = '0';

  const D = duel.active;
  const title = tr(D ? (win ? 'duelWinTitle' : 'duelLoseTitle') : (win ? 'endWinTitle' : 'endLoseTitle'));
  dom.endkicker.textContent = tr(D ? (win ? 'duelWinKicker' : 'duelLoseKicker') : (win ? 'endWinKicker' : 'endLoseKicker'));
  dom.endtitle.textContent = title;
  dom.endtitle.style.color = win ? '#e0a458' : '#d64b3c';
  dom.endmsg.textContent = tr(D ? (win ? 'duelWinMsg' : 'duelLoseMsg') : (win ? 'endWinMsg' : 'endLoseMsg'));
  dom.again.textContent = D ? tr('duelBackBtn') : tr('redeploy');
  dom.lobbyendbtn.style.display = D ? 'none' : '';
  dom.lobbyendbtn.textContent = tr('lobbyBack');

  if (matchState) {
    matchState.status = MatchStatus.RESOLVED;
    matchState.resolvedReason = win ? '任务完成' : '玩家阵亡';
    session.finish(matchState, '对局结束，请进入赛后交流').catch(() => {});
  }

  const accPct = player.shots ? Math.round(player.hits / player.shots * 100) : 0;
  const stg = getStage(selectedStageId);
  const diff = getDifficulty(selectedDifficulty);
  const durSec = Math.max(1, Math.round(t - matchStartT));
  const effWin = win || (!D && stg.endless && wavesCleared >= 1);
  const fin = scoreTracker.finalize({
    win: effWin,
    durationSec: durSec,
    parTime: D ? 45 : (agentDriver ? 50 : stg.parTime),
    shots: player.shots,
    hits: player.hits,
    hp: player.hp,
    armor: player.armor,
    wavesCleared,
    isDuel: D
  });
  player.score = fin.finalScore;

  dom.endkills.textContent = player.kills;
  dom.endscore.textContent = String(fin.finalScore).padStart(6, '0');
  dom.endacc.textContent = accPct + '%';
  if (dom.endGradeBadge) {
    dom.endGradeBadge.classList.add('on');
    dom.endGradeChar.textContent = fin.grade;
    dom.endGradeChar.style.color = fin.gradeColor;
    dom.endGradeBadge.style.borderColor = fin.gradeColor;
    dom.endGradeNote.textContent = fin.gradeNote;
  }
  if (dom.scoreBreakdown) {
    const chips = [
      { label: `强度倍率 (${diff.label})`, points: `×${diff.scoreMul}` },
      { label: '最高连击', points: `${fin.maxCombo} 连击` },
      ...fin.breakdown.map(b => ({ label: b.label, points: `+${b.points}` }))
    ];
    dom.scoreBreakdown.innerHTML = chips.map(c => `<span class="sbchip">${escHtml(c.label)}<b>${escHtml(c.points)}</b></span>`).join('');
  }
  audio.gradeReveal?.(fin.grade);

  // 下一关按钮（仅战役 1-3 关胜出时显示）
  const nextId = (!D && win && !agentDriver && stg.index >= 1 && stg.index <= 3) ? `stage${stg.index + 1}` : null;
  if (dom.nextStageBtn) {
    if (nextId) {
      const nextStg = getStage(nextId);
      dom.nextStageBtn.style.display = '';
      dom.nextStageBtn.textContent = `挑战下一关 · ${nextStg.short}`;
      dom.nextStageBtn.onclick = () => {
        audio.ui();
        selectedStageId = nextStg.id;
        settings.stageId = nextStg.id;
        saveSettings(settings);
        dom.tacticBar?.querySelectorAll('[data-stage]').forEach(x => x.classList.toggle('sel', x.dataset.stage === nextStg.id));
        if (nextStg.mapId) {
          switchMap(nextStg.mapId);
          dom.loadoutBar.querySelectorAll('[data-map]').forEach(x => x.classList.toggle('sel', x.dataset.map === nextStg.mapId));
        }
        deploy(true);
      };
    } else {
      dom.nextStageBtn.style.display = 'none';
    }
  }

  // 生涯记录 & AI 竞技场天梯上报
  const oppKind = D ? (duel.opponent?.kind || 'engine') : (agentDriver ? 'agent' : 'engine');
  const oppName = D ? (duel.opponent?.name || '对手') : (agentDriver ? '来访 Agent' : `${stg.short} · ${diff.label}`);
  const modeKey = D ? (oppKind === 'human' ? 'duel-human' : 'duel-ai') : (agentDriver ? 'agent' : 'engine');
  const rec = career.record({
    mode: modeKey, win, kills: player.kills, died: !win,
    shots: player.shots, hits: player.hits, headshots: player.headshots,
    dmg: Math.round(player.damageDealt), score: fin.finalScore, duration: durSec,
    oppKind, opponent: oppName, oppRating: oppKind === 'human' ? 1100 : diff.eloOpp,
    stageId: (!D && !agentDriver) ? stg.id : null,
    stageName: (!D && !agentDriver) ? stg.short : '',
    difficulty: selectedDifficulty,
    grade: fin.grade,
    wavesCleared,
    maxCombo: fin.maxCombo,
    bossKills: bossKillsThisMatch
  });
  announceMedals(rec.newMedals);
  lastSavedReplay = recorder.finish({ win, kills: player.kills, score: fin.finalScore });
  dom.watchReplayBtn.style.display = lastSavedReplay ? '' : 'none';
  clearWingmen();
  const snap = rec.after;
  dom.endRank.textContent = snap.rank.name + (rec.rankUp ? ' ↑' : '');
  dom.endRank.style.color = snap.rank.color;
  dom.endRank.style.borderColor = snap.rank.color;
  dom.endElo.textContent = `Elo ${snap.rating} (${rec.dR >= 0 ? '+' : ''}${rec.dR})`;
  dom.endXp.textContent = `Lv.${snap.level} · +${rec.xpGain} XP${rec.levelUp ? ' · ' + tr('levelUp') : ''}`;
  dom.endXpBar.style.width = Math.min(100, Math.round(snap.into / snap.need * 100)) + '%';
  updateLobbyProfile();

  lastBattleReport = {
    win, title, modeCn: career.profile.history[0]?.modeCn || modeKey, opponent: oppName,
    stageName: (!D && !agentDriver) ? stg.short : '', diffLabel: diff.label,
    grade: fin.grade, gradeColor: fin.gradeColor,
    kills: player.kills, headshots: player.headshots, acc: accPct,
    dmg: Math.round(player.damageDealt), score: fin.finalScore,
    time: `${Math.floor(durSec / 60)}:${String(durSec % 60).padStart(2, '0')}`,
    xpGain: rec.xpGain, dR: rec.dR
  };

  // 非真人对局上报天梯（离线静默忽略，零报错）
  if (oppKind !== 'human') {
    fetch(`${GATEWAY}/api/arena/report`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        callsign: career.profile.callsign, opponent_kind: oppKind, opponent_name: oppName,
        win: !!win, mode: modeKey
      }),
      signal: AbortSignal.timeout(3000)
    }).catch(() => {});
  }

  dom.over.classList.add('on');
  renderEndStarInvite(effWin && !agentDriver, D);
}

function pushScorePop(label, pts, mult = 1) {
  if (!dom.scorePop) return;
  const el = document.createElement('div');
  el.className = 'spop mono';
  el.textContent = `+${pts} ${label}${mult > 1 ? ` ×${mult.toFixed(1)}` : ''}`;
  dom.scorePop.prepend(el);
  setTimeout(() => el.remove(), 1950);
  while (dom.scorePop.children.length > 3) dom.scorePop.lastChild.remove();
}

function awardStyleScore(kind, basePts, label, bumpCombo = true) {
  const r = scoreTracker.addBonus(kind, basePts, label, bumpCombo);
  player.score = scoreTracker.score;
  pushScorePop(r.label, r.awarded, r.multiplier);
  return r;
}

function addFeed(html) {
  const e = document.createElement('div'); e.className = 'fe'; e.innerHTML = html;
  dom.feed.prepend(e);
  setTimeout(() => e.remove(), 3800);
}

function registerStreak() {
  player.streak = player.streakT > 0 ? player.streak + 1 : 1;
  player.streakT = 4.5;
  if (player.streak >= 2) {
    audio.streak(player.streak);
    const key = player.streak >= 5 ? 'streak5' : 'streak' + player.streak;
    dom.streakTitle.textContent = tr(key);
    dom.streakSub.textContent = tr('streakSub', { n: player.streak });
    dom.streakBanner.classList.add('on');
    player.streakBannerT = 1.6;
  }
}

/* ---------------- input ---------------- */
addEventListener('keydown', e => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
    if (e.code === 'Escape') closeModals();
    return;
  }
  keys[e.code] = true;
  if (['Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ControlLeft', 'ShiftLeft'].includes(e.code)) e.preventDefault();
  if (state === 'playing') {
    if (e.code === 'KeyR') startReload();
    if (e.code === 'KeyF') { weapon.inspect(); audio.ui(); }
    if (e.code === 'KeyG') throwGrenade();
    if (e.code === 'KeyE') trySupply();
    if (e.code === 'KeyZ') issueWingmanOrder('follow');
    if (e.code === 'KeyX') issueWingmanOrder('flank');
    if (e.code === 'KeyC') issueWingmanOrder('push');
    if (e.code === 'KeyV') issueWingmanOrder('hold');
    if (e.code === 'KeyQ') switchWeapon(player.lastWeaponIdx);
    if (e.code === 'Digit1') switchWeapon(0);
    if (e.code === 'Digit2') switchWeapon(1);
    if (e.code === 'Digit3') switchWeapon(2);
    if (e.code === 'Digit4') switchWeapon(3);
  } else if (state === 'spectate') {
    if (e.code === 'Digit1') setSpecCam('orbit');
    if (e.code === 'Digit2') setSpecCam('red');
    if (e.code === 'Digit3') setSpecCam('blue');
    if (e.code === 'Digit4') setSpecCam('top');
  } else if (state === 'replay') {
    if (e.code === 'Space') { e.preventDefault(); dom.replayPlayBtn.click(); }
    if (e.code === 'Escape') exitReplay();
    return;
  }
  if (e.code === 'Escape') {
    if (hasOpenModal()) closeModals();
    else if (state === 'playing') pauseGame();
    else if (state === 'paused') resumeGame();
    else if (state === 'spectate') exitSpectate();
  }
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouse.down = false; mouse.right = false; });

canvas.addEventListener('mousedown', e => {
  if (state !== 'playing') return;
  if (e.button === 0) { mouse.down = true; mouse.semiLock = false; }
  if (e.button === 2) mouse.right = true;
  audio.resume();
});
addEventListener('mouseup', e => {
  if (e.button === 0) { mouse.down = false; mouse.semiLock = false; }
  if (e.button === 2) mouse.right = false;
});
addEventListener('contextmenu', e => e.preventDefault());

/* 观战相机 + 滚轮切枪 */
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
  if (state === 'spectate') {
    spec.radius = clamp(spec.radius + e.deltaY * .01, 6, 24);
  } else if (state === 'playing' && !hasOpenModal()) {
    const dir = e.deltaY > 0 ? 1 : -1;
    switchWeapon((player.weaponIdx + dir + ARSENAL.length) % ARSENAL.length);
  }
}, { passive: true });
addEventListener('mousemove', e => {
  if (state !== 'playing' || document.pointerLockElement !== canvas) return;
  // 过滤 Chromium 指针锁定偶发单帧千像素异常尖峰，彻底解决视角乱甩与枪模抽搐
  if (Math.abs(e.movementX) > 260 || Math.abs(e.movementY) > 260) return;
  const mx = clamp(e.movementX, -95, 95);
  const my = clamp(e.movementY, -95, 95);
  const s = .00205 * settings.sens * (player.ads > .5 ? settings.adsMul : 1);
  mouse.dx = clamp(mouse.dx + mx, -55, 55);
  mouse.dy = clamp(mouse.dy + my, -55, 55);
  player.yaw -= mx * s;
  const inv = settings.invertY ? -1 : 1;
  player.pitch = clamp(player.pitch - my * s * inv, -1.48, 1.48);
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
  settings.quality = q;
  saveSettings(settings);
  const dpr = Math.min(window.devicePixelRatio || 1, q === 'ultra' ? 2 : q === 'low' ? 1 : 1.5);
  renderer.setPixelRatio(dpr);
  renderer.setSize(innerWidth, innerHeight, false);
  if (post) post.setQuality(q);
  if (world) world.setShadowQuality(q);
  if (effects) applyProjection();
  syncQualityButtons();
}

/* ---------------- 移动端虚拟触控 ---------------- */
function bindTouchControls() {
  let joyId = null, lookId = null, lookX = 0, lookY = 0;
  canvas.addEventListener('touchstart', e => {
    if (state !== 'playing') return;
    dom.touchHud.classList.add('on');
    for (const tc of e.changedTouches) {
      if (lookId === null) { lookId = tc.identifier; lookX = tc.clientX; lookY = tc.clientY; }
    }
  }, { passive: true });
  canvas.addEventListener('touchmove', e => {
    if (state !== 'playing') return;
    for (const tc of e.changedTouches) {
      if (tc.identifier === lookId) {
        const s = .0055 * settings.sens;
        player.yaw -= (tc.clientX - lookX) * s;
        player.pitch = clamp(player.pitch - (tc.clientY - lookY) * s, -1.45, 1.45);
        lookX = tc.clientX; lookY = tc.clientY;
      }
    }
  }, { passive: true });
  canvas.addEventListener('touchend', e => {
    for (const tc of e.changedTouches) if (tc.identifier === lookId) lookId = null;
  }, { passive: true });

  const updJoy = (tc) => {
    const r = dom.joyZone.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2, maxR = r.width * .42;
    let dx = tc.clientX - cx, dy = tc.clientY - cy;
    const d = Math.hypot(dx, dy);
    if (d > maxR) { dx = dx / d * maxR; dy = dy / d * maxR; }
    dom.joyKnob.style.transform = `translate(${dx}px,${dy}px)`;
    touchMove.x = dx / maxR; touchMove.z = -dy / maxR;
  };
  dom.joyZone.addEventListener('touchstart', e => {
    if (joyId === null) { joyId = e.changedTouches[0].identifier; updJoy(e.changedTouches[0]); }
  }, { passive: true });
  dom.joyZone.addEventListener('touchmove', e => {
    for (const tc of e.changedTouches) if (tc.identifier === joyId) updJoy(tc);
  }, { passive: true });
  dom.joyZone.addEventListener('touchend', e => {
    for (const tc of e.changedTouches) if (tc.identifier === joyId) {
      joyId = null; touchMove.x = 0; touchMove.z = 0; dom.joyKnob.style.transform = '';
    }
  }, { passive: true });

  dom.tFire.addEventListener('touchstart', () => { mouse.down = true; mouse.semiLock = false; }, { passive: true });
  dom.tFire.addEventListener('touchend', () => { mouse.down = false; mouse.semiLock = false; }, { passive: true });
  dom.tAds.addEventListener('touchstart', () => { mouse.right = !mouse.right; }, { passive: true });
  dom.tReload.addEventListener('touchstart', () => startReload(), { passive: true });
  dom.tSwap.addEventListener('touchstart', () => switchWeapon((player.weaponIdx + 1) % ARSENAL.length), { passive: true });
  dom.tEmp.addEventListener('touchstart', () => throwGrenade(), { passive: true });
}

/* ---------------- combat: 武器 / 油桶 / EMP / 补给 ---------------- */
function startReload() {
  if (player.reloading || player.ammo >= player.magSize || player.reserve <= 0) return;
  player.reloading = true; player.reloadT = 0;
  weapon.startReload(curWeapon().reload);
  audio.reload(0);
  dom.reloadbar.style.display = 'block';
}

function muzzleWorld() {
  return camera.localToWorld(new THREE.Vector3(.15, -.07, -.98));
}

function spawnDmgNum(worldPos, dmg, head = false) {
  if (!settings.dmgNumbers) return;
  tmpProj.copy(worldPos).project(camera);
  if (tmpProj.z > 1) return;
  const x = (tmpProj.x * .5 + .5) * innerWidth;
  const y = (-tmpProj.y * .5 + .5) * innerHeight;
  const el = document.createElement('div');
  el.className = 'dnum' + (head ? ' head' : '');
  el.textContent = head ? `${Math.round(dmg)}!` : String(Math.round(dmg));
  el.style.left = x + 'px'; el.style.top = y + 'px';
  dom.dmgNums.appendChild(el);
  setTimeout(() => el.remove(), 660);
}

function detonateBarrel(b) {
  if (!b || b.exploded) return;
  b.exploded = true;
  b.group.visible = false;
  const idx = world.hitMeshes.indexOf(b.mesh);
  if (idx !== -1) world.hitMeshes.splice(idx, 1);
  effects.explosion(b.pos);
  audio.explosion(b.pos);
  post?.pulsePunch(.010, .34);
  recorder.event('explosion', { p: [b.pos.x, b.pos.y, b.pos.z] });
  muzzleShake = 1.0;

  let k = 0;
  if (duel.active) {
    duel.opponent?.applyExplosion?.(b.pos, 6.2, 65, 0);
  } else {
    const res = enemies.applyExplosion(b.pos, 6.2, 145, 0);
    k = res.kills;
    if (res.shieldBreaks > 0) awardStyleScore('shieldBreaks', 120 * res.shieldBreaks, '爆破破盾', false);
    if (k > 0) awardStyleScore('barrelKills', 380 * k, `油桶殉爆 ×${k}`, true);
    if (res.killedBoss > 0) awardStyleScore('bossKills', 800, '斩杀指挥官', false);
  }
  if (k > 0) announceMedals(career.bumpStat('barrelKills', k));
  const pDist = camera.position.distanceTo(b.pos);
  if (pDist < 4.2 && !duel.active) hurt(Math.round(32 * (1 - pDist / 4.2)), b.pos);
  addFeed(`<b>${tr('barrelBoom')}</b>` + (k > 0 ? ` · ${tr('barrelKills', { n: k })}` : ''));

  // 链式引爆附近油桶
  for (const other of world.barrels) {
    if (!other.exploded && other.pos.distanceTo(b.pos) < 4.6) {
      setTimeout(() => detonateBarrel(other), 140);
    }
  }
}

function throwGrenade() {
  if (player.grenades <= 0 || !player.alive) return;
  player.grenades--;
  audio.ui();
  addFeed(`<b>${tr('empThrown')}</b>`);
  const gMesh = new THREE.Mesh(
    new THREE.OctahedronGeometry(.11, 0),
    new THREE.MeshStandardMaterial({ color: 0x223846, emissive: 0x3ec6ff, emissiveIntensity: 2.8, roughness: .3 })
  );
  const start = camera.getWorldPosition(new THREE.Vector3()).addScaledVector(
    new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion), .6
  );
  gMesh.position.copy(start);
  scene.add(gMesh);
  const vel = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).multiplyScalar(14.5);
  vel.y += 3.2;
  grenades.push({ mesh: gMesh, pos: start, vel, fuse: 1.35 });
}

function updateGrenades(dt) {
  for (let i = grenades.length - 1; i >= 0; i--) {
    const g = grenades[i];
    g.fuse -= dt;
    g.vel.y -= 16 * dt;
    g.pos.addScaledVector(g.vel, dt);
    const fy = world.floorHeightAt(g.pos.x, g.pos.z, g.pos.y) + .11;
    if (g.pos.y < fy) { g.pos.y = fy; g.vel.y *= -.42; g.vel.x *= .72; g.vel.z *= .72; }
    if (Math.abs(g.pos.x) > 12.2) { g.pos.x = clamp(g.pos.x, -12.2, 12.2); g.vel.x *= -.5; }
    if (Math.abs(g.pos.z) > 12.2) { g.pos.z = clamp(g.pos.z, -12.2, 12.2); g.vel.z *= -.5; }
    g.mesh.position.copy(g.pos);
    g.mesh.rotation.x += dt * 7; g.mesh.rotation.y += dt * 9;
    if (g.fuse <= 0) {
      effects.emp(g.pos);
      audio.emp(g.pos);
      post?.pulsePunch(.008, .22);
      recorder.event('emp', { p: [g.pos.x, g.pos.y, g.pos.z] });
      muzzleShake = Math.min(1, muzzleShake + .75);
      if (duel.active) {
        duel.opponent?.applyExplosion?.(g.pos, 6.5, 45, 2.2);
        addFeed(`<b>${tr('empBurst')}</b>`);
        announceMedals(career.bumpStat('empStuns', 1));
      } else {
        let affected = 0;
        for (const d of enemies.drones) if (!d.dead && d.group.position.distanceTo(g.pos) <= 6.5) affected++;
        const res = enemies.applyExplosion(g.pos, 6.5, 85, 2.4);
        if (res.shieldBreaks > 0) awardStyleScore('shieldBreaks', 150 * res.shieldBreaks, 'EMP 击碎护盾', false);
        if (res.kills > 0) awardStyleScore('empKills', 360 * res.kills, '电磁脉冲击杀', true);
        if (res.killedBoss > 0) awardStyleScore('bossKills', 800, '斩杀指挥官', false);
        if (affected > 0) announceMedals(career.bumpStat('empStuns', affected));
        addFeed(`<b>${tr('empBurst')}</b>` + (affected ? ` · ${tr('empStunned', { n: affected })}` : ''));
      }
      scene.remove(g.mesh);
      grenades.splice(i, 1);
    }
  }
}

function nearestSupply() {
  if (!world?.supplyCrates) return null;
  for (const sc of world.supplyCrates) {
    const d = Math.hypot(player.pos.x - sc.pos.x, player.pos.z - sc.pos.z);
    if (d < 2.2 && Math.abs(player.feetY - sc.pos.y) < 1.2) return sc;
  }
  return null;
}

function trySupply() {
  const sc = nearestSupply();
  if (!sc) return;
  if (sc.cooldown > 0) {
    addFeed(tr('supplyCooldown', { s: Math.ceil(sc.cooldown) }));
    return;
  }
  let used = false;
  ARSENAL.forEach((w, i) => {
    if (player.weapons[i].reserve < w.reserve) { player.weapons[i].reserve = w.reserve; used = true; }
  });
  player.reserve = player.weapons[player.weaponIdx].reserve;
  if (player.armor < 100) { player.armor = 100; used = true; }
  if (!duel.active && player.hp < 100) { player.hp = Math.min(100, player.hp + 35); used = true; }
  if (player.grenades < MAX_GRENADES) { player.grenades = MAX_GRENADES; used = true; }
  if (!used) { addFeed(tr('supplyFull')); return; }
  sc.cooldown = 18;
  audio.supply();
  addFeed(`<b>${tr('supplyDone')}</b>`);
}

function shoot() {
  const w = curWeapon();
  camera.updateMatrixWorld(true);
  player.fireT = 60 / w.rpm;
  player.ammo--; player.shots++;
  player.weapons[player.weaponIdx].ammo = player.ammo;
  if (!w.auto) mouse.semiLock = true;
  weapon.fire(w.id);
  audio.gunshot(w.id);
  recorder.event('fire', { w: w.id });
  muzzleShake = Math.min(1, muzzleShake + (w.id === 'm870' || w.id === 'm24' ? .9 : .55));

  if (duel.active && t - duel.lastFireAt > .22) {
    duel.lastFireAt = t;
    duel.opponent?.reportFire?.();
  }

  // 下蹲切实降低后坐力与散布（修复此前 * 0 的遗留）
  const crouchMul = 1 - player.crouch * .42;
  player.recoilPitch += (w.recoil + Math.random() * w.recoil * .38) * crouchMul;
  player.recoilYaw += (Math.random() - .5) * w.recoilYaw * crouchMul;
  player.pitch = clamp(player.pitch + w.recoil * .62 * crouchMul, -1.48, 1.48);

  const ads = player.ads;
  const moving = Math.min(1, player.vel.length() / 5);
  const spread = ((w.spread - ads * (w.spread - w.adsSpread)) + moving * w.moveSpread) * crouchMul;
  const origin = camera.getWorldPosition(new THREE.Vector3());
  const mw = muzzleWorld();
  const targets = world.hitMeshes.concat(enemies.hitMeshes);
  if (duel.active && duel.soldier?.alive) targets.push(...duel.soldier.hitMeshes);
  if (enemyWing?.alive) targets.push(...enemyWing.soldier.hitMeshes);
  raycaster.far = w.range || 140;

  let anyHit = false;
  for (let p = 0; p < (w.pellets || 1); p++) {
    const dir = new THREE.Vector3(
      (Math.random() - .5) * spread,
      (Math.random() - .5) * spread,
      -1
    ).applyQuaternion(camera.quaternion).normalize();

    raycaster.set(origin, dir);
    const hits = raycaster.intersectObjects(targets, false);
    const h = hits.find(o => o.object.userData.drone === undefined || !o.object.userData.drone.dead) || hits[0];
    const end = h ? h.point : origin.clone().addScaledVector(dir, Math.min(70, raycaster.far));
    effects.tracer(mw, end);
    if (p === 0) effects.muzzleSmoke(mw, dir);

    if (h) {
      const obj = h.object;
      const n = h.face ? h.face.normal.clone().transformDirection(obj.matrixWorld) : new THREE.Vector3(0, 1, 0);
      if (obj.userData.barrel) {
        const b = obj.userData.barrel;
        b.hp -= w.body;
        effects.impact(h.point, n, 'metal');
        audio.impact(true, h.point);
        if (b.hp <= 0 && !b.exploded) detonateBarrel(b);
      } else if (enemyWing?.alive && obj.userData.soldier === enemyWing.soldier) {
        const head = !!obj.userData.head;
        const dmg = head ? w.head : w.body;
        enemyWing.damage(dmg);
        anyHit = true; player.damageDealt += dmg;
        if (head) player.headshots++;
        showHitmarker(!enemyWing.alive); audio.hitConfirm(!enemyWing.alive);
        spawnDmgNum(h.point, dmg, head);
        effects.impact(h.point, n, 'metal'); audio.impact(true, h.point);
      } else if (duel.active && obj.userData.soldier) {
        const head = !!obj.userData.head;
        const dmg = Math.min(100, head ? w.head : w.body);
        duel.opponent?.reportHit?.(dmg);
        duel.soldier.hitFlash();
        anyHit = true;
        player.damageDealt += dmg;
        if (head) player.headshots++;
        player.score += head ? 40 : 15;
        showHitmarker(false);
        audio.hitConfirm(false);
        spawnDmgNum(h.point, dmg, head);
        addFeed(tr('feedDuelHit', { dmg }));
        effects.impact(h.point, n, 'metal');
        audio.impact(true, h.point);
      } else if (obj.userData.drone) {
        const head = !!obj.userData.head;
        const dmg = head ? w.head : w.body;
        const res = enemies.hit(obj, h.point, n, dmg);
        if (res) {
          anyHit = true;
          player.damageDealt += dmg;
          if (res.head) player.headshots++;
          if (res.shieldBroken) awardStyleScore('shieldBreaks', 120, '击破能量护盾', false);
          if (res.kill) {
            if (res.isBoss) {
              awardStyleScore('bossKills', 850, `斩杀 ${res.role}`, true);
            } else if (res.head) {
              awardStyleScore('headshots', 420, res.oneShot ? '一击爆头' : '精准爆头', true);
            } else if (res.wasEvading) {
              awardStyleScore('dodgeKills', 360, '截击闪避目标', true);
            } else if (res.wasStunned) {
              awardStyleScore('empKills', 340, '瘫痪补刀', true);
            } else if (player.feetY >= 1.5) {
              awardStyleScore('highgroundKills', 350, '制高点压制', true);
            } else {
              const baseKill = res.archetypeId === 'heavy' ? 350 : res.archetypeId === 'sniper' ? 340 : 280;
              awardStyleScore(null, baseKill, `击落 ${res.role}`, true);
            }
          } else {
            scoreTracker.recordHit(15);
            player.score = scoreTracker.score;
          }
          showHitmarker(!!res.kill);
          audio.hitConfirm(!!res.kill);
          spawnDmgNum(h.point, dmg, res.head);
          if (res.head) addFeed(tr('feedHeadshot'));
        }
      } else {
        const surf = obj.material?.userData?.surf || 'concrete';
        effects.impact(h.point, n, surf);
        if (p === 0) audio.impact(surf === 'metal' || surf === 'wood', h.point);
      }
    }
  }
  if (anyHit) player.hits++;

  if (player.ammo <= 0) setTimeout(() => { if (state === 'playing') startReload(); }, 180);
}

function showHitmarker(kill) {
  hitT = .18;
  dom.hit.classList.toggle('kill', kill);
  dom.hit.style.opacity = '1';
}

function hurt(dmg, sourcePos = null) {
  if (!player.alive) return;
  let d = dmg;
  if (player.armor > 0) {
    const absorbed = Math.min(player.armor, d * .45);
    player.armor -= absorbed; d -= absorbed;
  }
  player.hp = Math.max(0, player.hp - d);
  scoreTracker.onPlayerDamage(d);
  damageT = .85;
  post?.pulsePunch(.005, .08);
  if (sourcePos) { dmgArcPos = sourcePos.clone(); dmgArcT = .9; }
  audio.hurt();
  if (player.hp <= 0) { player.alive = false; setTimeout(() => endGame(false), 650); }
}

/* ---------------- 3D collision & verticality ---------------- */
function resolveXZ(px, pz, feetY) {
  const R = .34, H = 1.74;
  for (const c of world.colliders) {
    if (c.isBarrel && c.barrel?.exploded) continue;
    // 允许站在箱子 / 护栏顶部（已跃上掩体时不再水平推开）
    if (c.max.y <= 2.6 && feetY >= c.max.y - .35) continue;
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
  const ix = clamp((keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + touchMove.x, -1, 1);
  const iz = clamp((keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0) + touchMove.z, -1, 1);
  tmpV.set(0, 0, 0).addScaledVector(forward, iz).addScaledVector(right, ix);
  if (tmpV.lengthSq() > 1) tmpV.normalize();

  const w = curWeapon();
  let speed = (crouching ? 2.25 : player.sprint ? 7.0 : 4.35) * (w.id === 'mp7' ? 1.12 : 1);
  if (player.ads > .1) speed *= 1 - player.ads * .38;
  const accel = player.grounded ? 13 : 3.2;
  tmpV2.copy(tmpV).multiplyScalar(speed);
  player.vel.x += (tmpV2.x - player.vel.x) * (1 - Math.exp(-accel * dt));
  player.vel.z += (tmpV2.z - player.vel.z) * (1 - Math.exp(-accel * dt));
  if (!player.grounded && tmpV.lengthSq() < .01) { player.vel.x *= Math.exp(-.4 * dt); player.vel.z *= Math.exp(-.4 * dt); }

  if (keys.Space && player.grounded && player.alive) {
    player.vy = 6.35; player.grounded = false; audio.footstep(true);
  }

  const [nx, nz] = resolveXZ(player.pos.x + player.vel.x * dt, player.pos.z + player.vel.z * dt, player.feetY);
  player.pos.x = nx; player.pos.z = nz;

  // 3D 地面高度：支持楼梯缓坡上二楼高架与站在掩体顶部
  const groundY = world.floorHeightAt(player.pos.x, player.pos.z, player.feetY);
  if (player.grounded && groundY > player.feetY && groundY - player.feetY <= .55) {
    player.feetY = groundY;
    player.vy = 0;
  } else {
    player.vy -= 18.5 * dt;
    player.feetY += player.vy * dt;
    if (player.feetY <= groundY) {
      if (!player.grounded && player.vy < -4) player.landing = Math.min(.12, -player.vy * .012);
      player.feetY = groundY; player.vy = 0; player.grounded = true;
    } else if (player.feetY > groundY + .14) {
      player.grounded = false;
    }
  }

  const planar = Math.hypot(player.vel.x, player.vel.z);
  if (player.grounded && planar > .9) {
    stepAcc += dt * planar * (player.sprint ? 1.35 : 1.0);
    if (stepAcc > 2.05) { stepAcc = 0; audio.footstep(player.sprint); }
  } else stepAcc = 1.2;

  player.bob += dt * planar * 1.9;
  player.landing *= Math.exp(-9 * dt);
  player.recoilPitch *= Math.exp(-6.5 * dt);
  player.recoilYaw *= Math.exp(-6.5 * dt);
  const eye = 1.70 - player.crouch * .62;
  const bobY = Math.sin(player.bob * 2) * .026 * Math.min(1, planar / 4) * (1 - player.ads * .6);
  const bobX = Math.cos(player.bob) * .018 * Math.min(1, planar / 4);
  const roll = Math.sin(player.bob) * .006 * Math.min(1, planar / 4) + (ix ? -ix * .012 * (1 - player.ads) : 0);

  camera.position.set(player.pos.x, player.feetY + eye + bobY - player.landing, player.pos.z);
  camera.rotation.set(player.pitch + player.recoilPitch * .22 + bobX * .06,
                      player.yaw + player.recoilYaw * .2, roll, 'YXZ');
  audio.setListener(camera);

  // FOV & M24 狙击镜
  const baseFov = settings.fov || 74;
  const adsDrop = w.adsFov ? (baseFov - w.adsFov) : 29;
  const targetFov = baseFov + (player.sprint ? 4 : 0) - player.ads * adsDrop;
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 10);
  camera.updateProjectionMatrix();
  const wf = 55 - player.ads * 10;
  weaponCamera.fov += (wf - weaponCamera.fov) * Math.min(1, dt * 10);
  weaponCamera.updateProjectionMatrix();

  const scoped = w.id === 'm24' && player.ads > .68 && state === 'playing';
  dom.scope.classList.toggle('on', scoped);
  weapon.root.visible = state === 'playing' && !scoped;

  // firing / reload
  player.fireT -= dt;
  if (mouse.down && !mouse.semiLock && player.alive && !player.reloading && player.fireT <= 0) {
    if (player.ammo > 0) shoot();
    else { player.fireT = .25; audio.dryFire(); startReload(); }
  }
  if (player.reloading) {
    player.reloadT += dt;
    const dur = w.reload;
    const q = clamp(player.reloadT / dur, 0, 1);
    dom.reloadfill.style.width = (q * 100) + '%';
    if (player.reloadT > dur * .4 && player.reloadT - dt <= dur * .4) audio.reload(1);
    if (q >= 1) {
      const need = player.magSize - player.ammo;
      const take = Math.min(need, player.reserve);
      player.ammo += take; player.reserve -= take;
      player.weapons[player.weaponIdx].ammo = player.ammo;
      player.weapons[player.weaponIdx].reserve = player.reserve;
      player.reloading = false; weapon.endReload();
      dom.reloadbar.style.display = 'none';
      audio.reload(2);
    }
  }
  if (player.streakT > 0) player.streakT -= dt;
  if (player.streakBannerT > 0) {
    player.streakBannerT -= dt;
    if (player.streakBannerT <= 0) dom.streakBanner.classList.remove('on');
  }
  if (roundBannerT > 0) {
    roundBannerT -= dt;
    if (roundBannerT <= 0) dom.roundBanner.classList.remove('on');
  }
  muzzleShake *= Math.exp(-14 * dt);
}

/* ---------------- HUD & 动态罗盘 ---------------- */
const CARDINALS = [
  [0, '北', true], [45, '东北', false], [90, '东', true], [135, '东南', false],
  [180, '南', true], [225, '西南', false], [270, '西', true], [315, '西北', false]
];
let compassAcc = 0;
function updateCompass(dt) {
  compassAcc += dt;
  if (compassAcc < .05) return;
  compassAcc = 0;
  // yaw=0 朝向 -z（正北）
  const heading = (((-player.yaw * 180 / Math.PI) % 360) + 360) % 360;
  const halfSpan = 95;
  let html = '';
  for (const [deg, lbl, card] of CARDINALS) {
    let diff = deg - heading;
    while (diff > 180) diff -= 360;
    while (diff < -180) diff += 360;
    if (Math.abs(diff) <= halfSpan) {
      const pct = 50 + (diff / halfSpan) * 50;
      html += `<span class="ctick${card ? ' card' : ''}" style="left:${pct.toFixed(1)}%">${lbl}</span>`;
    }
  }
  // 敌方实时方位点
  const foes = duel.active && duel.soldier?.alive
    ? [{ p: duel.soldier.group.position, agent: duel.opponent?.kind === 'agent' }]
    : enemies.drones.filter(d => !d.dead).map(d => ({ p: d.group.position, agent: !!d.driver }));
  for (const f of foes) {
    const bearing = Math.atan2(f.p.x - player.pos.x, -(f.p.z - player.pos.z)) * 180 / Math.PI;
    let diff = ((bearing % 360) + 360) % 360 - heading;
    while (diff > 180) diff -= 360;
    while (diff < -180) diff += 360;
    if (Math.abs(diff) <= halfSpan) {
      const pct = 50 + (diff / halfSpan) * 50;
      html += `<i class="cblip${f.agent ? ' agent' : ''}" style="left:${pct.toFixed(1)}%"></i>`;
    }
  }
  dom.compassTrack.innerHTML = html;
}

let minimapAcc = 0;
function updateMinimap(dt) {
  minimapAcc += dt;
  if (minimapAcc < .08 || !dom.minimap) return;
  minimapAcc = 0;
  const ctx = dom.minimap.getContext('2d'), W = 128, H = 128;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(7,11,15,.85)';
  ctx.fillRect(0, 0, W, H);
  const toM = (x, z) => [((x + 13) / 26) * W, ((z + 13) / 26) * H];
  // 掩体轮廓
  ctx.fillStyle = 'rgba(130,145,155,.32)';
  for (const c of world.colliders) {
    if (c.isBarrel && c.barrel?.exploded) continue;
    if (c.max.y > 5) continue;
    const [x1, y1] = toM(c.min.x, c.min.z), [x2, y2] = toM(c.max.x, c.max.z);
    ctx.fillRect(x1, y1, Math.max(2, x2 - x1), Math.max(2, y2 - y1));
  }
  // 补给站（蓝菱形）与油桶（橙点）
  ctx.fillStyle = '#6fd2ff';
  for (const sc of world.supplyCrates || []) {
    const [sx, sy] = toM(sc.pos.x, sc.pos.z);
    ctx.fillRect(sx - 2.5, sy - 2.5, 5, 5);
  }
  ctx.fillStyle = '#e07a38';
  for (const b of world.barrels || []) {
    if (b.exploded) continue;
    const [bx, by] = toM(b.pos.x, b.pos.z);
    ctx.beginPath(); ctx.arc(bx, by, 2, 0, 6.28); ctx.fill();
  }
  // 敌方目标
  const foes = duel.active && duel.soldier?.alive
    ? [{ p: duel.soldier.group.position, agent: duel.opponent?.kind === 'agent' }]
    : enemies.drones.filter(d => !d.dead).map(d => ({ p: d.group.position, agent: !!d.driver }));
  for (const f of foes) {
    const [fx, fy] = toM(f.p.x, f.p.z);
    ctx.fillStyle = f.agent ? '#49b6ff' : '#e8523e';
    ctx.beginPath(); ctx.arc(fx, fy, 3.2, 0, 6.28); ctx.fill();
  }
  // 玩家位置 + 视野扇形
  const [px, py] = toM(player.pos.x, player.pos.z);
  const ang = -player.yaw - Math.PI / 2;
  ctx.fillStyle = 'rgba(224,164,88,.20)';
  ctx.beginPath(); ctx.moveTo(px, py); ctx.arc(px, py, 24, ang - .55, ang + .55); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e0a458';
  ctx.beginPath(); ctx.arc(px, py, 3.6, 0, 6.28); ctx.fill();
}

let lastHud = {};
function setText(el, v) { if (lastHud[el.id] !== v) { lastHud[el.id] = v; el.innerHTML = v; } }
function updateHUD(dt) {
  const hp = Math.ceil(player.hp);
  setText(dom.hpnum, `${hp}<small>HP</small>`);
  dom.hpbar.style.width = player.hp + '%';
  dom.armorbar.style.width = player.armor + '%';
  setText(dom.hpstate, tr(player.hp > 65 ? 'stable' : player.hp > 30 ? 'wounded' : 'critical'));
  setText(dom.ammonum, `${player.ammo}<small>/ ${player.reserve}</small>`);
  dom.ammonum.classList.toggle('low', player.ammo <= Math.max(2, Math.floor(player.magSize * .2)));
  setText(dom.empSlot, `G EMP×${player.grenades}`);
  setText(dom.score, String(player.score).padStart(6, '0'));
  if (dom.comboWrap) {
    const showCombo = scoreTracker.combo >= 2 || scoreTracker.comboT > 0;
    dom.comboWrap.classList.toggle('on', showCombo && !duel.active);
    if (showCombo) {
      setText(dom.comboVal, `×${scoreTracker.multiplier.toFixed(1)} · ${scoreTracker.combo} 连击`);
      dom.comboBar.style.width = Math.round((scoreTracker.comboT / COMBO_WINDOW) * 100) + '%';
    }
  }
  const boss = !duel.active ? enemies.getActiveBoss() : null;
  if (dom.bossHud) {
    dom.bossHud.classList.toggle('on', !!boss);
    if (boss) {
      setText(dom.bossName, `★ ${boss.role}${boss.phase2 ? ' · 狂暴二阶段' : ''}`);
      setText(dom.bossHpText, `${Math.max(0, Math.ceil(boss.hp))}${boss.maxShield > 0 ? ` (+${Math.ceil(boss.shield)})` : ''}`);
      dom.bossHpBar.style.width = Math.max(0, Math.min(100, (boss.hp / boss.maxHp) * 100)) + '%';
      dom.bossShieldBar.style.width = boss.maxShield > 0 ? Math.max(0, Math.min(100, (boss.shield / boss.maxShield) * 100)) + '%' : '0%';
    }
  }
  const stg = getStage(selectedStageId);
  setText(dom.obj, duel.active
    ? (duel.view?.bestOf > 1
      ? `1v1 对决 · 第 ${duel.view.round} 回合 · 红 ${duel.view.scores?.red ?? 0}:${duel.view.scores?.blue ?? 0} 蓝`
      : tr('duelObjective'))
    : (stg.endless && !enemies.agentMode
      ? tr('objectiveEndless', { w: enemies.currentWaveNumber, k: player.kills })
      : (!enemies.agentMode && stg.waves.length > 1
        ? tr('objectiveWave', { w: enemies.currentWaveNumber, tw: stg.waves.length, k: player.kills, total: enemies.totalToKill })
        : tr('objective', { k: player.kills, total: enemies.totalToKill }))));
  dom.lowhp.style.opacity = player.hp < 30 && player.alive ? '1' : '0';

  if (hitT > 0) { hitT -= dt; dom.hit.style.opacity = String(clamp(hitT / .18, 0, 1)); }
  if (damageT > 0) { damageT -= dt; dom.damage.style.opacity = String(clamp(damageT / .85, 0, 1) * .9); }
  else dom.damage.style.opacity = '0';

  // 360° 受击方向指示弧
  if (dmgArcT > 0 && dmgArcPos) {
    dmgArcT -= dt;
    const bearing = Math.atan2(dmgArcPos.x - player.pos.x, -(dmgArcPos.z - player.pos.z));
    const relDeg = (bearing + player.yaw) * 180 / Math.PI;
    dom.dmgArc.style.transform = `rotate(${relDeg.toFixed(1)}deg)`;
    dom.dmgArc.style.opacity = String(clamp(dmgArcT / .9, 0, 1));
  } else dom.dmgArc.style.opacity = '0';

  const spread = 3 + Math.min(1, Math.hypot(player.vel.x, player.vel.z) / 6) * 8 - player.ads * 9 - player.crouch * 2.5;
  dom.cross.style.transform = `translate(-50%,-50%) scale(${Math.max(.55, 1 + spread / 22)})`;
  dom.cross.style.opacity = dom.scope.classList.contains('on') ? '0' : (player.ads > .7 ? '.25' : '1');
  dom.hint.textContent = player.reloading ? tr('reloading') : (player.ammo === 0 ? tr('pressReload') : '');
  dom.hint.style.opacity = (player.reloading || player.ammo === 0) && state === 'playing' ? '1' : '0';

  // 补给站交互提示
  const sc = nearestSupply();
  if (sc && state === 'playing') {
    dom.supplyHint.textContent = sc.cooldown > 0
      ? tr('supplyCooldown', { s: Math.ceil(sc.cooldown) })
      : `按 E 补给 · ${sc.tag}`;
    dom.supplyHint.style.opacity = '1';
  } else dom.supplyHint.style.opacity = '0';

  updateCompass(dt);
  updateMinimap(dt);
  dom.perf.textContent = tr('fps', { fps: fpsVal | 0, draws: drawCalls, quality: qualityName(quality) });
}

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
function cinematic() {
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
  drawCalls = renderer.info.render.calls;
  renderer.info.reset();

  fpsAcc += rawDt; fpsFrames++;
  if (fpsAcc > .5) { fpsVal = fpsFrames / fpsAcc; fpsAcc = 0; fpsFrames = 0; }

  acc += Math.min(rawDt, MAX_FRAME);
  let steps = 0;
  while (acc >= FIXED_DT && steps < MAX_STEPS) {
    t += FIXED_DT;
    updateGame(FIXED_DT);
    acc -= FIXED_DT;
    steps++;
  }
  if (acc >= FIXED_DT) acc = 0;
  if (state === 'playing') updateHUD(Math.min(rawDt, 0.05));

  post.mPresent.uniforms.uFade.value = fade;
  post.render(t, 1);
}

function updateGame(dt) {
  fade += (targetFade - fade) * Math.min(1, dt * 3.5);

  if (state === 'playing') {
    scoreTracker.update(dt);
    updatePlayer(dt);
    updateGrenades(dt);
  } else if (state === 'boot') {
    cinematic();
  } else if (state === 'spectate') {
    updateSpectate(dt);
  } else if (state === 'replay') {
    updateReplay(dt);
  }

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
      enemies.update(dt, t, camera.position, player.alive, world.colliders, {
        vel: player.vel,
        yaw: player.yaw,
        pitch: player.pitch,
        firing: !!mouse.down && !player.reloading,
        hp: player.hp,
        grenades: grenades.map(g => g.pos)
      });
      if (matchState && session) {
        syncMatchState(dt);
        session.tick(dt, matchState, lastOutcome).then(applyIntents).catch(() => {});
        updateOpponentHUD();
      } else dom.oppHud.classList.remove('on');
    }
    updateWingmen(dt);
    const units = [];
    if (duel.active && duel.soldier) {
      units.push({ id: duel.soldier.name, team: duel.soldier.team, x: duel.soldier.group.position.x, y: 0, z: duel.soldier.group.position.z, yaw: duel.soldier.group.rotation.y, hp: duel.soldier.hp, alive: duel.soldier.alive });
    } else {
      for (const d of enemies.drones) units.push({ id: '哨卫' + (d.index + 1), team: 'blue', x: d.group.position.x, y: d.group.position.y, z: d.group.position.z, yaw: d.body.rotation.y, hp: d.hp, alive: !d.dead });
    }
    if (allyWing) units.push({ id: '猎隼', team: 'red', x: allyWing.pos.x, y: 0, z: allyWing.pos.z, yaw: allyWing.yaw, hp: allyWing.hp, alive: allyWing.alive });
    if (enemyWing) units.push({ id: '铁鸦', team: 'blue', x: enemyWing.pos.x, y: 0, z: enemyWing.pos.z, yaw: enemyWing.yaw, hp: enemyWing.hp, alive: enemyWing.alive });
    recorder.sample(dt, { t: t - matchStartT, player: { x: player.pos.x, y: player.feetY, z: player.pos.z, yaw: player.yaw, pitch: player.pitch, hp: player.hp }, units });
  }
  effects.update(dt, camera);
}

/* 只读诊断快照 */
Object.defineProperty(window, '__section07', {
  configurable: false,
  get: () => ({
    state, quality,
    difficulty: selectedDifficulty,
    stage: selectedStageId,
    wave: enemies ? enemies.currentWaveNumber : 1,
    combo: scoreTracker.combo,
    multiplier: scoreTracker.multiplier,
    bossAlive: !!(enemies && enemies.getActiveBoss()),
    weapon: curWeapon().id,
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
      x: player.pos.x, y: player.feetY, z: player.pos.z, yaw: player.yaw, pitch: player.pitch,
      alive: player.alive, grenades: player.grenades
    },
    enemies: (enemies && !duel.active) ? enemies.drones.map(d => ({
      i: d.index, role: d.role,
      x: Number(d.group.position.x.toFixed(2)),
      y: Number(d.group.position.y.toFixed(2)),
      z: Number(d.group.position.z.toFixed(2)),
      hp: Math.round(d.hp), alive: !d.dead
    })) : []
  })
});

boot();
