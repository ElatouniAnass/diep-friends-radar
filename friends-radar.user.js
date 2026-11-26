// ==UserScript==
// @name         Diep.io Friends Radar (prototype)
// @namespace    local.diep.friends.radar
// @version      0.1.0
// @description  Shares your position with friends in the same radar room.
// @match        https://diep.io/*
// @require      https://raw.githubusercontent.com/supahero1/diep_api/main/api.min.js
// @grant        none
// @run-at       document-body
// ==/UserScript==

(() => {
  "use strict";

  // CONFIGURE THESE THREE VALUES after deploying the relay.
  const RELAY = "wss://YOUR-WORKER.YOUR-SUBDOMAIN.workers.dev/ws";
  const ROOM = "CHANGE-ME";           // Share this room code with friends.
  const DISPLAY_NAME = "YourName";    // Choose a squad display name.
  const TEAM_COLOR = "#ffffff";       // Prototype fallback; set to your in-game team colour.

  const STALE_MS = 7000;
  const SEND_EVERY_MS = 250;
  let socket = null, myId = null, lastSend = 0;
  const peers = new Map();

  function waitForApi() {
    if (typeof window.diep_api !== "function") return setTimeout(waitForApi, 500);
    const api = window.diep_api();
    api.once("ready", () => start(api));
  }

  function start(api) {
    if (!window.input || !window.input.set_convar) {
      console.warn("[Friends Radar] Diep input API not ready.");
    }
    connect();
    api.on("draw", () => drawMinimapMarkers(api));
    api.on("draw", () => publishPosition(api));
    console.info("[Friends Radar] Loaded. Room:", ROOM);
  }

  function connect() {
    if (RELAY.includes("YOUR-WORKER") || ROOM === "CHANGE-ME") {
      console.warn("[Friends Radar] Set RELAY and ROOM in the userscript first.");
      return;
    }
    socket = new WebSocket(`${RELAY}?room=${encodeURIComponent(ROOM)}`);
    socket.addEventListener("message", ev => {
      let msg; try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.type === "hello") myId = msg.id;
      if (msg.type === "peer") peers.set(msg.id, msg);
      if (msg.type === "left") peers.delete(msg.id);
      if (msg.type === "roster") for (const p of msg.players || []) peers.set(p.id,p);
    });
    socket.addEventListener("close", () => setTimeout(connect, 3000));
  }

  function publishPosition(api) {
    const now = Date.now();
    if (now - lastSend < SEND_EVERY_MS || !socket || socket.readyState !== WebSocket.OPEN) return;
    lastSend = now;
    const p = api.player;
    const pos = p && p.position;
    if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return;
    socket.send(JSON.stringify({
      type:"pos", name:DISPLAY_NAME, x:pos.x, y:pos.y, color:TEAM_COLOR
    }));
  }

  function drawMinimapMarkers(api) {
    const ctx = api.ctx;
    if (!ctx || !api.to_minimap) return;
    const now = Date.now();
    ctx.save();
    for (const [id,p] of peers) {
      if (now - p.t > STALE_MS) { peers.delete(id); continue; }
      const point = api.to_minimap(p.x,p.y);
      if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
      ctx.font = "bold 11px Arial";
      ctx.textAlign = "center";
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#111";
      ctx.fillStyle = p.color || "#fff";
      ctx.beginPath();
      ctx.arc(point.x, point.y, 4, 0, Math.PI*2);
      ctx.fill(); ctx.stroke();
      ctx.strokeText(p.name, point.x, point.y - 8);
      ctx.fillText(p.name, point.x, point.y - 8);
    }
    ctx.restore();
  }

  waitForApi();
})();
