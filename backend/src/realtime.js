import { Server } from 'socket.io';
import { env } from './config/env.js';
import { readSession } from './middleware/auth.js';

/**
 * Live messages to browsers. They are only hints that something changed: everything
 * is stored in the database first, so a missed message never loses information.
 */
let io = null;

const userRoom = (userId) => `user:${userId}`;
const PARTNERS = 'partners';

export function startRealtime(httpServer) {
  io = new Server(httpServer, { cors: { origin: env.CLIENT_ORIGINS } });

  io.use(async (socket, next) => {
    try {
      socket.data.user = await readSession(socket.handshake.auth?.token);
      next();
    } catch (error) {
      const refusal = new Error(error.status ? error.message : 'Please try again.');
      refusal.data = { code: error.status ? error.code : 'INTERNAL_ERROR' };
      if (!error.status) console.error('Socket login failed:', error);
      next(refusal);
    }
  });

  io.on('connection', (socket) => {
    const { id, role } = socket.data.user;
    socket.join(userRoom(id));
    if (role === 'DELIVERY') socket.join(PARTNERS);
  });
}

/** Closes every connection and the HTTP server they run on. */
export async function stopRealtime() {
  await io?.close();
  io = null;
}

export const sendToUser = (userId, event, data) => io?.to(userRoom(userId)).emit(event, data);
export const sendToPartners = (event, data) => io?.to(PARTNERS).emit(event, data);
export const disconnectUser = (userId) => io?.in(userRoom(userId)).disconnectSockets(true);
