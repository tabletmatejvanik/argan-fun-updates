// Xonolite Royale — 100% Client-Side P2P WebRTC Multiplayer (PeerJS Room Code, graceful fallback)
(function () {
  'use strict';

  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  function genRoomCode() {
    let s = 'XON';
    for (let i = 0; i < 4; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    return s;
  }

  class BRNet {
    constructor(handlers) {
      this.h = handlers || {};
      this.peer = null;
      this.conns = new Map(); // peerId -> DataConnection (host side)
      this.hostConn = null;   // client side
      this.isHost = false;
      this.roomCode = '';
      this.myId = 'local';
      this.myName = 'Hráč';
      this.connected = false;
      this.peerCount = 0;
    }

    hasPeerJS() {
      return typeof window.Peer === 'function';
    }

    _notify(msg, isErr = false) {
      if (this.h.onStatus) this.h.onStatus(msg, isErr, this.peerCount);
    }

    hostRoom(name, seed) {
      this.close();
      this.myName = (name || 'Host').slice(0, 14);
      this.isHost = true;
      this.roomCode = genRoomCode();
      if (!this.hasPeerJS()) {
        this._notify('WebRTC signalizace (PeerJS) nedostupná — hra poběží v Single Player módu s boty.', true);
        return Promise.resolve({ ok: false, fallback: true });
      }
      return new Promise((resolve) => {
        try {
          const peer = new window.Peer(this.roomCode, {
            config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:global.stun.twilio.com:3478' }] }
          });
          this.peer = peer;
          const timer = setTimeout(() => {
            this._notify('Timeout při vytváření pokoje — přepni na Single Player nebo zkus znovu.', true);
            resolve({ ok: false });
          }, 9000);
          peer.on('open', (id) => {
            clearTimeout(timer);
            this.myId = id;
            this.connected = true;
            this.peerCount = 1;
            this._notify(`Pokoj ${this.roomCode} připraven! Pošli kód kamarádovi (připojeno: 1).`);
            resolve({ ok: true, code: this.roomCode, seed });
          });
          peer.on('connection', (conn) => {
            conn.on('open', () => {
              this.conns.set(conn.peer, conn);
              this.peerCount = 1 + this.conns.size;
              conn.send({ t: 'welcome', seed, hostId: this.myId, hostName: this.myName });
              this._notify(`Hráč připojen! Pokoj ${this.roomCode} (hráčů: ${this.peerCount}).`);
              if (this.h.onPeerJoin) this.h.onPeerJoin(conn.peer);
            });
            conn.on('data', (msg) => {
              // Relay client updates to everyone else (star topology)
              for (const [pid, c] of this.conns) {
                if (pid !== conn.peer && c.open) c.send(msg);
              }
              if (this.h.onMessage) this.h.onMessage(msg, conn.peer);
            });
            conn.on('close', () => {
              this.conns.delete(conn.peer);
              this.peerCount = 1 + this.conns.size;
              if (this.h.onPeerLeave) this.h.onPeerLeave(conn.peer);
              this._notify(`Hráč se odpojil. Pokoj ${this.roomCode} (hráčů: ${this.peerCount}).`);
            });
          });
          peer.on('error', (err) => {
            clearTimeout(timer);
            this._notify('Chyba P2P: ' + (err && err.message ? err.message : String(err)), true);
            resolve({ ok: false });
          });
        } catch (err) {
          this._notify('WebRTC nedostupné: ' + String(err), true);
          resolve({ ok: false });
        }
      });
    }

    joinRoom(name, code) {
      this.close();
      this.myName = (name || 'Hráč').slice(0, 14);
      this.isHost = false;
      this.roomCode = String(code || '').trim().toUpperCase();
      if (!this.roomCode) {
        this._notify('Zadej kód pokoje (např. XON4A2K).', true);
        return Promise.resolve({ ok: false });
      }
      if (!this.hasPeerJS()) {
        this._notify('WebRTC signalizace (PeerJS) nedostupná — spusť Single Player.', true);
        return Promise.resolve({ ok: false });
      }
      return new Promise((resolve) => {
        try {
          const peer = new window.Peer(undefined, {
            config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:global.stun.twilio.com:3478' }] }
          });
          this.peer = peer;
          const timer = setTimeout(() => {
            this._notify('Pokoj nenalezen nebo vypršel čas připojení.', true);
            resolve({ ok: false });
          }, 10000);
          peer.on('open', (id) => {
            this.myId = id;
            const conn = peer.connect(this.roomCode, { reliable: true });
            this.hostConn = conn;
            conn.on('open', () => {
              clearTimeout(timer);
              this.connected = true;
              this.peerCount = 2;
              this._notify(`Připojeno k pokoji ${this.roomCode}! Čekám na seed ostrova...`);
              conn.send({ t: 'hello', id: this.myId, name: this.myName });
              resolve({ ok: true, code: this.roomCode });
            });
            conn.on('data', (msg) => {
              if (this.h.onMessage) this.h.onMessage(msg, 'host');
            });
            conn.on('close', () => {
              this.connected = false;
              this._notify('Spojení s hostem ukončeno.', true);
            });
          });
          peer.on('error', (err) => {
            clearTimeout(timer);
            this._notify('Chyba připojení: ' + (err && err.message ? err.message : String(err)), true);
            resolve({ ok: false });
          });
        } catch (err) {
          this._notify('WebRTC nedostupné: ' + String(err), true);
          resolve({ ok: false });
        }
      });
    }

    send(msg) {
      if (!this.connected) return;
      msg.from = this.myId;
      if (this.isHost) {
        for (const c of this.conns.values()) {
          if (c.open) { try { c.send(msg); } catch (_) {} }
        }
      } else if (this.hostConn && this.hostConn.open) {
        try { this.hostConn.send(msg); } catch (_) {}
      }
    }

    close() {
      try { if (this.hostConn) this.hostConn.close(); } catch (_) {}
      for (const c of this.conns.values()) { try { c.close(); } catch (_) {} }
      this.conns.clear();
      try { if (this.peer) this.peer.destroy(); } catch (_) {}
      this.peer = null; this.hostConn = null;
      this.connected = false; this.peerCount = 0;
    }
  }

  window.XonoliteBRNet = { BRNet, genRoomCode };
})();
