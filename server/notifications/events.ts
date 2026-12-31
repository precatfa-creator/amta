import type { Response } from 'express';
import type { SSEEvent } from '../../src/types.ts';

interface SSEClient {
  id: string;
  res: Response;
  connectedAt: string;
}

const clients = new Map<string, SSEClient>();

export function addSSEClient(id: string, res: Response): () => void {
  clients.set(id, { id, res, connectedAt: new Date().toISOString() });

  const heartbeat = setInterval(() => {
    try {
      res.write(`event: heartbeat\ndata: ${JSON.stringify({ timestamp: new Date().toISOString() })}\n\n`);
    } catch {
      clearInterval(heartbeat);
      clients.delete(id);
    }
  }, 25_000);

  return () => {
    clearInterval(heartbeat);
    clients.delete(id);
  };
}

export function broadcastSSE(event: SSEEvent): void {
  if (clients.size === 0) return;
  const serialized = `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
  for (const [id, client] of clients.entries()) {
    try {
      client.res.write(serialized);
    } catch {
      clients.delete(id);
    }
  }
}

export function getSSEClientCount(): number {
  return clients.size;
}
