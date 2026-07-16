import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import type { ViteDevServer } from 'vite';
import { WebSocketServer, WebSocket } from 'ws';

/**
 * Editor protocol hub (SPEC-EDITOR §5) at /__mc/ws — a `ws` server sharing Vite's
 * HTTP server via a path-filtered upgrade handler. Vite's own HMR socket negotiates
 * the `vite-hmr` subprotocol on other paths, so the two coexist.
 *
 * M0 surface: `hello` on connect, `ping`→`pong`. Later milestones add manifest state,
 * timeline ops, overrides, agent events, and job progress on this same channel.
 */
export interface EditorWsHub {
  broadcast: (msg: unknown) => void;
  close: () => void;
}

export interface EditorWsInfo {
  entry: string;
  projectRoot: string;
}

export type WsMessageHandler = (
  msg: unknown,
  ctx: { reply: (msg: unknown) => void; broadcast: (msg: unknown) => void },
) => void | Promise<void>;

export function attachEditorWs(
  server: ViteDevServer,
  token: string,
  info: EditorWsInfo,
  onMessage?: WsMessageHandler,
): EditorWsHub {
  const http = server.httpServer;
  if (!http) throw new Error('Editor: Vite server has no HTTP server (middleware mode without host?)');

  const wss = new WebSocketServer({ noServer: true });

  const onUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer): void => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname !== '/__mc/ws') return; // not ours — Vite's HMR handler will claim it
    const cookie = req.headers.cookie ?? '';
    const authorized =
      cookie.split(/;\s*/).includes(`mc_token=${token}`) || url.searchParams.get('t') === token;
    if (!authorized) {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  };
  http.on('upgrade', onUpgrade);

  const broadcast = (msg: unknown): void => {
    const s = JSON.stringify(msg);
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) client.send(s);
    }
  };

  wss.on('connection', (ws) => {
    ws.send(JSON.stringify({ type: 'hello', protocol: 1, ...info }));
    ws.on('message', (buf) => {
      let msg: unknown;
      try {
        msg = JSON.parse(String(buf));
      } catch {
        return;
      }
      if (typeof msg !== 'object' || msg === null) return;
      if ((msg as { type?: string }).type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong', t: (msg as { t?: number }).t }));
        return;
      }
      if (onMessage) {
        void onMessage(msg, {
          reply: (m) => {
            if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
          },
          broadcast,
        });
      }
    });
  });

  return {
    broadcast,
    close: () => {
      http.off('upgrade', onUpgrade);
      wss.close();
    },
  };
}
