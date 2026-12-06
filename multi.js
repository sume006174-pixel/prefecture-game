/**
 * 都道府県ゲーム — GAS CacheService 高速メモリ同期マルチ対戦エンジン（2〜4人）
 *
 * 仕様:
 * - 通信はすべて RANKING_API_URL（Google Apps Script）への fetch POST（Content-Type: text/plain; charset=utf-8）
 * - エンドポイント: vs_create / vs_join / vs_rule / vs_start / vs_sync / vs_leave / vs_reset
 * - 役割明示選択: ホスト / 参加者（参加者は絶対に自動ホスト昇格しない）
 * - 最新3ルール:
 *   1. mirror50（ミラー50球：共通シード・50球以内・岩手県一番乗り即勝利）
 *   2. timelimit（タイムリミット：3分間・段階加速＋連打対策）
 *   3. attack（アタック：5回シンカでストック最大2個・任意タイミング送信・生き残り戦）
 * - サーバー側で全員終了／目標達成／残り1人生存を即確定し、待機フリーズを構造上ゼロにする
 */
(function (global) {
  'use strict';

  const MAX_PLAYERS = 4;
  const POLL_INTERVAL_MS = 1600;

  const RULE_LABELS = {
    mirror100: '🎯 ミラー100球',
    'ミラー100球': '🎯 ミラー100球',
    mirror50: '🎯 ミラー50球',
    timelimit: '⏱️ タイムリミット',
    'タイムリミット': '⏱️ タイムリミット',
    attack: '⚡ アタック',
    'アタック': '⚡ アタック'
  };

  function makeUid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  class MultiManager {
    constructor(apiUrl, callbacks) {
      this.apiUrl = String(apiUrl || '').trim();
      this.cb = callbacks || {};
      this.playerId = makeUid('p');
      this.playerName = 'ななし';
      this.role = null; // 'host' | 'guest' | null
      this.phase = 'idle'; // 'idle' | 'lobby' | 'playing' | 'waiting' | 'result'

      this.roomId = null;
      this.hostId = null;
      this.rule = 'mirror100';
      this.players = [];
      this.seed = 0;
      this.matchId = '';
      this.startAt = 0;
      this.finalResults = null;

      this.joined = false;
      this.pollTimer = null;
      this.syncInFlight = false;
      this.pendingSyncImmediate = false;

      // ローカル同期ペイロード状態
      this.localFinished = false;
      this.localAlive = true;
      this.localTargetCleared = false;
      this.localReason = '';
      this.pendingOutgoingAttacks = []; // [{ attackId, prefIndex }]
      this.lastAttackSeq = 0;
      this.seenAttackIds = new Set();
      this.savedMatchIds = new Set();
    }

    setApiUrl(url) {
      this.apiUrl = String(url || '').trim();
    }

    setPlayerName(name) {
      const cleaned = String(name || '').trim().slice(0, 12);
      this.playerName = cleaned || 'ななし';
    }

    getRuleLabel(rule) {
      return RULE_LABELS[rule || this.rule] || '🎯 ミラー100球';
    }

    // ==================== GAS POST 共通 ====================

    async _post(payload) {
      if (!this.apiUrl) {
        this._setConnState('error', 'API未設定');
        return { ok: false, error: 'RANKING_API_URL が未設定です' };
      }
      try {
        const res = await fetch(this.apiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          body: JSON.stringify(payload)
        });
        const json = await res.json();
        if (json && json.ok) {
          this._setConnState('connected', 'GAS高速接続');
        }
        return json || { ok: false, error: '空のレスポンス' };
      } catch (err) {
        this._setConnState('error', '通信リトライ中…');
        return { ok: false, error: String(err) };
      }
    }

    // ==================== 役割開始（ホスト／参加者） ====================

    async startAsHost(name) {
      this._stopPolling();
      this.setPlayerName(name);
      this.role = 'host';
      this.phase = 'lobby';
      this.joined = false;
      this.roomId = null;
      this.hostId = this.playerId;
      this.matchId = '';
      this.finalResults = null;
      this._resetLocalMatchFlags();

      this._setConnState('connecting', '部屋を作成中…');
      this._emitLobbyUpdate('サーバーに新しい部屋を作成しています…');

      const res = await this._post({
        type: 'vs_create',
        playerId: this.playerId,
        name: this.playerName,
        rule: this.rule
      });

      if (this.phase !== 'lobby' || this.role !== 'host') return;

      if (res && res.ok && res.room) {
        this.joined = true;
        this._applyRoomState(res.room, '部屋を作成しました！参加者を待っています…');
        this._startPolling();
      } else {
        this._setConnState('error', '作成失敗');
        this._emitLobbyUpdate('部屋の作成に失敗しました。「通信リセット」をお試しください。');
      }
    }

    async startAsGuest(name) {
      this._stopPolling();
      this.setPlayerName(name);
      this.role = 'guest'; // 参加者は絶対に自動ホスト昇格しない
      this.phase = 'lobby';
      this.joined = false;
      this.roomId = null;
      this.hostId = null;
      this.players = [];
      this.matchId = '';
      this.finalResults = null;
      this._resetLocalMatchFlags();

      this._setConnState('connecting', '部屋を検索中…');
      this._emitLobbyUpdate('ホストの部屋を探しています…（ホストが部屋を作ると自動で参加します）');

      await this._tryGuestJoin();
      if (this.phase === 'lobby' && this.role === 'guest') {
        this._startPolling();
      }
    }

    async _tryGuestJoin() {
      if (this.role !== 'guest' || this.phase !== 'lobby') return;
      const res = await this._post({
        type: 'vs_join',
        playerId: this.playerId,
        name: this.playerName,
        lastAttackSeq: 0
      });
      if (this.role !== 'guest' || this.phase !== 'lobby') return;

      if (res && res.ok && res.room) {
        this.joined = true;
        this._applyRoomState(res.room, '参加完了！ホストがゲームを開始するのを待っています…');
      } else if (res && res.code === 'NO_ROOM') {
        this.joined = false;
        this.roomId = null;
        this.players = [];
        this._setConnState('connecting', 'ホスト待機中');
        this._emitLobbyUpdate('ホストの部屋を待っています…（ホストが「部屋をつくる」を押すと参加できます）');
      } else if (res && res.code === 'ROOM_FULL') {
        this.joined = false;
        this._emitLobbyUpdate('満員（4/4）のため入室できませんでした。');
      } else if (res && res.code === 'IN_PROGRESS') {
        this.joined = false;
        this._emitLobbyUpdate('現在対戦が進行中です。終了後に自動で参加できます…');
      }
    }

    async setRule(rule) {
      if (this.role !== 'host' || this.phase !== 'lobby') return;
      if (!RULE_LABELS[rule]) return;
      this.rule = rule;
      this._emitLobbyUpdate('ルールを変更しています…');
      const res = await this._post({
        type: 'vs_rule',
        playerId: this.playerId,
        rule: rule
      });
      if (res && res.ok && res.room && this.phase === 'lobby') {
        this._applyRoomState(res.room, 'ルールを「' + RULE_LABELS[rule] + '」に変更しました');
      }
    }

    async startMatchAsHost() {
      if (this.role !== 'host' || this.phase !== 'lobby') return false;
      if (this.players.length < 2 || this.players.length > MAX_PLAYERS) return false;

      this._emitLobbyUpdate('ゲームを開始しています…');
      const res = await this._post({
        type: 'vs_start',
        playerId: this.playerId
      });
      if (res && res.ok && res.room) {
        this._applyRoomState(res.room, '');
        return true;
      }
      this._emitLobbyUpdate('開始できませんでした。参加人数を確認してください。');
      return false;
    }

    async resetConnection() {
      const currentRole = this.role;
      const currentName = this.playerName;
      this._stopPolling();
      this._setConnState('connecting', 'リセット中…');
      await this._post({ type: 'vs_reset', playerId: this.playerId });

      if (currentRole === 'host') {
        await this.startAsHost(currentName);
      } else if (currentRole === 'guest') {
        await this.startAsGuest(currentName);
      }
    }

    disconnect(notifyLeave) {
      const shouldNotify = notifyLeave && this.phase === 'lobby' && this.joined && this.apiUrl;
      const pid = this.playerId;

      this._stopPolling();
      this.phase = 'idle';
      this.role = null;
      this.joined = false;
      this.roomId = null;
      this.hostId = null;
      this.matchId = '';
      this.players = [];
      this.finalResults = null;
      this._resetLocalMatchFlags();

      if (shouldNotify) {
        fetch(this.apiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          body: JSON.stringify({ type: 'vs_leave', playerId: pid }),
          keepalive: true
        }).catch(() => {});
      }
    }

    returnToLobby() {
      if (this.role === 'host') {
        this.startAsHost(this.playerName);
      } else if (this.role === 'guest') {
        this.startAsGuest(this.playerName);
      }
    }

    // ==================== ポーリング＆同期（vs_sync） ====================

    _startPolling() {
      this._stopPolling();
      this.pollTimer = setInterval(() => {
        this._tickPoll();
      }, POLL_INTERVAL_MS);
    }

    _stopPolling() {
      if (this.pollTimer) {
        clearInterval(this.pollTimer);
        this.pollTimer = null;
      }
    }

    async _tickPoll() {
      if (this.phase === 'idle' || this.phase === 'result') return;
      if (this.syncInFlight) return;
      this.syncInFlight = true;

      try {
        if (this.phase === 'lobby' && this.role === 'guest' && !this.joined) {
          await this._tryGuestJoin();
          return;
        }
        await this._sendVsSync();
      } finally {
        this.syncInFlight = false;
        if (this.pendingSyncImmediate && (this.phase === 'playing' || this.phase === 'waiting')) {
          this.pendingSyncImmediate = false;
          this._tickPoll();
        }
      }
    }

    triggerImmediateSync() {
      if (this.phase !== 'playing' && this.phase !== 'waiting') return;
      if (this.syncInFlight) {
        this.pendingSyncImmediate = true;
        return;
      }
      this._tickPoll();
    }

    async _sendVsSync() {
      const live = this.cb.getMyLiveState ? this.cb.getMyLiveState() : {};
      const outBatch = this.pendingOutgoingAttacks.slice();

      const payload = {
        type: 'vs_sync',
        playerId: this.playerId,
        name: this.playerName,
        score: Math.max(0, Math.floor(Number(live.score) || 0)),
        danger: Math.max(0, Math.min(1, Number(live.danger) || 0)),
        dropsLeft: live.dropsLeft !== undefined ? live.dropsLeft : 100,
        finished: this.localFinished,
        alive: this.localAlive,
        targetCleared: this.localTargetCleared,
        reason: this.localReason,
        outgoingAttacks: outBatch,
        lastAttackSeq: this.lastAttackSeq
      };

      const res = await this._post(payload);
      if (this.phase === 'idle') return;

      if (!res || !res.ok) {
        if (res && res.code === 'NO_ROOM' && this.phase === 'lobby' && this.role === 'guest') {
          this.joined = false;
          this.roomId = null;
          this.players = [];
          this._emitLobbyUpdate('ホストが部屋を閉じました。新しい部屋を待機しています…');
        }
        return;
      }

      // 送信成功したアタックをキューから除去
      if (outBatch.length > 0) {
        const sentIds = new Set(outBatch.map((a) => a.attackId));
        this.pendingOutgoingAttacks = this.pendingOutgoingAttacks.filter((a) => !sentIds.has(a.attackId));
      }

      if (res.room) {
        this._applyRoomState(res.room, '');
      }
    }

    // ==================== プレイ中アクション（攻撃・終了・目標達成） ====================

    queueOutgoingAttack(prefIndex) {
      if (this.phase !== 'playing' || this.rule !== 'attack') return;
      this.pendingOutgoingAttacks.push({
        attackId: makeUid('atk'),
        prefIndex: Math.max(0, Math.min(10, Math.floor(Number(prefIndex) || 0)))
      });
      this.triggerImmediateSync();
    }

    reportTargetCleared(score) {
      if (this.phase !== 'playing' && this.phase !== 'waiting') return;
      this.localTargetCleared = true;
      this.localFinished = true;
      this.localAlive = true;
      this.localReason = 'iwate_clear';
      this.phase = 'waiting';
      if (this.cb.onWaitingUpdate) {
        this.cb.onWaitingUpdate(this.players, this.playerId);
      }
      this.triggerImmediateSync();
    }

    reportLocalFinish(score, reason) {
      if (this.phase !== 'playing' && this.phase !== 'waiting') return;
      this.localFinished = true;
      this.localAlive = (reason === 'survivor' || reason === 'iwate_clear');
      this.localReason = reason || 'gameover';
      this.phase = 'waiting';
      if (this.cb.onWaitingUpdate) {
        this.cb.onWaitingUpdate(this.players, this.playerId);
      }
      this.triggerImmediateSync();
    }

    recheckResult() {
      this.triggerImmediateSync();
    }

    // ==================== サーバー状態反映 ====================

    _applyRoomState(room, customStatusMsg) {
      this.roomId = room.roomId || this.roomId;
      this.hostId = room.hostId || this.hostId;
      this.rule = room.rule || this.rule;
      this.players = Array.isArray(room.players) ? room.players : [];

      if (room.latestAttackSeq && room.latestAttackSeq > this.lastAttackSeq) {
        this.lastAttackSeq = room.latestAttackSeq;
      }

      // 受信アタック処理
      if (this.phase === 'playing' && Array.isArray(room.incomingAttacks)) {
        for (let i = 0; i < room.incomingAttacks.length; i++) {
          const atk = room.incomingAttacks[i];
          if (!atk || !atk.attackId || this.seenAttackIds.has(atk.attackId)) continue;
          this.seenAttackIds.add(atk.attackId);
          if (this.cb.onAttackReceived) {
            this.cb.onAttackReceived({
              fromId: atk.fromId,
              fromName: atk.fromName || '相手',
              prefIndex: Math.max(0, Math.min(10, Math.floor(Number(atk.prefIndex) || 0)))
            });
          }
        }
      }

      // 状態遷移：lobby -> playing
      if (this.phase === 'lobby' && room.status === 'playing' && room.matchId && room.matchId !== this.matchId) {
        const amIn = this.players.some((p) => p.id === this.playerId);
        if (amIn) {
          this._enterPlaying(room);
          return;
        }
      }

      // 状態遷移：playing / waiting -> finished（サーバー即確定！）
      if ((this.phase === 'playing' || this.phase === 'waiting') && room.status === 'finished' && Array.isArray(room.results) && room.results.length > 0) {
        this._enterFinished(room);
        return;
      }

      // 通常更新コールバック
      if (this.phase === 'lobby') {
        let msg = customStatusMsg;
        if (!msg) {
          if (this.role === 'host') {
            msg = this.players.length >= 2
              ? this.players.length + '人が揃いました！「ゲーム開始」を押せます'
              : 'あと1人以上の参加を待っています…';
          } else {
            msg = '参加完了！ホストがゲームを開始するのを待っています…';
          }
        }
        this._emitLobbyUpdate(msg);
      } else if (this.phase === 'playing') {
        if (this.cb.onPlayersUpdated) this.cb.onPlayersUpdated(this.players, this.playerId);
      } else if (this.phase === 'waiting') {
        if (this.cb.onPlayersUpdated) this.cb.onPlayersUpdated(this.players, this.playerId);
        if (this.cb.onWaitingUpdate) this.cb.onWaitingUpdate(this.players, this.playerId);
      }
    }

    _enterPlaying(room) {
      this.phase = 'playing';
      this.matchId = room.matchId;
      this.seed = Number(room.seed) || 12345;
      this.startAt = Number(room.startAt) || Date.now();
      this.rule = room.rule || 'mirror100';
      this.finalResults = null;
      this._resetLocalMatchFlags();

      this._startPolling();

      if (this.cb.onMatchStart) {
        this.cb.onMatchStart({
          matchId: this.matchId,
          rule: this.rule,
          seed: this.seed,
          startAt: this.startAt,
          players: this.players,
          myId: this.playerId,
          role: this.role
        });
      }
    }

    _enterFinished(room) {
      this._stopPolling();
      this.phase = 'result';
      this.finalResults = {
        matchId: room.matchId || this.matchId,
        rule: room.rule || this.rule,
        finishedAt: room.finishedAt || Date.now(),
        results: room.results
      };

      const shouldSaveLocal = !this.savedMatchIds.has(this.finalResults.matchId);
      if (shouldSaveLocal) {
        this.savedMatchIds.add(this.finalResults.matchId);
      }

      if (this.cb.onMatchResult) {
        this.cb.onMatchResult(this.finalResults, this.playerId, shouldSaveLocal);
      }
    }

    _resetLocalMatchFlags() {
      this.localFinished = false;
      this.localAlive = true;
      this.localTargetCleared = false;
      this.localReason = '';
      this.pendingOutgoingAttacks = [];
      this.lastAttackSeq = 0;
      this.seenAttackIds.clear();
    }

    _setConnState(status, label) {
      if (this.cb.onConnChange) this.cb.onConnChange(status, label);
    }

    _emitLobbyUpdate(statusMsg) {
      if (this.cb.onLobbyUpdate) {
        this.cb.onLobbyUpdate({
          role: this.role,
          roomId: this.roomId,
          rule: this.rule,
          players: this.players,
          myId: this.playerId,
          statusMsg: statusMsg || ''
        });
      }
    }
  }

  global.MultiManager = MultiManager;
  global.MULTI_RULE_LABELS = RULE_LABELS;
})(window);
