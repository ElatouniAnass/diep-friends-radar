// Cloudflare Worker + Durable Object relay for Diep Friends Radar.
// Deploy with Wrangler. Room membership is open to anyone who knows the room code.
// Do not reuse passwords or personal information as room codes.

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/ws") return new Response("Diep Friends Radar relay is running.", {status: 200});
    if (request.headers.get("Upgrade") !== "websocket") return new Response("Expected WebSocket", {status: 426});
    const room = (url.searchParams.get("room") || "").trim();
    if (!/^[A-Za-z0-9_-]{4,32}$/.test(room)) return new Response("Invalid room code", {status: 400});
    const id = env.ROOMS.idFromName(room);
    return env.ROOMS.get(id).fetch(request);
  }
};

export class Room {
  constructor(state) {
    this.state = state;
    this.sessions = new Map();
  }
  async fetch(request) {
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();
    const id = crypto.randomUUID();
    this.sessions.set(id, server);
    server.send(JSON.stringify({type:"hello", id}));
    const sendRoster = () => {
      const roster = [];
      for (const [peerId, ws] of this.sessions) {
        if (peerId === id) continue;
        const meta = ws.__last;
        if (meta && Date.now() - meta.t < 8000) roster.push(meta);
      }
      try { server.send(JSON.stringify({type:"roster", players:roster})); } catch {}
    };
    server.addEventListener("message", event => {
      let msg;
      try { msg = JSON.parse(event.data); } catch { return; }
      if (msg.type !== "pos") return;
      if (typeof msg.name !== "string" || typeof msg.x !== "number" || typeof msg.y !== "number") return;
      const safe = {
        type:"peer", id, name:msg.name.slice(0,24),
        x:Math.max(-1e7,Math.min(1e7,msg.x)),
        y:Math.max(-1e7,Math.min(1e7,msg.y)),
        color:/^#[0-9a-f]{6}$/i.test(msg.color) ? msg.color : "#ffffff",
        t:Date.now()
      };
      server.__last = safe;
      for (const [peerId, ws] of this.sessions) {
        if (peerId !== id) {
          try { ws.send(JSON.stringify(safe)); } catch {}
        }
      }
      sendRoster();
    });
    const cleanup = () => {
      this.sessions.delete(id);
      for (const ws of this.sessions.values()) {
        try { ws.send(JSON.stringify({type:"left",id})); } catch {}
      }
    };
    server.addEventListener("close", cleanup);
    server.addEventListener("error", cleanup);
    return new Response(null, {status:101, webSocket:client});
  }
}
