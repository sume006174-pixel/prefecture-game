/**
 * 都道府県ゲーム — 最大4人オンライン対戦（ntfy.sh SSE + fetch POST）
 *
 * 仕様:
 * - 都道府県ゲーム専用の固定ランダム英数字トピック名を使用
 * - 受信: https://ntfy.sh/<TOPIC>/sse（since指定なし＝過去ログを拾わない）
 * - 送信: fetch POST (Content-Type: text/plain)
 * - 役割明示選択: 「部屋をつくる（ホスト）」/「部屋に入る（参加者）」、参加者は絶対に自動ホスト昇格しない
 * - 3ルール: original（オリジナル）/ timelimit（タイムリミット）/ attack（アタック）
 * - フリーズ防止: 終了後 MATCH_RESULT 受信まで3秒ごとに PLAYER_FINISH を再送
 */
(function (global) {
  'use strict';

  // 都道府県ゲーム専用の固定ランダム英数字トピック名
  const NTFY_TOPIC = 'prefgame_jp_k8m3x9v2w5q7';
  const NTFY_BASE = 'https://ntfy.sh/' + NTFY_TOPIC;
  const NTFY_SSE_URL = NTFY_BASE + '/sse';

  const MAX_PLAYERS = 4;
  const FINISH_RESEND_MS = 3000;

  const RULE_LABELS = {
    original: '🗾 オリジナル',
    timelimit: '⏱️ タイムリミット',
    attack: '⚡ アタック'
  };

  function makeUid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  class MultiManager {
    constructor(callbacks) {
      this.cb = callbacks || {};
      this.playerId = makeUid('p');
      this.playerName = 'ななし';
      this.role = null; // 'host' | 'guest' | null
      this.connected = false;
      this.eventSource = null;

      this.roomId = null;
      this.hostId = null;
      this.rule = 'original';
      this.phase = 'idle'; // 'idle' | 'lobby' | 'playing' | 'waiting' | 'result'
      this.players = []; // [{ id, name, isHost, score, alive, finished, finishedAt, reason }]
      this.matchId = null;
      this.matchStartAt = 0;
      this.finalResults = null;
      this.resultSavedMatchIds = new Set();

      this.seenMsgIds = new Set();
      this.seenAttackIds = new Set();
      this.hostAnnounceTimer = null;
      this.guestDiscoverTimer = null;
      this.finishResendTimer = null;
      this.scoreSyncTimer = null;
      this.myFinishPayload = null;
      this.lastSentScore = -1;
    }

    setPlayerName(name) {
      const cleaned = String(name || '').trim().slice(0, 12);
      this.playerName = cleaned || 'ななし';
    }

    getRuleLabel(rule) {
      return RULE_LABELS[rule || this.rule] || '🗾 オリジナル';
    }

    // ==================== 接続・役割開始 ====================

    startAsHost(name) {
      this.disconnect(false);
      this.setPlayerName(name);
      this.role = 'host';
      this.roomId = makeUid('room');
      this.hostId = this.playerId;
      this.phase = 'lobby';
      this.matchId = null;
      this.finalResults = null;
      this.myFinishPayload = null;
      this.players = [
        {
          id: this.playerId,
          name: this.playerName,
          isHost: true,
          score: 0,
          alive: true,
          finished: false,
          finishedAt: 0,
          reason: ''
        }
      ];

      this._connectSSE();
      this._emitLobbyUpdate('ホストとして部屋を作成しました。参加者を待っています…');
    }

    startAsGuest(name) {
      this.disconnect(false);
      this.setPlayerName(name);
      this.role = 'guest'; // 参加者は絶対に自動ホスト昇格しない
      this.roomId = null;
      this.hostId = null;
      this.phase = 'lobby';
      this.matchId = null;
      this.finalResults = null;
      this.myFinishPayload = null;
      this.players = [];

      this._connectSSE();
      this._emitLobbyUpdate('ホストの部屋を探しています…（ホストが「部屋をつくる」を押すと自動で接続します）');
    }

    resetConnection() {
      const currentRole = this.role;
      const currentName = this.playerName;
      const currentRule = this.rule;
      if (currentRole === 'host') {
        this.rule = currentRule;
        this.startAsHost(currentName);
      } else if (currentRole === 'guest') {
        this.startAsGuest(currentName);
      }
    }

    disconnect(notifyLeave) {
      if (notifyLeave && this.phase === 'lobby' && this.roomId) {
        if (this.role === 'host') {
          this._publish({ type: 'HOST_CLOSED', roomId: this.roomId });
        } else if (this.role === 'guest') {
          this._publish({ type: 'LEAVE_LOBBY', roomId: this.roomId, playerId: this.playerId });
        }
      }

      this._clearTimers();
      if (this.eventSource) {
        try { this.eventSource.close(); } catch (_) {}
        this.eventSource = null;
      }
      this.connected = false;
      this.phase = 'idle';
      this.role = null;
      this.roomId = null;
      this.hostId = null;
      this.matchId = null;
      this.players = [];
      this.myFinishPayload = null;
      this.finalResults = null;
    }

    _clearTimers() {
      if (this.hostAnnounceTimer) { clearInterval(this.hostAnnounceTimer); this.hostAnnounceTimer = null; }
      if (this.guestDiscoverTimer) { clearInterval(this.guestDiscoverTimer); this.guestDiscoverTimer = null; }
      if (this.finishResendTimer) { clearInterval(this.finishResendTimer); this.finishResendTimer = null; }
      if (this.scoreSyncTimer) { clearInterval(this.scoreSyncTimer); this.scoreSyncTimer = null; }
    }

    _connectSSE() {
      if (this.eventSource) {
        try { this.eventSource.close(); } catch (_) {}
        this.eventSource = null;
      }
      this._setConnState('connecting', '接続中…');

      try {
        // since 指定なし：過去ログを拾わない
        const es = new EventSource(NTFY_SSE_URL);
        this.eventSource = es;

        es.onopen = () => {
          this.connected = true;
          this._setConnState('connected', 'オンライン');
          this._onSSEOpened();
        };

        es.onmessage = (evt) => {
          this._handleRawSSE(evt.data);
        };

        es.onerror = () => {
          this.connected = false;
          this._setConnState('error', '再接続中…');
        };
      } catch (err) {
        this._setConnState('error', '接続エラー');
      }
    }

    _onSSEOpened() {
      if (this.phase !== 'lobby') return;

      if (this.role === 'host') {
        this._broadcastLobbyState();
        if (this.hostAnnounceTimer) clearInterval(this.hostAnnounceTimer);
        this.hostAnnounceTimer = setInterval(() => {
          if (this.role === 'host' && this.phase === 'lobby') {
            this._broadcastLobbyState();
          }
        }, 4500);
      } else if (this.role === 'guest') {
        this._sendGuestDiscover();
        if (this.guestDiscoverTimer) clearInterval(this.guestDiscoverTimer);
        this.guestDiscoverTimer = setInterval(() => {
          if (this.role === 'guest' && this.phase === 'lobby' && !this.roomId) {
            this._sendGuestDiscover();
          }
        }, 3500);
      }
    }

    _sendGuestDiscover() {
      this._publish({
        type: 'GUEST_DISCOVER',
        playerId: this.playerId,
        name: this.playerName
      });
    }

    // ==================== 送信・受信 ====================

    _publish(data) {
      const payload = Object.assign(
        {
          v: 1,
          msgId: makeUid('m'),
          senderId: this.playerId,
          senderName: this.playerName,
          ts: Date.now()
        },
        data
      );
      this.seenMsgIds.add(payload.msgId);
      if (this.seenMsgIds.size > 400) {
        const first = this.seenMsgIds.values().next().value;
        this.seenMsgIds.delete(first);
      }

      return fetch(NTFY_BASE, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        body: JSON.stringify(payload)
      }).catch(() => {});
    }

    _handleRawSSE(raw) {
      if (!raw) return;
      let envelope;
      try {
        envelope = JSON.parse(raw);
      } catch (_) {
        return;
      }
      if (!envelope || envelope.event !== 'message' || !envelope.message) return;

      let msg;
      try {
        msg = JSON.parse(envelope.message);
      } catch (_) {
        return;
      }
      if (!msg || msg.v !== 1 || !msg.type) return;
      if (msg.msgId && this.seenMsgIds.has(msg.msgId)) return;
      if (msg.msgId) this.seenMsgIds.add(msg.msgId);
      if (msg.senderId === this.playerId) return;

      this._routeMessage(msg);
    }

    _routeMessage(msg) {
      switch (msg.type) {
        case 'GUEST_DISCOVER':
          if (this.role === 'host' && this.phase === 'lobby') {
            this._broadcastLobbyState();
          }
          break;

        case 'LOBBY_STATE':
          this._onLobbyState(msg);
          break;

        case 'JOIN_REQ':
          this._onJoinReq(msg);
          break;

        case 'LEAVE_LOBBY':
          this._onLeaveLobby(msg);
          break;

        case 'HOST_CLOSED':
          this._onHostClosed(msg);
          break;

        case 'GAME_START':
          this._onGameStart(msg);
          break;

        case 'SCORE_UPDATE':
          this._onScoreUpdate(msg);
          break;

        case 'ATTACK_SEND':
          this._onAttackSend(msg);
          break;

        case 'PLAYER_FINISH':
          this._onPlayerFinish(msg);
          break;

        case 'REQ_RESULT':
          this._onReqResult(msg);
          break;

        case 'FORCE_FINISH':
          this._onForceFinish(msg);
          break;

        case 'MATCH_RESULT':
          this._onMatchResult(msg);
          break;
      }
    }

    // ==================== ロビー処理 ====================

    setRule(rule) {
      if (this.role !== 'host' || this.phase !== 'lobby') return;
      if (!RULE_LABELS[rule]) return;
      this.rule = rule;
      this._broadcastLobbyState();
      this._emitLobbyUpdate('ルールを「' + RULE_LABELS[rule] + '」に変更しました');
    }

    _broadcastLobbyState() {
      if (this.role !== 'host' || this.phase !== 'lobby') return;
      this._publish({
        type: 'LOBBY_STATE',
        roomId: this.roomId,
        hostId: this.playerId,
        rule: this.rule,
        players: this.players.map((p) => ({
          id: p.id,
          name: p.name,
          isHost: !!p.isHost
        }))
      });
    }

    _onLobbyState(msg) {
      // 参加者は絶対にホストに昇格しない。自分が guest のときだけホストのロビー状態を受理
      if (this.role !== 'guest' || this.phase !== 'lobby') return;
      if (!msg.roomId || !msg.hostId || !Array.isArray(msg.players)) return;

      // まだ部屋未参加なら最初に見つけたホスト部屋へ参加リクエスト
      if (!this.roomId) {
        this.roomId = msg.roomId;
        this.hostId = msg.hostId;
        this.rule = msg.rule || 'original';
        this.players = msg.players.map((p) => this._normalizePlayer(p));
        this._publish({
          type: 'JOIN_REQ',
          roomId: this.roomId,
          playerId: this.playerId,
          name: this.playerName
        });
        this._emitLobbyUpdate('ホストの部屋を発見！参加リクエストを送信しました…');
        return;
      }

      if (msg.roomId !== this.roomId) return;

      this.rule = msg.rule || this.rule;
      this.players = msg.players.map((p) => this._normalizePlayer(p));
      const amInRoom = this.players.some((p) => p.id === this.playerId);

      if (!amInRoom) {
        if (this.players.length < MAX_PLAYERS) {
          this._publish({
            type: 'JOIN_REQ',
            roomId: this.roomId,
            playerId: this.playerId,
            name: this.playerName
          });
          this._emitLobbyUpdate('参加を確認中…');
        } else {
          this._emitLobbyUpdate('満員（4/4）のため入室できませんでした。別の部屋を待つか通信リセットしてください。');
        }
      } else {
        this._emitLobbyUpdate('参加完了！ホストがゲームを開始するのを待っています…');
      }
    }

    _onJoinReq(msg) {
      if (this.role !== 'host' || this.phase !== 'lobby') return;
      if (msg.roomId !== this.roomId || !msg.playerId) return;

      const existing = this.players.find((p) => p.id === msg.playerId);
      if (existing) {
        existing.name = String(msg.name || 'ななし').slice(0, 12);
      } else {
        if (this.players.length >= MAX_PLAYERS) {
          this._broadcastLobbyState();
          return;
        }
        this.players.push(this._normalizePlayer({
          id: msg.playerId,
          name: String(msg.name || 'ななし').slice(0, 12),
          isHost: false
        }));
      }

      this._broadcastLobbyState();
      const count = this.players.length;
      const status = count >= 2
        ? count + '人が集まりました！「ゲーム開始」を押せます'
        : 'あと1人以上の参加を待っています…';
      this._emitLobbyUpdate(status);
    }

    _onLeaveLobby(msg) {
      if (this.role !== 'host' || this.phase !== 'lobby') return;
      if (msg.roomId !== this.roomId) return;
      this.players = this.players.filter((p) => p.id !== msg.playerId || p.isHost);
      this._broadcastLobbyState();
      this._emitLobbyUpdate('参加者が退出しました');
    }

    _onHostClosed(msg) {
      if (this.role !== 'guest' || this.phase !== 'lobby') return;
      if (msg.roomId !== this.roomId) return;
      // ホストが閉じても参加者は絶対にホストに昇格しない
      this.roomId = null;
      this.hostId = null;
      this.players = [];
      this._emitLobbyUpdate('ホストが部屋を閉じました。新しいホストの部屋を待機しています…');
    }

    // ==================== ゲーム開始・プレイ中同期 ====================

    startMatchAsHost() {
      if (this.role !== 'host' || this.phase !== 'lobby') return false;
      if (this.players.length < 2 || this.players.length > MAX_PLAYERS) return false;

      const matchId = makeUid('match');
      const startAt = Date.now() + 300;
      const roster = this.players.map((p) => this._normalizePlayer({
        id: p.id,
        name: p.name,
        isHost: !!p.isHost
      }));

      this._publish({
        type: 'GAME_START',
        roomId: this.roomId,
        matchId: matchId,
        rule: this.rule,
        startAt: startAt,
        players: roster.map((p) => ({ id: p.id, name: p.name, isHost: p.isHost }))
      });

      this._enterPlaying(matchId, this.rule, startAt, roster);
      return true;
    }

    _onGameStart(msg) {
      if (this.role !== 'guest' || this.phase !== 'lobby') return;
      if (msg.roomId !== this.roomId || !msg.matchId || !Array.isArray(msg.players)) return;
      const amIncluded = msg.players.some((p) => p.id === this.playerId);
      if (!amIncluded) return;

      const roster = msg.players.map((p) => this._normalizePlayer(p));
      this._enterPlaying(msg.matchId, msg.rule || 'original', msg.startAt || Date.now(), roster);
    }

    _enterPlaying(matchId, rule, startAt, roster) {
      if (this.hostAnnounceTimer) { clearInterval(this.hostAnnounceTimer); this.hostAnnounceTimer = null; }
      if (this.guestDiscoverTimer) { clearInterval(this.guestDiscoverTimer); this.guestDiscoverTimer = null; }
      if (this.finishResendTimer) { clearInterval(this.finishResendTimer); this.finishResendTimer = null; }

      this.phase = 'playing';
      this.matchId = matchId;
      this.rule = rule;
      this.matchStartAt = startAt;
      this.players = roster;
      this.finalResults = null;
      this.myFinishPayload = null;
      this.seenAttackIds.clear();
      this.lastSentScore = -1;

      if (this.scoreSyncTimer) clearInterval(this.scoreSyncTimer);
      this.scoreSyncTimer = setInterval(() => {
        if (this.phase === 'playing' && this.cb.getMyLiveScore) {
          this.sendScoreUpdate(this.cb.getMyLiveScore());
        }
      }, 1500);

      if (this.cb.onMatchStart) {
        this.cb.onMatchStart({
          matchId: this.matchId,
          rule: this.rule,
          startAt: this.matchStartAt,
          players: this.players,
          myId: this.playerId,
          role: this.role
        });
      }
    }

    sendScoreUpdate(score) {
      if (this.phase !== 'playing' || !this.matchId) return;
      const s = Math.max(0, Math.floor(Number(score) || 0));
      const me = this.players.find((p) => p.id === this.playerId);
      if (me) me.score = s;
      if (s === this.lastSentScore) return;
      this.lastSentScore = s;

      this._publish({
        type: 'SCORE_UPDATE',
        matchId: this.matchId,
        playerId: this.playerId,
        score: s,
        alive: true
      });
      if (this.cb.onPlayersUpdated) this.cb.onPlayersUpdated(this.players, this.playerId);
    }

    _onScoreUpdate(msg) {
      if (!this.matchId || msg.matchId !== this.matchId) return;
      const p = this.players.find((x) => x.id === msg.playerId);
      if (!p || p.finished) return;
      p.score = Math.max(0, Math.floor(Number(msg.score) || 0));
      if (this.cb.onPlayersUpdated) this.cb.onPlayersUpdated(this.players, this.playerId);
    }

    // ==================== アタック送信・受信 ====================

    sendAttack(prefIndex) {
      if (this.phase !== 'playing' || this.rule !== 'attack' || !this.matchId) return;
      const attackId = makeUid('atk');
      this.seenAttackIds.add(attackId);
      this._publish({
        type: 'ATTACK_SEND',
        matchId: this.matchId,
        attackId: attackId,
        fromId: this.playerId,
        fromName: this.playerName,
        prefIndex: prefIndex
      });
    }

    _onAttackSend(msg) {
      if (this.phase !== 'playing' || this.rule !== 'attack' || msg.matchId !== this.matchId) return;
      if (msg.fromId === this.playerId) return;
      if (msg.attackId && this.seenAttackIds.has(msg.attackId)) return;
      if (msg.attackId) this.seenAttackIds.add(msg.attackId);

      const idx = Math.max(0, Math.min(10, Math.floor(Number(msg.prefIndex) || 0)));
      if (this.cb.onAttackReceived) {
        this.cb.onAttackReceived({
          fromId: msg.fromId,
          fromName: msg.fromName || '相手',
          prefIndex: idx
        });
      }
    }

    // ==================== 終了・フリーズ防止リザルト確定 ====================

    reportLocalFinish(score, reason) {
      if ((this.phase !== 'playing' && this.phase !== 'waiting') || !this.matchId) return;
      if (this.scoreSyncTimer) { clearInterval(this.scoreSyncTimer); this.scoreSyncTimer = null; }

      const finalScore = Math.max(0, Math.floor(Number(score) || 0));
      const now = Date.now();
      const me = this.players.find((p) => p.id === this.playerId);
      if (me && !me.finished) {
        me.score = finalScore;
        me.finished = true;
        me.alive = (reason === 'survivor');
        me.finishedAt = now;
        me.reason = reason || 'gameover';
      }

      this.phase = 'waiting';
      this.myFinishPayload = {
        type: 'PLAYER_FINISH',
        matchId: this.matchId,
        playerId: this.playerId,
        name: this.playerName,
        score: me ? me.score : finalScore,
        alive: me ? me.alive : false,
        finishedAt: me ? me.finishedAt : now,
        reason: me ? me.reason : (reason || 'gameover')
      };

      // 即時送信＋MATCH_RESULT受信まで3秒ごとに再送（フリーズ完全防止）
      this._publish(this.myFinishPayload);
      if (this.finishResendTimer) clearInterval(this.finishResendTimer);
      this.finishResendTimer = setInterval(() => {
        if (this.phase === 'waiting' && this.myFinishPayload && !this.finalResults) {
          this._publish(this.myFinishPayload);
        }
      }, FINISH_RESEND_MS);

      if (this.cb.onWaitingUpdate) {
        this.cb.onWaitingUpdate(this.players, this.playerId);
      }

      if (this.role === 'host') {
        this._checkHostFinishConditions();
      }
    }

    recheckResult() {
      if (!this.matchId) return;
      if (this.myFinishPayload) {
        this._publish(this.myFinishPayload);
      }
      this._publish({
        type: 'REQ_RESULT',
        matchId: this.matchId,
        playerId: this.playerId
      });
      if (this.role === 'host') {
        if (this.finalResults) {
          this._broadcastMatchResult();
        } else {
          this._checkHostFinishConditions();
        }
      }
    }

    _onPlayerFinish(msg) {
      if (!this.matchId || msg.matchId !== this.matchId) return;
      const p = this.players.find((x) => x.id === msg.playerId);
      if (p) {
        if (!p.finished) {
          p.score = Math.max(0, Math.floor(Number(msg.score) || 0));
          p.finished = true;
          p.alive = !!msg.alive;
          p.finishedAt = Number(msg.finishedAt) || Date.now();
          p.reason = msg.reason || 'gameover';
        } else if (Number(msg.score) > p.score) {
          p.score = Math.floor(Number(msg.score));
        }
      }

      if (this.cb.onPlayersUpdated) this.cb.onPlayersUpdated(this.players, this.playerId);
      if (this.phase === 'waiting' && this.cb.onWaitingUpdate) {
        this.cb.onWaitingUpdate(this.players, this.playerId);
      }

      if (this.role === 'host') {
        if (this.finalResults) {
          this._broadcastMatchResult();
        } else {
          this._checkHostFinishConditions();
        }
      }
    }

    _onReqResult(msg) {
      if (!this.matchId || msg.matchId !== this.matchId) return;
      if (this.role === 'host') {
        if (this.finalResults) {
          this._broadcastMatchResult();
        } else {
          this._checkHostFinishConditions();
        }
      }
    }

    _checkHostFinishConditions() {
      if (this.role !== 'host' || !this.matchId || this.finalResults) return;

      // アタック（生き残り戦）：残り生存者が1人になったらそのプレイヤーの勝利確定！
      if (this.rule === 'attack') {
        const unfinished = this.players.filter((p) => !p.finished);
        if (unfinished.length === 1) {
          const survivor = unfinished[0];
          if (survivor.id === this.playerId) {
            const liveScore = this.cb.getMyLiveScore ? this.cb.getMyLiveScore() : survivor.score;
            if (this.cb.onForceWin) this.cb.onForceWin(liveScore);
            return;
          } else {
            this._publish({
              type: 'FORCE_FINISH',
              matchId: this.matchId,
              winnerId: survivor.id
            });
            // 念のため少し待って応答がなくても最終スコアで確定させる保険
            setTimeout(() => {
              if (this.role === 'host' && !this.finalResults && this.matchId) {
                const s = this.players.find((x) => x.id === survivor.id);
                if (s && !s.finished) {
                  s.finished = true;
                  s.alive = true;
                  s.reason = 'survivor';
                  s.finishedAt = Date.now() + 1000;
                  this._finalizeAndBroadcastResult();
                }
              }
            }, 3500);
            return;
          }
        }
      }

      const allFinished = this.players.length > 0 && this.players.every((p) => p.finished);
      if (allFinished) {
        this._finalizeAndBroadcastResult();
      }
    }

    _onForceFinish(msg) {
      if (this.phase !== 'playing' || msg.matchId !== this.matchId) return;
      if (msg.winnerId === this.playerId && this.cb.onForceWin) {
        const liveScore = this.cb.getMyLiveScore ? this.cb.getMyLiveScore() : 0;
        this.cb.onForceWin(liveScore);
      }
    }

    _finalizeAndBroadcastResult() {
      if (this.role !== 'host' || this.finalResults) return;

      const sorted = this.players.slice().sort((a, b) => {
        if (this.rule === 'attack') {
          // 生存者最優先 → 生き残り時間が長い順 → スコア順
          if (!!a.alive !== !!b.alive) return a.alive ? -1 : 1;
          if (a.finishedAt !== b.finishedAt) return b.finishedAt - a.finishedAt;
        }
        if (b.score !== a.score) return b.score - a.score;
        return a.name.localeCompare(b.name, 'ja');
      });

      const results = sorted.map((p, idx) => ({
        rank: idx + 1,
        playerId: p.id,
        name: p.name,
        score: Math.max(0, Math.floor(p.score || 0)),
        alive: !!p.alive,
        reason: p.reason || 'gameover'
      }));

      this.finalResults = {
        matchId: this.matchId,
        rule: this.rule,
        finishedAt: Date.now(),
        results: results
      };

      this._broadcastMatchResult();
      // 通信揺らぎ対策として1.5秒後に1回追送
      setTimeout(() => {
        if (this.finalResults && this.finalResults.matchId === this.matchId) {
          this._broadcastMatchResult();
        }
      }, 1500);

      this._applyFinalResult(this.finalResults);
    }

    _broadcastMatchResult() {
      if (!this.finalResults) return;
      this._publish({
        type: 'MATCH_RESULT',
        matchId: this.finalResults.matchId,
        rule: this.finalResults.rule,
        finishedAt: this.finalResults.finishedAt,
        results: this.finalResults.results
      });
    }

    _onMatchResult(msg) {
      if (!this.matchId || msg.matchId !== this.matchId || !Array.isArray(msg.results)) return;
      if (this.finalResults && this.finalResults.matchId === msg.matchId) return;

      this.finalResults = {
        matchId: msg.matchId,
        rule: msg.rule || this.rule,
        finishedAt: msg.finishedAt || Date.now(),
        results: msg.results
      };
      this._applyFinalResult(this.finalResults);
    }

    _applyFinalResult(resultObj) {
      if (this.finishResendTimer) { clearInterval(this.finishResendTimer); this.finishResendTimer = null; }
      if (this.scoreSyncTimer) { clearInterval(this.scoreSyncTimer); this.scoreSyncTimer = null; }
      this.phase = 'result';

      const shouldSave = !this.resultSavedMatchIds.has(resultObj.matchId);
      if (shouldSave) {
        this.resultSavedMatchIds.add(resultObj.matchId);
      }

      if (this.cb.onMatchResult) {
        this.cb.onMatchResult(resultObj, this.playerId, shouldSave);
      }
    }

    returnToLobby() {
      if (this.role === 'host') {
        this.startAsHost(this.playerName);
      } else if (this.role === 'guest') {
        this.startAsGuest(this.playerName);
      }
    }

    // ==================== ヘルパー ====================

    _normalizePlayer(p) {
      return {
        id: p.id,
        name: String(p.name || 'ななし').slice(0, 12),
        isHost: !!p.isHost,
        score: Math.max(0, Math.floor(Number(p.score) || 0)),
        alive: p.alive !== undefined ? !!p.alive : true,
        finished: !!p.finished,
        finishedAt: Number(p.finishedAt) || 0,
        reason: p.reason || ''
      };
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
