import { createHash, randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { Socket } from "node:net";

export interface SpectrumSocketInfo {
  url: string;
}

/**
 * Minimal localhost-only WebSocket push channel for the spectrum.
 *
 * The native player still produces the bands, but they go straight from the
 * extension host to the main webview as binary Float32 frames instead of
 * crossing the VS Code webview message channel 60+ times per second.
 */
export class SpectrumServer {
  private server?: Server;
  private readonly token = randomBytes(24).toString("hex");
  private readonly clients = new Set<Socket>();

  async start(): Promise<SpectrumSocketInfo> {
    if (this.server) {
      const address = this.server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      return { url: `ws://127.0.0.1:${port}/spectrum?token=${this.token}` };
    }
    this.server = createServer((_req, res) => {
      res.statusCode = 404;
      res.end("not found");
    });
    this.server.on("upgrade", (req, socket) => this.upgrade(req, socket as Socket));
    await new Promise<void>((resolve, reject) => {
      this.server!.once("error", reject);
      this.server!.listen(0, "127.0.0.1", () => resolve());
    });
    const address = this.server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    return { url: `ws://127.0.0.1:${port}/spectrum?token=${this.token}` };
  }

  hasClients(): boolean {
    return this.clients.size > 0;
  }

  push(bands: number[]): void {
    if (!this.clients.size || !bands.length) return;
    const data = Buffer.allocUnsafe(bands.length * 4);
    for (let i = 0; i < bands.length; i += 1) {
      data.writeFloatLE(Number.isFinite(bands[i]) ? bands[i] : 0, i * 4);
    }
    const frame = frameFor(data);
    for (const client of this.clients) {
      try {
        client.write(frame);
      } catch {
        this.clients.delete(client);
        client.destroy();
      }
    }
  }

  dispose(): void {
    for (const client of this.clients) client.destroy();
    this.clients.clear();
    this.server?.close();
    this.server = undefined;
  }

  private upgrade(req: IncomingMessage, socket: Socket): void {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const key = req.headers["sec-websocket-key"];
    if (
      url.pathname !== "/spectrum" ||
      url.searchParams.get("token") !== this.token ||
      typeof key !== "string" ||
      String(req.headers.upgrade ?? "").toLowerCase() !== "websocket"
    ) {
      socket.destroy();
      return;
    }
    const accept = createHash("sha1")
      .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest("base64");
    socket.write(
      "HTTP/1.1 101 Switching Protocols\r\n" +
        "Upgrade: websocket\r\n" +
        "Connection: Upgrade\r\n" +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );
    socket.setNoDelay(true);
    this.clients.add(socket);
    const remove = () => {
      this.clients.delete(socket);
    };
    socket.on("close", remove);
    socket.on("end", remove);
    socket.on("error", remove);
    // This channel is push-only; ignore any client frames but consume them.
    socket.on("data", () => undefined);
  }
}

function frameFor(payload: Buffer): Buffer {
  const length = payload.length;
  if (length < 126) {
    const frame = Buffer.allocUnsafe(2 + length);
    frame[0] = 0x82;
    frame[1] = length;
    payload.copy(frame, 2);
    return frame;
  }
  if (length < 65536) {
    const frame = Buffer.allocUnsafe(4 + length);
    frame[0] = 0x82;
    frame[1] = 126;
    frame.writeUInt16BE(length, 2);
    payload.copy(frame, 4);
    return frame;
  }
  const frame = Buffer.allocUnsafe(10 + length);
  frame[0] = 0x82;
  frame[1] = 127;
  frame.writeBigUInt64BE(BigInt(length), 2);
  payload.copy(frame, 10);
  return frame;
}
