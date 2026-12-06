/**
 * 都道府県ゲーム — メインゲーム制御・物理エンジン・共有ランキング・対戦UI統合
 */

// ============================================================
// Googleスプレッドシート連携用 WebアプリURL
// （空文字のまま・オフライン時は自動で localStorage へフォールバック）
// ============================================================
const RANKING_API_URL = "https://script.google.com/macros/s/AKfycbyRp-GN7J7flhR_VeSSmUj59i0I30QQTY2KDrbktxVe_jzQsBT5MJpLBo8aA2-bpV1ZKw/exec";

(function () {
  'use strict';

  const {
    PREFECTURES,
    DROP_MAX_INDEX,
    HOKKAIDO_VANISH_SCORE,
    createPrefectureBody,
    drawPrefectureBody,
    drawHeldPrefecture,
    drawPrefectureThumbnail
  } = window.PrefectureData;

  const Audio = window.GameAudio;
  const MultiManager = window.MultiManager;
  const RULE_LABELS = window.MULTI_RULE_LABELS;

  // ==================== ローカルストレージキー ====================
  const LS_NAME = 'prefgame_player_name';
  const LS_BEST = 'prefgame_best_score';
  const LS_RANKING = 'prefgame_local_ranking_v1';
  const LS_MATCHES = 'prefgame_local_matches_v1';

  // ==================== プレイエリア論理座標 ====================
  const CANVAS_W = 360;
  const CANVAS_H = 510;
  const BOX_LEFT = 14;
  const BOX_RIGHT = 346;
  const BOX_TOP = 84;
  const BOX_BOTTOM = 496;
  const DEADLINE_Y = 92;
  const DROP_Y = 44;

  const MAX_TOP = 100;
  const MAX_MATCHES = 100;

  const DROP_COOLDOWN_SOLO_MS = 460;
  const DROP_COOLDOWN_MULTI_MS = 600; // 対戦中の連打対策（0.6秒）
  const OVERFLOW_GRACE_MS = 1450;
  const OVERFLOW_LIMIT_MS = 2200;
  const TIME_LIMIT_TOTAL_SEC = 180; // 3分間（180秒）
  const MIRROR_MAX_DROPS = 100; // ミラー100球
  const MIRROR_TARGET_INDEX = 9; // 10段階目：岩手県
  const ATTACK_STOCK_MAX = 2;
  const INCOMING_ATTACK_DELAY_MS = 900;

  // ==================== DOM 参照 ====================
  const el = {
    titleScreen: document.getElementById('title-screen'),
    gameScreen: document.getElementById('game-screen'),
    titleHeroCanvas: document.getElementById('title-hero-canvas'),
    titleBestScore: document.getElementById('title-best-score'),
    titleBtnSe: document.getElementById('title-btn-se'),
    titleBtnBgm: document.getElementById('title-btn-bgm'),
    playerNameInput: document.getElementById('player-name-input'),
    btnPlaySolo: document.getElementById('btn-play-solo'),
    btnPlayMulti: document.getElementById('btn-play-multi'),
    btnOpenRanking: document.getElementById('btn-open-ranking'),

    hudScore: document.getElementById('hud-score'),
    hudBest: document.getElementById('hud-best'),
    nextCanvas: document.getElementById('next-canvas'),
    btnSe: document.getElementById('btn-se'),
    btnBgm: document.getElementById('btn-bgm'),
    btnGiveup: document.getElementById('btn-giveup'),

    multiBar: document.getElementById('multi-bar'),
    multiRulePill: document.getElementById('multi-rule-pill'),
    multiMirrorPill: document.getElementById('multi-mirror-pill'),
    multiTargetPill: document.getElementById('multi-target-pill'),
    multiTimerPill: document.getElementById('multi-timer-pill'),
    multiAttackPill: document.getElementById('multi-attack-pill'),
    attackStockWrap: document.getElementById('attack-stock-wrap'),
    attackSlot0: document.getElementById('attack-slot-0'),
    attackSlot1: document.getElementById('attack-slot-1'),
    btnSendAttack: document.getElementById('btn-send-attack'),
    rainbowGaugeWrap: document.getElementById('rainbow-gauge-wrap'),
    rainbowGaugeFill: document.getElementById('rainbow-gauge-fill'),
    rainbowSpeedTag: document.getElementById('rainbow-speed-tag'),
    opponentsStrip: document.getElementById('opponents-strip'),

    playArea: document.getElementById('play-area'),
    canvasShell: document.getElementById('canvas-shell'),
    gameCanvas: document.getElementById('game-canvas'),
    attackToast: document.getElementById('attack-toast'),
    dangerBanner: document.getElementById('danger-banner'),
    evolutionCanvas: document.getElementById('evolution-canvas'),

    rankingModal: document.getElementById('ranking-modal'),
    btnCloseRanking: document.getElementById('btn-close-ranking'),
    btnRankingOk: document.getElementById('btn-ranking-ok'),
    tabScore: document.getElementById('tab-score'),
    tabMatches: document.getElementById('tab-matches'),
    rankingSourceBadge: document.getElementById('ranking-source-badge'),
    rankingTotalBadge: document.getElementById('ranking-total-badge'),
    btnRefreshRanking: document.getElementById('btn-refresh-ranking'),
    matchSummaryBar: document.getElementById('match-summary-bar'),
    rankingList: document.getElementById('ranking-list'),

    multiRoleModal: document.getElementById('multi-role-modal'),
    btnCloseRole: document.getElementById('btn-close-role'),
    btnRoleHost: document.getElementById('btn-role-host'),
    btnRoleGuest: document.getElementById('btn-role-guest'),
    btnRoleHome: document.getElementById('btn-role-home'),

    multiLobbyModal: document.getElementById('multi-lobby-modal'),
    lobbyConnBadge: document.getElementById('lobby-conn-badge'),
    lobbyRoleBanner: document.getElementById('lobby-role-banner'),
    ruleSelector: document.getElementById('rule-selector'),
    lobbyPlayerCount: document.getElementById('lobby-player-count'),
    lobbyPlayerList: document.getElementById('lobby-player-list'),
    lobbyStatusMsg: document.getElementById('lobby-status-msg'),
    btnMultiStart: document.getElementById('btn-multi-start'),
    btnLobbyReset: document.getElementById('btn-lobby-reset'),
    btnLobbyHome: document.getElementById('btn-lobby-home'),

    giveupModal: document.getElementById('giveup-modal'),
    giveupDesc: document.getElementById('giveup-desc'),
    btnGiveupConfirm: document.getElementById('btn-giveup-confirm'),
    btnGiveupCancel: document.getElementById('btn-giveup-cancel'),

    soloResultModal: document.getElementById('solo-result-modal'),
    soloResultBadge: document.getElementById('solo-result-badge'),
    soloResultTitle: document.getElementById('solo-result-title'),
    soloResultScore: document.getElementById('solo-result-score'),
    soloResultNewbest: document.getElementById('solo-result-newbest'),
    soloResultRankMsg: document.getElementById('solo-result-rank-msg'),
    btnSoloRetry: document.getElementById('btn-solo-retry'),
    btnSoloRanking: document.getElementById('btn-solo-ranking'),
    btnSoloHome: document.getElementById('btn-solo-home'),

    multiWaitingModal: document.getElementById('multi-waiting-modal'),
    waitingMyScore: document.getElementById('waiting-my-score'),
    waitingPlayerList: document.getElementById('waiting-player-list'),
    btnWaitingRecheck: document.getElementById('btn-waiting-recheck'),
    btnWaitingReset: document.getElementById('btn-waiting-reset'),
    btnWaitingHome: document.getElementById('btn-waiting-home'),

    multiResultModal: document.getElementById('multi-result-modal'),
    multiResultRule: document.getElementById('multi-result-rule'),
    multiResultHeadline: document.getElementById('multi-result-headline'),
    multiResultList: document.getElementById('multi-result-list'),
    multiResultSaveMsg: document.getElementById('multi-result-save-msg'),
    btnMultiBackLobby: document.getElementById('btn-multi-back-lobby'),
    btnMultiOpenHistory: document.getElementById('btn-multi-open-history'),
    btnMultiHome: document.getElementById('btn-multi-home')
  };

  // ==================== ゲーム状態 ====================
  let gameMode = 'solo'; // 'solo' | 'multi'
  let multiRule = 'mirror100';
  let isPlaying = false;
  let isPaused = false;
  let score = 0;
  let bestScore = Math.max(0, parseInt(localStorage.getItem(LS_BEST) || '0', 10) || 0);

  let currentPrefIndex = 0;
  let nextPrefIndex = 0;
  let dropX = CANVAS_W / 2;
  let canDrop = true;
  let dropCooldownTimer = null;
  let pointerDragging = false;
  let overflowMs = 0;
  let lastWarningBeepAt = 0;

  // ミラー50球用（共通シードから50球を完全同期生成）
  let mirrorQueue = [];
  let mirrorCursor = 0;
  let dropsLeft = MIRROR_MAX_DROPS;
  let mirrorFinishTimer = null;

  // タイムリミット用（3分間・4段階加速）
  let timeLimitEndAt = 0;
  let rainbowProgress = 0; // 0..1

  // アタック用（送信ストック最大2個＋受信落下キュー）
  let attackEvoCount = 0;
  let attackSendStock = []; // [{ prefIndex }] 最大2個・任意タイミングで送信
  let incomingAttackQueue = []; // [{ prefIndex, fromName }]
  let attackDropAccumMs = 0;
  let attackToastTimer = null;

  // Matter.js 物理エンジン & 安全合体キュー
  let engine = null;
  let pendingMerges = [];
  let rafId = null;
  let lastFrameAt = 0;

  // 演出パーティクル & ポップアップ文字
  let particles = [];
  let popups = [];

  // ランキングモーダル状態
  let activeRankingTab = 'score'; // 'score' | 'matches'
  let rankingCacheScores = [];
  let rankingCacheMatches = [];
  let rankingTotalScores = 0;
  let rankingTotalMatches = 0;

  // マルチ通信マネージャ
  let multi = null;

  // ==================== ユーティリティ ====================

  function getPlayerName() {
    const raw = (el.playerNameInput.value || '').trim().slice(0, 12);
    return raw || 'ななし';
  }

  function savePlayerName() {
    const val = (el.playerNameInput.value || '').trim().slice(0, 12);
    try { localStorage.setItem(LS_NAME, val); } catch (_) {}
    if (multi) multi.setPlayerName(val || 'ななし');
  }

  function formatDateYMDHM(dateObj) {
    const d = dateObj instanceof Date ? dateObj : new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return y + '/' + m + '/' + day + ' ' + hh + ':' + mm;
  }

  function formatMMSS(sec) {
    const s = Math.max(0, Math.ceil(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
  }

  function randomDropIndex(rng) {
    // 1〜5（香川〜京都）の5種類のみ。小さい方が少し出やすいバランス
    const r = rng ? rng() : Math.random();
    if (r < 0.28) return 0; // 香川
    if (r < 0.53) return 1; // 東京
    if (r < 0.74) return 2; // 沖縄
    if (r < 0.90) return 3; // 滋賀
    return DROP_MAX_INDEX;  // 京都
  }

  /** ミラー50球用：全プレイヤーに完全同一順の50球を生成する決定論的乱数（Mulberry32） */
  function createSeededRng(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function buildMirrorQueue(seed) {
    const rng = createSeededRng(seed);
    const list = [];
    for (let i = 0; i < MIRROR_MAX_DROPS + 4; i++) {
      list.push(randomDropIndex(rng));
    }
    return list;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function clampDropX(x, prefIndex) {
    const rb = PREFECTURES[prefIndex].relBoundsPx;
    const minX = BOX_LEFT - rb.minX + 1.5;
    const maxX = BOX_RIGHT - rb.maxX - 1.5;
    if (minX >= maxX) return (BOX_LEFT + BOX_RIGHT) / 2;
    return Math.max(minX, Math.min(maxX, x));
  }

  function showToast(text, durationMs) {
    el.attackToast.textContent = text;
    el.attackToast.classList.remove('hidden');
    if (attackToastTimer) clearTimeout(attackToastTimer);
    attackToastTimer = setTimeout(() => {
      el.attackToast.classList.add('hidden');
    }, durationMs || 2200);
  }

  function updateAudioButtons() {
    const seOn = Audio.isSeEnabled();
    const bgmOn = Audio.isBgmEnabled();
    [el.titleBtnSe, el.btnSe].forEach((b) => {
      b.classList.toggle('muted', !seOn);
      b.setAttribute('aria-pressed', seOn ? 'true' : 'false');
    });
    [el.titleBtnBgm, el.btnBgm].forEach((b) => {
      b.classList.toggle('muted', !bgmOn);
      b.setAttribute('aria-pressed', bgmOn ? 'true' : 'false');
    });
  }

  function updateScoreHud() {
    el.hudScore.textContent = String(score);
    if (score > bestScore) {
      bestScore = score;
      try { localStorage.setItem(LS_BEST, String(bestScore)); } catch (_) {}
    }
    el.hudBest.textContent = String(bestScore);
    el.titleBestScore.textContent = String(bestScore);
  }

  // ==================== 静的キャンバス描画（タイトル・NEXT・シンカの輪） ====================

  function drawTitleHero() {
    const canvas = el.titleHeroCanvas;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = 320, h = 126;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // やわらかな背景楕円
    ctx.fillStyle = '#f8eed9';
    ctx.beginPath();
    ctx.ellipse(w / 2, h / 2 + 8, 146, 52, 0, 0, Math.PI * 2);
    ctx.fill();

    // 代表都道府県を本物の地図シルエットで並べる（香川・滋賀・北海道・愛知・青森）
    const showcase = [
      { idx: 0, x: 42, y: 78, size: 46, rot: -0.10 },
      { idx: 3, x: 96, y: 66, size: 60, rot: -0.04 },
      { idx: 10, x: 162, y: 60, size: 96, rot: 0.02 },
      { idx: 5, x: 230, y: 66, size: 62, rot: 0.06 },
      { idx: 7, x: 282, y: 76, size: 54, rot: 0.10 }
    ];
    showcase.forEach((item) => {
      ctx.save();
      ctx.translate(item.x, item.y);
      ctx.rotate(item.rot);
      drawPrefectureThumbnail(ctx, item.idx, 0, 0, item.size, {
        showLabel: item.idx === 10 || item.idx === 3
      });
      ctx.restore();
    });
  }

  function drawNextPreview() {
    const canvas = el.nextCanvas;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = 48, h = 36;
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    drawPrefectureThumbnail(ctx, nextPrefIndex, w / 2, h / 2, 34, {
      showLabel: false
    });
  }

  function drawEvolutionRing() {
    const canvas = el.evolutionCanvas;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(300, Math.round(rect.width || 360));
    const h = Math.max(44, Math.round(rect.height || 52));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = w * dpr;
    canvas.height = h * dpr;

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const count = PREFECTURES.length; // 11
    const stepW = w / count;

    for (let i = 0; i < count; i++) {
      const cx = stepW * (i + 0.5);
      const cy = h * 0.40;
      const iconSize = Math.min(stepW * 0.88, h * 0.62);

      // 進化矢印
      if (i < count - 1) {
        ctx.fillStyle = '#c4ae92';
        ctx.font = '800 9px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('›', stepW * (i + 1), cy);
      }

      drawPrefectureThumbnail(ctx, i, cx, cy, iconSize, {
        showFace: false,
        showLabel: false
      });

      // 県名ラベル（11段階すべて見やすく）
      const label = PREFECTURES[i].shortName;
      ctx.fillStyle = i <= DROP_MAX_INDEX ? '#6d5440' : '#3a2719';
      ctx.font = (i === 10 ? '900 8.5px' : '800 8.5px') + ' "Hiragino Maru Gothic ProN", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(label, cx, h - 1);
    }
  }

  // ==================== 物理エンジン構築＆安全合体 ====================

  function initPhysicsWorld() {
    if (engine) {
      Matter.World.clear(engine.world, false);
      Matter.Engine.clear(engine);
    }

    engine = Matter.Engine.create({
      positionIterations: 12,
      velocityIterations: 10,
      constraintIterations: 4
    });
    engine.gravity.x = 0;
    engine.gravity.y = 1.12;

    const wallThick = 60;
    const wallOpts = {
      isStatic: true,
      friction: 0.45,
      frictionStatic: 0.6,
      restitution: 0.1,
      slop: 0.01,
      label: 'wall'
    };

    // 左右壁の内面 = BOX_LEFT / BOX_RIGHT、底の上面 = BOX_BOTTOM（木枠内線と0px一致）
    const leftWall = Matter.Bodies.rectangle(
      BOX_LEFT - wallThick / 2,
      (BOX_TOP + BOX_BOTTOM) / 2,
      wallThick,
      BOX_BOTTOM - BOX_TOP + 220,
      wallOpts
    );
    const rightWall = Matter.Bodies.rectangle(
      BOX_RIGHT + wallThick / 2,
      (BOX_TOP + BOX_BOTTOM) / 2,
      wallThick,
      BOX_BOTTOM - BOX_TOP + 220,
      wallOpts
    );
    const floorWall = Matter.Bodies.rectangle(
      (BOX_LEFT + BOX_RIGHT) / 2,
      BOX_BOTTOM + wallThick / 2,
      BOX_RIGHT - BOX_LEFT + wallThick * 2,
      wallThick,
      wallOpts
    );

    Matter.World.add(engine.world, [leftWall, rightWall, floorWall]);

    pendingMerges = [];

    // collisionStart：合体候補をキューへ積むだけ（ワールド変更は絶対にここでしない）
    Matter.Events.on(engine, 'collisionStart', (event) => {
      if (!isPlaying) return;
      const pairs = event.pairs;
      for (let i = 0; i < pairs.length; i++) {
        const bodyA = pairs[i].bodyA.parent;
        const bodyB = pairs[i].bodyB.parent;
        if (!bodyA || !bodyB || bodyA === bodyB) continue;

        if (bodyA.isPrefecture && bodyB.isPrefecture) {
          if (bodyA.merged || bodyB.merged) continue;
          if (bodyA.prefIndex === bodyB.prefIndex) {
            pendingMerges.push({
              bodyA: bodyA,
              bodyB: bodyB,
              prefIndex: bodyA.prefIndex
            });
            continue;
          }
        }

        // 通常の接触音（適度に抑制）
        if (bodyA.isPrefecture || bodyB.isPrefecture) {
          const vAx = bodyA.velocity ? bodyA.velocity.x : 0;
          const vAy = bodyA.velocity ? bodyA.velocity.y : 0;
          const vBx = bodyB.velocity ? bodyB.velocity.x : 0;
          const vBy = bodyB.velocity ? bodyB.velocity.y : 0;
          const speed = Math.hypot(vAx - vBx, vAy - vBy);
          if (speed > 1.8) {
            Audio.playLand(speed);
          }
        }
      }
    });

    // afterUpdate：キューを安全に処理（二重進化・フリーズ完全防止）
    Matter.Events.on(engine, 'afterUpdate', () => {
      if (!isPlaying || pendingMerges.length === 0) return;

      const batch = pendingMerges.slice();
      pendingMerges.length = 0;
      const processedUids = new Set();
      const worldBodies = engine.world.bodies;

      for (let i = 0; i < batch.length; i++) {
        const { bodyA, bodyB, prefIndex } = batch[i];
        if (!bodyA || !bodyB) continue;
        if (bodyA.merged || bodyB.merged) continue;
        if (processedUids.has(bodyA.prefUid) || processedUids.has(bodyB.prefUid)) continue;
        if (worldBodies.indexOf(bodyA) === -1 || worldBodies.indexOf(bodyB) === -1) continue;

        bodyA.merged = true;
        bodyB.merged = true;
        processedUids.add(bodyA.prefUid);
        processedUids.add(bodyB.prefUid);

        const midX = (bodyA.position.x + bodyB.position.x) / 2;
        const midY = (bodyA.position.y + bodyB.position.y) / 2;

        Matter.World.remove(engine.world, bodyA);
        Matter.World.remove(engine.world, bodyB);

        handlePrefectureMerge(prefIndex, midX, midY);
      }
    });
  }

  function handlePrefectureMerge(prefIndex, midX, midY) {
    const now = performance.now();

    if (prefIndex >= PREFECTURES.length - 1) {
      // 北海道どうしがくっつくと消滅＋66点、ゲーム続行！
      score += HOKKAIDO_VANISH_SCORE;
      updateScoreHud();
      Audio.playHokkaidoVanish();
      spawnBurstParticles(midX, midY, '#5cc2ff', 28);
      spawnBurstParticles(midX, midY, '#ffd84d', 18);
      spawnPopup(midX, midY - 12, '北海道消滅! +' + HOKKAIDO_VANISH_SCORE, '#d97706', 18);
      handlePostEvolutionHooks(10);
      return;
    }

    const newIndex = prefIndex + 1;
    const pref = PREFECTURES[newIndex];
    const pts = pref.score;
    score += pts;
    updateScoreHud();

    // 進化先が大きい場合に壁・床へ1pxもめり込まないよう重心基準バウンズで厳密クランプ
    const rb = pref.relBoundsPx;
    const minX = BOX_LEFT - rb.minX + 1.5;
    const maxX = BOX_RIGHT - rb.maxX - 1.5;
    const minY = BOX_TOP + 6;
    const maxY = BOX_BOTTOM - rb.maxY - 1.5;
    const safeX = minX >= maxX ? (BOX_LEFT + BOX_RIGHT) / 2 : Math.max(minX, Math.min(maxX, midX));
    const safeY = Math.max(minY, Math.min(maxY, midY));

    const evolvedBody = createPrefectureBody(newIndex, safeX, safeY);
    Matter.Body.setVelocity(evolvedBody, { x: 0, y: -0.9 });
    Matter.World.add(engine.world, evolvedBody);

    Audio.playEvolve(newIndex);
    spawnBurstParticles(safeX, safeY, pref.fillTop, 14 + newIndex);
    spawnPopup(safeX, safeY - 10, pref.shortName + '! +' + pts, pref.strokeColor, 14 + Math.min(5, Math.floor(newIndex / 2)));

    handlePostEvolutionHooks(newIndex);
  }

  function handlePostEvolutionHooks(evolvedPrefIndex) {
    if (gameMode !== 'multi' || !multi || multi.phase !== 'playing') return;

    // 1. ミラー100球：10段階目の「岩手県」を作った瞬間に即勝利！
    if (multiRule === 'mirror100' && evolvedPrefIndex === MIRROR_TARGET_INDEX) {
      if (mirrorFinishTimer) { clearTimeout(mirrorFinishTimer); mirrorFinishTimer = null; }
      showToast('🎉 岩手県を一番乗りで作成！即勝利確定！', 2600);
      endGame('iwate_clear');
      return;
    }

    // 2. アタックルール：5回シンカごとにその都道府県を送信ストック（最大2個）へ貯める
    if (multiRule === 'attack') {
      attackEvoCount++;
      const progress = attackEvoCount % 5;
      el.multiAttackPill.textContent = '⚡ ' + (progress === 0 ? 5 : progress) + '/5';
      if (progress === 0) {
        const prefName = PREFECTURES[evolvedPrefIndex].shortName;
        if (attackSendStock.length < ATTACK_STOCK_MAX) {
          attackSendStock.push({ prefIndex: evolvedPrefIndex });
          updateAttackStockUI();
          Audio.playAttackSend();
          showToast('⚡ 「' + prefName + '」をストック！好きなタイミングで送信できます', 2200);
        } else {
          showToast('⚡ ストック満杯（2/2）！「🚀 送信」を押して送ろう！', 1800);
        }
        setTimeout(() => {
          if (isPlaying && multiRule === 'attack') {
            el.multiAttackPill.textContent = '⚡ ' + (attackEvoCount % 5) + '/5';
          }
        }, 700);
      }
    }
  }

  // ==================== パーティクル・ポップアップ ====================

  function spawnBurstParticles(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const spd = 1.6 + Math.random() * 3.4;
      particles.push({
        x: x,
        y: y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 0.8,
        r: 2.5 + Math.random() * 3.5,
        color: color,
        life: 1
      });
    }
  }

  function spawnPopup(x, y, text, color, size) {
    popups.push({
      x: Math.max(BOX_LEFT + 54, Math.min(BOX_RIGHT - 54, x)),
      y: y,
      text: text,
      color: color || '#4a3728',
      size: size || 15,
      life: 1
    });
  }

  // ==================== ドロップ操作＆攻撃ストック ====================

  function performDrop(forced) {
    if (!isPlaying || isPaused || !canDrop) return;
    if (gameMode === 'multi' && multiRule === 'mirror100' && dropsLeft <= 0) return;

    const prefIdx = currentPrefIndex;
    const x = clampDropX(dropX, prefIdx);
    const body = createPrefectureBody(prefIdx, x, DROP_Y);
    Matter.World.add(engine.world, body);

    Audio.playDrop();
    canDrop = false;
    rainbowProgress = 0;

    if (gameMode === 'multi' && multiRule === 'mirror100') {
      dropsLeft = Math.max(0, dropsLeft - 1);
      el.multiMirrorPill.textContent = '残り ' + dropsLeft + '/' + MIRROR_MAX_DROPS + ' 球';
      if (dropsLeft <= 0) {
        showToast('🎯 100球完了！連鎖の確定を待っています…', 2400);
        if (mirrorFinishTimer) clearTimeout(mirrorFinishTimer);
        mirrorFinishTimer = setTimeout(() => {
          mirrorFinishTimer = null;
          if (isPlaying && gameMode === 'multi' && multiRule === 'mirror100') {
            endGame('100drops');
          }
        }, 2500);
        return;
      }
      currentPrefIndex = nextPrefIndex;
      nextPrefIndex = mirrorQueue[mirrorCursor++] !== undefined ? mirrorQueue[mirrorCursor - 1] : randomDropIndex();
    } else {
      currentPrefIndex = nextPrefIndex;
      nextPrefIndex = randomDropIndex();
    }

    dropX = clampDropX(dropX, currentPrefIndex);
    drawNextPreview();

    const cooldownMs = gameMode === 'multi' ? DROP_COOLDOWN_MULTI_MS : DROP_COOLDOWN_SOLO_MS;
    if (dropCooldownTimer) clearTimeout(dropCooldownTimer);
    dropCooldownTimer = setTimeout(() => {
      if (!(gameMode === 'multi' && multiRule === 'mirror100' && dropsLeft <= 0)) {
        canDrop = true;
      }
    }, cooldownMs);

    if (forced) {
      spawnPopup(x, DROP_Y + 18, '自動落下!', '#e06620', 13);
    }
  }

  function updateAttackStockUI() {
    const slots = [el.attackSlot0, el.attackSlot1];
    for (let i = 0; i < ATTACK_STOCK_MAX; i++) {
      const item = attackSendStock[i];
      if (item) {
        slots[i].textContent = PREFECTURES[item.prefIndex].shortName;
        slots[i].classList.add('filled');
      } else {
        slots[i].textContent = '−';
        slots[i].classList.remove('filled');
      }
    }
    el.btnSendAttack.disabled = !(isPlaying && gameMode === 'multi' && multiRule === 'attack' && attackSendStock.length > 0);
  }

  function fireStockedAttack() {
    if (!isPlaying || gameMode !== 'multi' || multiRule !== 'attack') return;
    if (attackSendStock.length === 0) return;
    const item = attackSendStock.shift();
    updateAttackStockUI();

    if (multi) multi.queueOutgoingAttack(item.prefIndex);
    Audio.playAttackSend();
    const sentName = PREFECTURES[item.prefIndex].shortName;
    showToast('🚀 「' + sentName + '」を相手の箱へ送信！', 1800);
  }

  function enqueueIncomingAttack(fromName, prefIndex) {
    if (!isPlaying || gameMode !== 'multi' || multiRule !== 'attack') return;
    incomingAttackQueue.push({ prefIndex: prefIndex, fromName: fromName });
    Audio.playAttackReceive();
    showToast('⚠️ ' + fromName + 'から「' + PREFECTURES[prefIndex].shortName + '」が飛んできた！', 1800);
  }

  function releaseQueuedAttack() {
    if (!isPlaying || incomingAttackQueue.length === 0) return;
    const item = incomingAttackQueue.shift();

    const pref = PREFECTURES[item.prefIndex];
    const rb = pref.relBoundsPx;
    const minX = BOX_LEFT - rb.minX + 4;
    const maxX = BOX_RIGHT - rb.maxX - 4;
    const randX = minX >= maxX
      ? (BOX_LEFT + BOX_RIGHT) / 2
      : minX + Math.random() * (maxX - minX);

    const body = createPrefectureBody(item.prefIndex, randX, DROP_Y - 4, {
      isAttackDrop: true
    });
    Matter.World.add(engine.world, body);

    Audio.playAttackReceive();
    spawnBurstParticles(randX, DROP_Y + 10, '#ff4d4f', 12);
    spawnPopup(randX, DROP_Y + 24, '⚡ ' + pref.shortName + ' 投下!', '#d93025', 14);
  }

  // ==================== キャンバスリサイズ＆メインループ ====================

  function resizeGameCanvas() {
    const areaRect = el.playArea.getBoundingClientRect();
    if (!areaRect.width || !areaRect.height) return;

    const aspect = CANVAS_W / CANVAS_H;
    let cssW = areaRect.width;
    let cssH = cssW / aspect;
    if (cssH > areaRect.height) {
      cssH = areaRect.height;
      cssW = cssH * aspect;
    }
    cssW = Math.floor(cssW);
    cssH = Math.floor(cssH);

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    el.gameCanvas.style.width = cssW + 'px';
    el.gameCanvas.style.height = cssH + 'px';
    el.gameCanvas.width = Math.round(CANVAS_W * dpr);
    el.gameCanvas.height = Math.round(CANVAS_H * dpr);

    drawEvolutionRing();
  }

  function updateGameStep(dtMs) {
    if (!isPlaying || isPaused) return;
    const clampedDt = Math.min(dtMs, 24);

    // 2サブステップ更新：細い半島同士のめり込み・すり抜けを徹底防止
    const subSteps = 2;
    const stepDt = clampedDt / subSteps;
    for (let s = 0; s < subSteps; s++) {
      Matter.Engine.update(engine, stepDt);
    }

    const now = performance.now();
    const bodies = engine.world.bodies;

    // 1. ラインオーバー判定（猶予あり）
    let overLine = false;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (!b.isPrefecture) continue;
      if (now - b.spawnedAt < OVERFLOW_GRACE_MS) continue;
      if (b.bounds.min.y < DEADLINE_Y) {
        overLine = true;
      }
    }

    if (overLine) {
      overflowMs += clampedDt;
      el.dangerBanner.classList.remove('hidden');
      if (overflowMs > 600 && now - lastWarningBeepAt > 650) {
        lastWarningBeepAt = now;
        Audio.playWarning();
      }
      if (overflowMs >= OVERFLOW_LIMIT_MS) {
        endGame('gameover');
        return;
      }
    } else {
      overflowMs = Math.max(0, overflowMs - clampedDt * 1.6);
      if (overflowMs < 120) {
        el.dangerBanner.classList.add('hidden');
      }
    }

    // 2. タイムリミットモード（3分間・4段階加速：5.0秒→3.0秒→1.8秒→1.0秒）
    if (gameMode === 'multi' && multiRule === 'timelimit') {
      const remainSec = Math.max(0, (timeLimitEndAt - Date.now()) / 1000);
      el.multiTimerPill.textContent = '⏱️ ' + formatMMSS(remainSec);
      el.multiTimerPill.classList.toggle('urgent', remainSec <= 30);

      if (remainSec <= 0) {
        endGame('timeup');
        return;
      }

      let fillSec = 5.0;
      if (remainSec <= 30) {
        fillSec = 1.0;
      } else if (remainSec <= 60) {
        fillSec = 1.8;
      } else if (remainSec <= 120) {
        fillSec = 3.0;
      }
      el.rainbowSpeedTag.textContent = fillSec.toFixed(1) + '秒';

      if (canDrop) {
        rainbowProgress += clampedDt / (fillSec * 1000);
        if (rainbowProgress >= 1) {
          rainbowProgress = 0;
          performDrop(true);
        }
      }
      el.rainbowGaugeFill.style.width = Math.min(100, Math.round(rainbowProgress * 100)) + '%';
    }

    // 3. アタックモードの受信アタック投下キュー
    if (gameMode === 'multi' && multiRule === 'attack' && incomingAttackQueue.length > 0) {
      attackDropAccumMs += clampedDt;
      if (attackDropAccumMs >= INCOMING_ATTACK_DELAY_MS) {
        attackDropAccumMs = 0;
        releaseQueuedAttack();
      }
    } else {
      attackDropAccumMs = 0;
    }

    // 4. パーティクル・ポップアップ更新
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.11;
      p.life -= clampedDt * 0.0022;
      if (p.life <= 0) particles.splice(i, 1);
    }
    for (let i = popups.length - 1; i >= 0; i--) {
      const pop = popups[i];
      pop.y -= clampedDt * 0.042;
      pop.life -= clampedDt * 0.0011;
      if (pop.life <= 0) popups.splice(i, 1);
    }
  }

  function renderGameCanvas() {
    const canvas = el.gameCanvas;
    if (!canvas) return;
    const dpr = canvas.width / CANVAS_W;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 背景（和紙風の温かなクリーム＋うっすら日本地図グリッド風ドット）
    const bgGrad = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
    bgGrad.addColorStop(0, '#fdf7e8');
    bgGrad.addColorStop(1, '#f4e7cb');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // ドロップ待機エリア背景
    ctx.fillStyle = 'rgba(255, 255, 255, 0.52)';
    ctx.fillRect(0, 0, CANVAS_W, BOX_TOP);

    // 箱の内側（やさしい海の淡色）
    const boxGrad = ctx.createLinearGradient(0, BOX_TOP, 0, BOX_BOTTOM);
    boxGrad.addColorStop(0, '#fffdf7');
    boxGrad.addColorStop(1, '#f7f1e3');
    ctx.fillStyle = boxGrad;
    ctx.fillRect(BOX_LEFT, BOX_TOP, BOX_RIGHT - BOX_LEFT, BOX_BOTTOM - BOX_TOP);

    // うっすら緯度経度風の装飾ライン
    ctx.strokeStyle = 'rgba(180, 152, 118, 0.13)';
    ctx.lineWidth = 1;
    for (let gx = BOX_LEFT + 55; gx < BOX_RIGHT; gx += 55) {
      ctx.beginPath();
      ctx.moveTo(gx, BOX_TOP);
      ctx.lineTo(gx, BOX_BOTTOM);
      ctx.stroke();
    }
    for (let gy = BOX_TOP + 68; gy < BOX_BOTTOM; gy += 68) {
      ctx.beginPath();
      ctx.moveTo(BOX_LEFT, gy);
      ctx.lineTo(BOX_RIGHT, gy);
      ctx.stroke();
    }

    // 危険デッドライン（赤点線＋オーバーフロー進行バー）
    const dangerRatio = Math.min(1, overflowMs / OVERFLOW_LIMIT_MS);
    ctx.save();
    ctx.setLineDash([7, 6]);
    ctx.lineWidth = dangerRatio > 0.05 ? 2.5 : 1.8;
    ctx.strokeStyle = dangerRatio > 0.05
      ? 'rgba(229, 57, 53, ' + (0.55 + dangerRatio * 0.45) + ')'
      : 'rgba(220, 102, 84, 0.42)';
    ctx.beginPath();
    ctx.moveTo(BOX_LEFT + 4, DEADLINE_Y);
    ctx.lineTo(BOX_RIGHT - 4, DEADLINE_Y);
    ctx.stroke();
    ctx.restore();

    if (dangerRatio > 0.04) {
      ctx.fillStyle = 'rgba(235, 64, 52, 0.85)';
      ctx.fillRect(BOX_LEFT, DEADLINE_Y - 2, (BOX_RIGHT - BOX_LEFT) * dangerRatio, 4);
    }

    // ドロップガイド線＆待機中の都道府県（物理ボディ生成位置と0px一致）
    if (isPlaying && canDrop) {
      const clampedX = clampDropX(dropX, currentPrefIndex);
      ctx.save();
      ctx.setLineDash([4, 5]);
      ctx.strokeStyle = 'rgba(130, 102, 72, 0.36)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(clampedX, DROP_Y + 8);
      ctx.lineTo(clampedX, BOX_BOTTOM);
      ctx.stroke();
      ctx.restore();

      drawHeldPrefecture(ctx, currentPrefIndex, clampedX, DROP_Y);
    }

    // 物理ワールド内のすべての都道府県を描画（見た目輪郭＝物理当たり判定 1pxもズレなし）
    if (engine) {
      const now = performance.now();
      const bodies = engine.world.bodies;
      for (let i = 0; i < bodies.length; i++) {
        const body = bodies[i];
        if (!body.isPrefecture) continue;

        const isAttack = !!(body.isAttackDrop && now - body.spawnedAt < 2200);
        const isDanger = !!(overflowMs > 300 && body.bounds.min.y < DEADLINE_Y + 26);
        drawPrefectureBody(ctx, body, { isAttack: isAttack, isDanger: isDanger });
      }
    }

    // 木枠の箱フレーム（内側エッジが BOX_LEFT / BOX_RIGHT / BOX_BOTTOM と 0px 完全一致）
    const frameW = 9;
    ctx.save();
    ctx.fillStyle = '#b47d4c';
    // 左枠：x = [BOX_LEFT - frameW, BOX_LEFT]
    ctx.fillRect(BOX_LEFT - frameW, BOX_TOP, frameW, BOX_BOTTOM - BOX_TOP + frameW);
    // 右枠：x = [BOX_RIGHT, BOX_RIGHT + frameW]
    ctx.fillRect(BOX_RIGHT, BOX_TOP, frameW, BOX_BOTTOM - BOX_TOP + frameW);
    // 底枠：y = [BOX_BOTTOM, BOX_BOTTOM + frameW]
    ctx.fillRect(BOX_LEFT - frameW, BOX_BOTTOM, (BOX_RIGHT - BOX_LEFT) + frameW * 2, frameW);

    // 木目のハイライト帯（完全に枠の内部に描画）
    ctx.fillStyle = '#dfae79';
    ctx.fillRect(BOX_LEFT - frameW + 2.5, BOX_TOP + 2, 4, BOX_BOTTOM - BOX_TOP + frameW - 4);
    ctx.fillRect(BOX_RIGHT + 2.5, BOX_TOP + 2, 4, BOX_BOTTOM - BOX_TOP + frameW - 4);
    ctx.fillRect(BOX_LEFT - frameW + 2.5, BOX_BOTTOM + 2.5, (BOX_RIGHT - BOX_LEFT) + frameW * 2 - 5, 4);

    // 内側境界ライン（物理壁の正確な位置を明示）
    ctx.strokeStyle = '#8b5b31';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(BOX_LEFT - 0.5, BOX_TOP);
    ctx.lineTo(BOX_LEFT - 0.5, BOX_BOTTOM + 0.5);
    ctx.lineTo(BOX_RIGHT + 0.5, BOX_BOTTOM + 0.5);
    ctx.lineTo(BOX_RIGHT + 0.5, BOX_TOP);
    ctx.stroke();
    ctx.restore();

    // パーティクル
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // スコア＆進化ポップアップ
    for (let i = 0; i < popups.length; i++) {
      const pop = popups[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, pop.life * 1.4));
      ctx.font = '900 ' + pop.size + 'px "Hiragino Maru Gothic ProN", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#ffffff';
      ctx.strokeText(pop.text, pop.x, pop.y);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }
  }

  function gameLoop(timestamp) {
    if (!lastFrameAt) lastFrameAt = timestamp;
    const dt = timestamp - lastFrameAt;
    lastFrameAt = timestamp;

    updateGameStep(dt);
    renderGameCanvas();

    if (isPlaying || el.gameScreen.classList.contains('active')) {
      rafId = requestAnimationFrame(gameLoop);
    } else {
      rafId = null;
    }
  }

  function startLoop() {
    if (rafId) cancelAnimationFrame(rafId);
    lastFrameAt = 0;
    rafId = requestAnimationFrame(gameLoop);
  }

  function stopLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  // ==================== ゲーム開始・終了フロー ====================

  function switchScreen(name) {
    el.titleScreen.classList.toggle('active', name === 'title');
    el.gameScreen.classList.toggle('active', name === 'game');
  }

  function hideAllModals() {
    [
      el.rankingModal,
      el.multiRoleModal,
      el.multiLobbyModal,
      el.giveupModal,
      el.soloResultModal,
      el.multiWaitingModal,
      el.multiResultModal
    ].forEach((m) => m.classList.add('hidden'));
  }

  function startSoloGame() {
    Audio.unlock();
    Audio.playClick();
    savePlayerName();
    hideAllModals();

    gameMode = 'solo';
    multiRule = 'mirror100';
    el.multiBar.classList.add('hidden');

    beginCommonGame();
  }

  function startMultiGame(matchInfo) {
    Audio.unlock();
    hideAllModals();

    gameMode = 'multi';
    multiRule = matchInfo.rule || 'mirror100';

    el.multiBar.classList.remove('hidden');
    el.multiRulePill.textContent = RULE_LABELS[multiRule] || '🎯 ミラー100球';

    const isMirror = multiRule === 'mirror100';
    const isTimeLimit = multiRule === 'timelimit';
    const isAttack = multiRule === 'attack';

    el.multiMirrorPill.classList.toggle('hidden', !isMirror);
    el.multiTargetPill.classList.toggle('hidden', !isMirror);
    el.multiTimerPill.classList.toggle('hidden', !isTimeLimit);
    el.rainbowGaugeWrap.classList.toggle('hidden', !isTimeLimit);
    el.multiAttackPill.classList.toggle('hidden', !isAttack);
    el.attackStockWrap.classList.toggle('hidden', !isAttack);

    if (isMirror) {
      mirrorQueue = buildMirrorQueue(matchInfo.seed || 12345);
      mirrorCursor = 0;
      dropsLeft = MIRROR_MAX_DROPS;
      el.multiMirrorPill.textContent = '残り ' + dropsLeft + '/' + MIRROR_MAX_DROPS + ' 球';
    }
    if (isTimeLimit) {
      timeLimitEndAt = Date.now() + TIME_LIMIT_TOTAL_SEC * 1000;
      rainbowProgress = 0;
      el.multiTimerPill.textContent = '⏱️ 03:00';
      el.multiTimerPill.classList.remove('urgent');
      el.rainbowGaugeFill.style.width = '0%';
      el.rainbowSpeedTag.textContent = '5.0秒';
    }
    if (isAttack) {
      attackEvoCount = 0;
      attackSendStock = [];
      incomingAttackQueue = [];
      attackDropAccumMs = 0;
      el.multiAttackPill.textContent = '⚡ 0/5';
    }

    renderOpponentsStrip(matchInfo.players, matchInfo.myId);
    beginCommonGame();
    if (isAttack) updateAttackStockUI();
  }

  function beginCommonGame() {
    switchScreen('game');
    score = 0;
    overflowMs = 0;
    canDrop = true;
    isPaused = false;
    isPlaying = true;
    particles = [];
    popups = [];
    if (dropCooldownTimer) { clearTimeout(dropCooldownTimer); dropCooldownTimer = null; }
    if (mirrorFinishTimer) { clearTimeout(mirrorFinishTimer); mirrorFinishTimer = null; }

    el.dangerBanner.classList.add('hidden');
    el.attackToast.classList.add('hidden');

    if (gameMode === 'multi' && multiRule === 'mirror100' && mirrorQueue.length >= 2) {
      currentPrefIndex = mirrorQueue[0];
      nextPrefIndex = mirrorQueue[1];
      mirrorCursor = 2;
    } else {
      currentPrefIndex = randomDropIndex();
      nextPrefIndex = randomDropIndex();
    }
    dropX = CANVAS_W / 2;

    updateScoreHud();
    initPhysicsWorld();
    resizeGameCanvas();
    drawNextPreview();
    drawEvolutionRing();
    startLoop();
  }

  function endGame(reason) {
    if (!isPlaying) return;
    isPlaying = false;
    isPaused = false;
    if (mirrorFinishTimer) { clearTimeout(mirrorFinishTimer); mirrorFinishTimer = null; }
    el.dangerBanner.classList.add('hidden');
    if (gameMode === 'multi' && multiRule === 'attack') {
      el.btnSendAttack.disabled = true;
    }

    if (reason === 'survivor' || reason === 'iwate_clear') {
      Audio.playVictory();
    } else {
      Audio.playGameOver();
    }

    if (gameMode === 'solo') {
      const prevBest = bestScore;
      const isNewBest = score > 0 && score >= prevBest;
      updateScoreHud();

      el.soloResultBadge.textContent = reason === 'giveup' ? 'GIVE UP' : 'GAME OVER';
      el.soloResultTitle.textContent = score >= 1000 ? 'すばらしい結果！' : 'おつかれさま！';
      el.soloResultScore.textContent = String(score);
      el.soloResultNewbest.classList.toggle('hidden', !isNewBest);
      el.soloResultRankMsg.textContent = score > 0 ? 'ランキングへ記録を送信中…' : 'スコア0のためランキング未登録';
      el.soloResultModal.classList.remove('hidden');

      if (score > 0) {
        submitSoloScore(score).then((info) => {
          if (info && info.rank > 0) {
            el.soloResultRankMsg.textContent = '🏆 現在のランキング ' + info.rank + '位 にランクイン！';
          } else {
            el.soloResultRankMsg.textContent = RANKING_API_URL
              ? '共有ランキングへ記録しました！'
              : '端末内ランキングへ保存しました！';
          }
        });
      }
      return;
    }

    // マルチ対戦終了 → GASサーバーへ即時同期して確定を待つ
    updateScoreHud();
    if (score > 0) {
      submitSoloScore(score).catch(() => {});
    }
    const prefix = reason === 'iwate_clear'
      ? '🎉 岩手県を一番乗りで達成！'
      : reason === 'survivor'
        ? '🎉 最後まで生き残りました！'
        : reason === '100drops'
          ? '🎯 100球ドロップ完了！スコア：'
          : 'あなたの最終スコア：';
    el.waitingMyScore.textContent = prefix + ' ' + score + '点';
    el.multiWaitingModal.classList.remove('hidden');

    if (multi) {
      if (reason === 'iwate_clear') {
        multi.reportTargetCleared(score);
      } else {
        multi.reportLocalFinish(score, reason);
      }
    }
  }

  function returnToTitle() {
    Audio.playClick();
    isPlaying = false;
    isPaused = false;
    stopLoop();
    if (multi) multi.disconnect(true);
    hideAllModals();
    switchScreen('title');
    drawTitleHero();
  }

  // ==================== キャンバス入力（iPhoneタッチ＆PCマウス） ====================

  function canvasClientXToLogical(clientX) {
    const rect = el.gameCanvas.getBoundingClientRect();
    if (!rect.width) return CANVAS_W / 2;
    return ((clientX - rect.left) / rect.width) * CANVAS_W;
  }

  function onCanvasPointerDown(e) {
    if (!isPlaying || isPaused) return;
    Audio.unlock();
    pointerDragging = true;
    dropX = clampDropX(canvasClientXToLogical(e.clientX), currentPrefIndex);
    try { el.gameCanvas.setPointerCapture(e.pointerId); } catch (_) {}
  }

  function onCanvasPointerMove(e) {
    if (!isPlaying || isPaused) return;
    if (e.pointerType === 'mouse' || pointerDragging) {
      dropX = clampDropX(canvasClientXToLogical(e.clientX), currentPrefIndex);
    }
  }

  function onCanvasPointerUp(e) {
    if (!pointerDragging) return;
    pointerDragging = false;
    if (!isPlaying || isPaused) return;
    dropX = clampDropX(canvasClientXToLogical(e.clientX), currentPrefIndex);
    performDrop(false);
  }

  function onCanvasPointerCancel() {
    pointerDragging = false;
  }

  // ==================== ランキング（TOP 100）＆対戦戦歴（直近100戦） ====================

  function loadLocalScores() {
    try {
      const parsed = JSON.parse(localStorage.getItem(LS_RANKING) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function saveLocalScores(list) {
    try {
      const sorted = list
        .slice()
        .sort((a, b) => (b.score - a.score) || String(b.date || '').localeCompare(String(a.date || '')))
        .slice(0, MAX_TOP);
      localStorage.setItem(LS_RANKING, JSON.stringify(sorted));
      return sorted;
    } catch (_) {
      return list;
    }
  }

  function loadLocalMatches() {
    try {
      const parsed = JSON.parse(localStorage.getItem(LS_MATCHES) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function saveLocalMatches(list) {
    try {
      const dedup = [];
      const seen = new Set();
      for (let i = 0; i < list.length; i++) {
        const m = list[i];
        if (!m || !m.matchId || seen.has(m.matchId)) continue;
        seen.add(m.matchId);
        dedup.push(m);
      }
      dedup.sort((a, b) => (b.finishedAt || 0) - (a.finishedAt || 0));
      const trimmed = dedup.slice(0, MAX_MATCHES);
      localStorage.setItem(LS_MATCHES, JSON.stringify(trimmed));
      return trimmed;
    } catch (_) {
      return list;
    }
  }

  async function submitSoloScore(finalScore) {
    const entry = {
      id: 'sc_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7),
      name: getPlayerName(),
      score: Math.floor(finalScore),
      date: formatDateYMDHM(new Date())
    };

    const localList = loadLocalScores();
    localList.push(entry);
    const savedLocal = saveLocalScores(localList);
    let localRank = savedLocal.findIndex((x) => x.id === entry.id) + 1;

    if (!RANKING_API_URL) {
      return { online: false, rank: localRank, list: savedLocal };
    }

    try {
      const res = await fetch(RANKING_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        body: JSON.stringify(entry)
      });
      const json = await res.json();
      if (json && json.ok) {
        const remoteList = Array.isArray(json.top100) ? json.top100 : (Array.isArray(json.top10) ? json.top10 : []);
        if (remoteList.length) saveLocalScores(remoteList);
        return { online: true, rank: Number(json.rank) || 0, list: remoteList };
      }
    } catch (_) {}

    return { online: false, rank: localRank, list: savedLocal };
  }

  async function submitMatchRecord(resultObj) {
    const record = {
      type: 'match',
      matchId: resultObj.matchId,
      rule: resultObj.rule === 'mirror100' ? 'ミラー100球' : (resultObj.rule || 'ミラー100球'),
      date: formatDateYMDHM(new Date(resultObj.finishedAt || Date.now())),
      finishedAt: resultObj.finishedAt || Date.now(),
      players: (resultObj.results || []).map((r) => ({
        rank: r.rank,
        name: r.name,
        score: r.score
      }))
    };

    const localList = loadLocalMatches();
    localList.unshift(record);
    saveLocalMatches(localList);

    if (!RANKING_API_URL) {
      return { online: false };
    }

    try {
      const res = await fetch(RANKING_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        body: JSON.stringify(record)
      });
      const json = await res.json();
      if (json && json.ok && Array.isArray(json.matches)) {
        saveLocalMatches(json.matches);
        return { online: true };
      }
    } catch (_) {}

    return { online: false };
  }

  async function fetchRankingData(tab) {
    if (!RANKING_API_URL) {
      el.rankingSourceBadge.textContent = 'ローカル保存（オフライン）';
      el.rankingSourceBadge.classList.remove('online');
      rankingCacheScores = loadLocalScores();
      rankingCacheMatches = loadLocalMatches();
      rankingTotalScores = rankingCacheScores.length;
      rankingTotalMatches = rankingCacheMatches.length;
      return;
    }

    el.rankingSourceBadge.textContent = '同期中…';
    el.rankingSourceBadge.classList.remove('online');
    try {
      const url = RANKING_API_URL + (RANKING_API_URL.includes('?') ? '&' : '?') + 'type=' + (tab === 'matches' ? 'matches' : 'score');
      const res = await fetch(url, { cache: 'no-store' });
      const json = await res.json();
      if (json && json.ok) {
        if (tab === 'matches') {
          rankingCacheMatches = Array.isArray(json.matches) ? json.matches.slice(0, MAX_MATCHES) : [];
          rankingTotalMatches = Number(json.total) || rankingCacheMatches.length;
          saveLocalMatches(rankingCacheMatches);
        } else {
          const rawScores = Array.isArray(json.top100) ? json.top100 : (Array.isArray(json.top10) ? json.top10 : []);
          rankingCacheScores = rawScores.slice(0, MAX_TOP);
          rankingTotalScores = Number(json.total) || rankingCacheScores.length;
          saveLocalScores(rankingCacheScores);
        }
        el.rankingSourceBadge.textContent = '☁️ 共有スプレッドシート';
        el.rankingSourceBadge.classList.add('online');
        return;
      }
    } catch (_) {}

    el.rankingSourceBadge.textContent = 'ローカル保存（自動フォールバック）';
    el.rankingSourceBadge.classList.remove('online');
    rankingCacheScores = loadLocalScores();
    rankingCacheMatches = loadLocalMatches();
    rankingTotalScores = rankingCacheScores.length;
    rankingTotalMatches = rankingCacheMatches.length;
  }

  function renderRankingModalList() {
    const myName = getPlayerName();

    if (activeRankingTab === 'score') {
      el.matchSummaryBar.classList.add('hidden');
      const list = rankingCacheScores;
      const total = Math.max(rankingTotalScores, list.length);
      el.rankingTotalBadge.textContent = '全 ' + total.toLocaleString() + ' 件中 TOP ' + Math.min(MAX_TOP, list.length);
      if (!list || list.length === 0) {
        el.rankingList.innerHTML = '<div class="empty-state">まだ記録がありません。<br>1人で遊んでスコアを登録しよう！</div>';
        return;
      }
      const html = list.slice(0, MAX_TOP).map((item, idx) => {
        const rank = idx + 1;
        const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : rank + '位';
        const isMine = item.name === myName;
        return (
          '<div class="rank-row' + (isMine ? ' mine' : '') + '">' +
            '<div class="rank-pos">' + medal + '</div>' +
            '<div class="rank-info">' +
              '<div class="rank-name">' + escapeHtml(item.name || 'ななし') + '</div>' +
              '<div class="rank-date">' + escapeHtml(item.date || '') + '</div>' +
            '</div>' +
            '<div class="rank-score">' + Number(item.score || 0).toLocaleString() + '</div>' +
          '</div>'
        );
      }).join('');
      el.rankingList.innerHTML = html;
      return;
    }

    // 対戦戦歴タブ（直近100戦＋総件数＋勝敗サマリー）
    const matches = rankingCacheMatches;
    const totalMatches = Math.max(rankingTotalMatches, matches.length);
    el.rankingTotalBadge.textContent = '全 ' + totalMatches.toLocaleString() + ' 戦中 直近 ' + Math.min(MAX_MATCHES, matches.length) + ' 戦';
    el.matchSummaryBar.classList.remove('hidden');

    let myGames = 0;
    let myWins = 0;
    for (let i = 0; i < matches.length; i++) {
      const players = Array.isArray(matches[i].players) ? matches[i].players : [];
      const me = players.find((p) => p.name === myName);
      if (me) {
        myGames++;
        if (Number(me.rank) === 1) myWins++;
      }
    }
    const myLosses = Math.max(0, myGames - myWins);
    const winRate = myGames > 0 ? Math.round((myWins / myGames) * 100) : 0;

    el.matchSummaryBar.innerHTML =
      '<span>全 <strong>' + totalMatches.toLocaleString() + '</strong>戦（直近' + matches.length + '戦表示）</span>' +
      '<span>' + escapeHtml(myName) + '：<strong>' + myWins + '勝 ' + myLosses + '敗</strong>（勝率 ' + winRate + '%）</span>';

    if (!matches || matches.length === 0) {
      el.rankingList.innerHTML = '<div class="empty-state">まだ対戦戦歴がありません。<br>「みんなで対戦」で遊ぶと自動で記録されます！</div>';
      return;
    }

    const html = matches.slice(0, MAX_MATCHES).map((m) => {
      const ruleText = RULE_LABELS[m.rule] || m.rule || '🎯 ミラー100球';
      const players = Array.isArray(m.players) ? m.players : [];
      const lines = players.map((p) => {
        const isFirst = Number(p.rank) === 1;
        const badge = isFirst ? '👑 1位' : p.rank + '位';
        return (
          '<div class="match-player-line' + (isFirst ? ' winner' : '') + '">' +
            '<span>' + badge + ' ' + escapeHtml(p.name || 'ななし') + '</span>' +
            '<span>' + Number(p.score || 0).toLocaleString() + '点</span>' +
          '</div>'
        );
      }).join('');

      return (
        '<div class="match-card">' +
          '<div class="match-card-head">' +
            '<span class="match-rule-tag">' + escapeHtml(ruleText) + '</span>' +
            '<span>' + escapeHtml(m.date || '') + '</span>' +
          '</div>' +
          '<div class="match-players-grid">' + lines + '</div>' +
        '</div>'
      );
    }).join('');
    el.rankingList.innerHTML = html;
  }

  async function openRankingModal(initialTab) {
    Audio.unlock();
    Audio.playClick();
    savePlayerName();
    activeRankingTab = initialTab || 'score';
    el.tabScore.classList.toggle('active', activeRankingTab === 'score');
    el.tabMatches.classList.toggle('active', activeRankingTab === 'matches');
    el.rankingModal.classList.remove('hidden');
    el.rankingList.innerHTML = '<div class="empty-state">読み込み中…</div>';

    await fetchRankingData(activeRankingTab);
    renderRankingModalList();
  }

  // ==================== マルチ対戦UI連携 ====================

  function renderOpponentsStrip(players, myId) {
    const html = players.map((p) => {
      const isMe = p.id === myId;
      const isDanger = !p.finished && Number(p.danger || 0) > 0.25;
      const statusMark = p.targetCleared ? '👑' : (p.finished ? '🏁' : (isDanger ? '⚠️' : ''));
      const subText = multiRule === 'mirror100' && !p.finished && p.dropsLeft !== undefined
        ? p.score + ' (' + p.dropsLeft + ')'
        : String(Number(p.score || 0));
      return (
        '<div class="opp-chip' + (isMe ? ' me' : '') + (p.finished ? ' finished' : '') + (isDanger ? ' danger' : '') + '">' +
          '<span class="opp-name">' + statusMark + (isMe ? '★' : '') + escapeHtml(p.name) + '</span>' +
          '<span class="opp-score">' + subText + '</span>' +
        '</div>'
      );
    }).join('');
    el.opponentsStrip.innerHTML = html;
  }

  function renderWaitingPlayers(players, myId) {
    const html = players.map((p) => {
      const isMe = p.id === myId;
      const tag = p.finished ? '終了 ' + p.score + '点' : 'プレイ中…';
      return (
        '<div class="lobby-player-item' + (isMe ? ' me' : '') + '">' +
          '<span>' + (p.isHost ? '👑 ' : '🙋 ') + escapeHtml(p.name) + (isMe ? '（あなた）' : '') + '</span>' +
          '<span class="player-tag">' + tag + '</span>' +
        '</div>'
      );
    }).join('');
    el.waitingPlayerList.innerHTML = html;
  }

  function renderLobbyUI(state) {
    const isHost = state.role === 'host';
    el.lobbyRoleBanner.textContent = isHost
      ? '👑 あなたはホストです（ルール選択・開始ができます）'
      : '🙋 あなたは参加者です（ホストの開始を待機中）';

    // ルールカード状態更新
    const ruleBtns = el.ruleSelector.querySelectorAll('.rule-card');
    ruleBtns.forEach((btn) => {
      const active = btn.getAttribute('data-rule') === state.rule;
      btn.classList.toggle('active', active);
      btn.classList.toggle('readonly', !isHost);
    });

    // 参加者リスト
    el.lobbyPlayerCount.textContent = '(' + state.players.length + '/4)';
    if (state.players.length === 0) {
      el.lobbyPlayerList.innerHTML = '<div class="empty-state">ホストの部屋を探しています…</div>';
    } else {
      el.lobbyPlayerList.innerHTML = state.players.map((p) => {
        const isMe = p.id === state.myId;
        return (
          '<div class="lobby-player-item' + (isMe ? ' me' : '') + '">' +
            '<span>' + (p.isHost ? '👑 ' : '🙋 ') + escapeHtml(p.name) + (isMe ? '（あなた）' : '') + '</span>' +
            '<span class="player-tag">' + (p.isHost ? 'ホスト' : '参加者') + '</span>' +
          '</div>'
        );
      }).join('');
    }

    el.lobbyStatusMsg.textContent = state.statusMsg || '';

    // ホストのみ開始ボタン表示（2〜4人で有効化）
    el.btnMultiStart.classList.toggle('hidden', !isHost);
    el.btnMultiStart.disabled = !(isHost && state.players.length >= 2 && state.players.length <= 4);
  }

  function initMultiManager() {
    multi = new MultiManager(RANKING_API_URL, {
      onConnChange: (status, label) => {
        el.lobbyConnBadge.textContent = label;
        el.lobbyConnBadge.classList.toggle('connected', status === 'connected');
        el.lobbyConnBadge.classList.toggle('error', status === 'error');
      },
      onLobbyUpdate: (state) => {
        renderLobbyUI(state);
      },
      onMatchStart: (matchInfo) => {
        startMultiGame(matchInfo);
      },
      onPlayersUpdated: (players, myId) => {
        renderOpponentsStrip(players, myId);
        if (!el.multiWaitingModal.classList.contains('hidden')) {
          renderWaitingPlayers(players, myId);
        }
      },
      onAttackReceived: (atk) => {
        enqueueIncomingAttack(atk.fromName, atk.prefIndex);
      },
      onWaitingUpdate: (players, myId) => {
        renderWaitingPlayers(players, myId);
      },
      getMyLiveState: () => ({
        score: score,
        danger: Math.min(1, overflowMs / OVERFLOW_LIMIT_MS),
        dropsLeft: dropsLeft
      }),
      onMatchResult: (resultObj, myId, shouldSave) => {
        isPlaying = false;
        if (mirrorFinishTimer) { clearTimeout(mirrorFinishTimer); mirrorFinishTimer = null; }
        el.multiWaitingModal.classList.add('hidden');
        el.multiResultModal.classList.remove('hidden');

        el.multiResultRule.textContent = RULE_LABELS[resultObj.rule] || '対戦結果';
        const myRow = resultObj.results.find((r) => r.playerId === myId);
        if (myRow && myRow.rank === 1) {
          el.multiResultHeadline.textContent = myRow.targetCleared
            ? '🎉 岩手県一番乗りで優勝！'
            : '🎉 優勝おめでとう！';
          Audio.playVictory();
        } else {
          el.multiResultHeadline.textContent = myRow ? '🏆 ' + myRow.rank + '位でフィニッシュ！' : '🏆 対戦結果';
        }

        el.multiResultList.innerHTML = resultObj.results.map((r) => {
          const isFirst = r.rank === 1;
          const isMe = r.playerId === myId;
          const medal = r.rank === 1 ? '🥇' : r.rank === 2 ? '🥈' : r.rank === 3 ? '🥉' : r.rank + '位';
          const clearTag = r.targetCleared ? ' 🗻岩手達成' : '';
          return (
            '<div class="multi-res-row' + (isFirst ? ' first' : '') + (isMe ? ' me' : '') + '">' +
              '<div class="rank-pos">' + medal + '</div>' +
              '<div class="rank-name">' + escapeHtml(r.name) + (isMe ? '（あなた）' : '') + clearTag + '</div>' +
              '<div class="rank-score">' + Number(r.score || 0).toLocaleString() + '点</div>' +
            '</div>'
          );
        }).join('');

        if (shouldSave) {
          // サーバー側で「対戦履歴」へ自動保存済み。端末ローカルキャッシュへも即時反映
          const localRec = {
            matchId: resultObj.matchId,
            rule: resultObj.rule === 'mirror100' ? 'ミラー100球' : (resultObj.rule || 'ミラー100球'),
            date: formatDateYMDHM(new Date(resultObj.finishedAt || Date.now())),
            finishedAt: resultObj.finishedAt || Date.now(),
            players: (resultObj.results || []).map((r) => ({ rank: r.rank, name: r.name, score: r.score }))
          };
          const localList = loadLocalMatches();
          localList.unshift(localRec);
          saveLocalMatches(localList);
          el.multiResultSaveMsg.textContent = RANKING_API_URL
            ? '☁️ 共有対戦戦歴へ自動保存しました'
            : '💾 対戦戦歴へ自動保存しました';
        }
      }
    });
  }

  // ==================== イベントリスナー登録 ====================

  function bindEvents() {
    // 名前保存
    el.playerNameInput.addEventListener('input', savePlayerName);
    el.playerNameInput.addEventListener('change', savePlayerName);

    // 音声・BGM切替
    [el.titleBtnSe, el.btnSe].forEach((btn) => {
      btn.addEventListener('click', () => {
        Audio.unlock();
        Audio.toggleSe();
        updateAudioButtons();
      });
    });
    [el.titleBtnBgm, el.btnBgm].forEach((btn) => {
      btn.addEventListener('click', () => {
        Audio.unlock();
        Audio.toggleBgm();
        updateAudioButtons();
      });
    });

    // タイトル画面アクション
    el.btnPlaySolo.addEventListener('click', startSoloGame);
    el.btnOpenRanking.addEventListener('click', () => openRankingModal('score'));
    el.btnPlayMulti.addEventListener('click', () => {
      Audio.unlock();
      Audio.playClick();
      savePlayerName();
      el.multiRoleModal.classList.remove('hidden');
    });

    // マルチ役割選択（明示選択・自動昇格なし）
    el.btnCloseRole.addEventListener('click', () => el.multiRoleModal.classList.add('hidden'));
    el.btnRoleHome.addEventListener('click', () => el.multiRoleModal.classList.add('hidden'));
    el.btnRoleHost.addEventListener('click', () => {
      Audio.unlock();
      Audio.playClick();
      el.multiRoleModal.classList.add('hidden');
      el.multiLobbyModal.classList.remove('hidden');
      multi.startAsHost(getPlayerName());
    });
    el.btnRoleGuest.addEventListener('click', () => {
      Audio.unlock();
      Audio.playClick();
      el.multiRoleModal.classList.add('hidden');
      el.multiLobbyModal.classList.remove('hidden');
      multi.startAsGuest(getPlayerName());
    });

    // ロビー操作
    el.ruleSelector.querySelectorAll('.rule-card').forEach((card) => {
      card.addEventListener('click', () => {
        if (!multi || multi.role !== 'host') return;
        Audio.playClick();
        multi.setRule(card.getAttribute('data-rule'));
      });
    });
    el.btnMultiStart.addEventListener('click', () => {
      Audio.unlock();
      Audio.playClick();
      if (multi) multi.startMatchAsHost();
    });
    el.btnLobbyReset.addEventListener('click', () => {
      Audio.playClick();
      if (multi) multi.resetConnection();
    });
    el.btnLobbyHome.addEventListener('click', returnToTitle);

    // ギブアップ
    el.btnGiveup.addEventListener('click', () => {
      if (!isPlaying) return;
      Audio.playClick();
      isPaused = (gameMode === 'solo'); // マルチ中は対戦進行を止めない
      el.giveupDesc.textContent = gameMode === 'multi'
        ? 'ギブアップすると現在のスコアで対戦を終了します。'
        : '現在のスコア（' + score + '点）で終了します。';
      el.giveupModal.classList.remove('hidden');
    });
    el.btnGiveupCancel.addEventListener('click', () => {
      Audio.playClick();
      isPaused = false;
      el.giveupModal.classList.add('hidden');
    });
    el.btnGiveupConfirm.addEventListener('click', () => {
      Audio.playClick();
      el.giveupModal.classList.add('hidden');
      isPaused = false;
      endGame('giveup');
    });

    // ソロ結果モーダル
    el.btnSoloRetry.addEventListener('click', startSoloGame);
    el.btnSoloRanking.addEventListener('click', () => {
      openRankingModal('score');
    });
    el.btnSoloHome.addEventListener('click', returnToTitle);

    // アタック任意送信ボタン
    el.btnSendAttack.addEventListener('click', () => {
      Audio.unlock();
      fireStockedAttack();
    });

    // マルチ待機＆リザルトモーダル
    el.btnWaitingRecheck.addEventListener('click', () => {
      Audio.playClick();
      if (multi) multi.recheckResult();
      showToast('🔄 結果を再確認しています…', 1400);
    });
    el.btnWaitingReset.addEventListener('click', () => {
      Audio.playClick();
      stopLoop();
      el.multiWaitingModal.classList.add('hidden');
      switchScreen('title');
      el.multiLobbyModal.classList.remove('hidden');
      if (multi) multi.resetConnection();
    });
    el.btnWaitingHome.addEventListener('click', returnToTitle);

    el.btnMultiBackLobby.addEventListener('click', () => {
      Audio.playClick();
      stopLoop();
      el.multiResultModal.classList.add('hidden');
      switchScreen('title');
      el.multiLobbyModal.classList.remove('hidden');
      if (multi) multi.returnToLobby();
    });
    el.btnMultiOpenHistory.addEventListener('click', () => {
      openRankingModal('matches');
    });
    el.btnMultiHome.addEventListener('click', returnToTitle);

    // ランキングモーダル
    const closeRanking = () => {
      Audio.playClick();
      el.rankingModal.classList.add('hidden');
    };
    el.btnCloseRanking.addEventListener('click', closeRanking);
    el.btnRankingOk.addEventListener('click', closeRanking);
    el.tabScore.addEventListener('click', async () => {
      if (activeRankingTab === 'score') return;
      Audio.playClick();
      activeRankingTab = 'score';
      el.tabScore.classList.add('active');
      el.tabMatches.classList.remove('active');
      el.rankingList.innerHTML = '<div class="empty-state">読み込み中…</div>';
      await fetchRankingData('score');
      renderRankingModalList();
    });
    el.tabMatches.addEventListener('click', async () => {
      if (activeRankingTab === 'matches') return;
      Audio.playClick();
      activeRankingTab = 'matches';
      el.tabMatches.classList.add('active');
      el.tabScore.classList.remove('active');
      el.rankingList.innerHTML = '<div class="empty-state">読み込み中…</div>';
      await fetchRankingData('matches');
      renderRankingModalList();
    });
    el.btnRefreshRanking.addEventListener('click', async () => {
      Audio.playClick();
      el.rankingList.innerHTML = '<div class="empty-state">更新中…</div>';
      await fetchRankingData(activeRankingTab);
      renderRankingModalList();
    });

    // ゲームキャンバス操作
    el.gameCanvas.addEventListener('pointerdown', onCanvasPointerDown);
    el.gameCanvas.addEventListener('pointermove', onCanvasPointerMove);
    el.gameCanvas.addEventListener('pointerup', onCanvasPointerUp);
    el.gameCanvas.addEventListener('pointercancel', onCanvasPointerCancel);

    // iPhone Safari の画面バウンス防止（ランキング等のスクロール領域は確実に除外！）
    document.addEventListener('touchmove', (e) => {
      const target = e.target;
      if (
        target &&
        typeof target.closest === 'function' &&
        target.closest('.ranking-list, .multi-result-list, .scrollable, input, textarea, select')
      ) {
        return; // スクロール許可！
      }
      e.preventDefault();
    }, { passive: false });

    window.addEventListener('resize', () => {
      if (el.gameScreen.classList.contains('active')) {
        resizeGameCanvas();
      }
    });

    window.addEventListener('beforeunload', () => {
      if (multi) multi.disconnect(true);
    });
  }

  // ==================== 初期化 ====================

  function init() {
    try {
      const savedName = localStorage.getItem(LS_NAME) || '';
      el.playerNameInput.value = savedName;
    } catch (_) {}

    updateScoreHud();
    updateAudioButtons();
    initMultiManager();
    bindEvents();
    drawTitleHero();

    // Service Worker 登録（GitHub Pages / PWA対応）
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.protocol === 'http:')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
