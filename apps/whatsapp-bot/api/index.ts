import type { IncomingMessage, ServerResponse } from "node:http";
import { createServer } from "../src";

// Désactive le parsing auto Vercel pour préserver req.rawBody lors de la vérification HMAC Meta
export const config = {
  maxDuration: 30,
  api: {
    bodyParser: false,
  },
};

let serverPromise: ReturnType<typeof createServer> | null = null;

function getServer() {
  if (!serverPromise) {
    serverPromise = createServer().catch((err) => {
      serverPromise = null;
      throw err;
    });
  }
  return serverPromise;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const { app } = await getServer();
  return app(req as never, res as never);
}
