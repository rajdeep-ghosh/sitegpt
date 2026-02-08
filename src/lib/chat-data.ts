import { and, eq } from 'drizzle-orm';

import { db } from '@/lib/db';
import { chatsTable } from '@/lib/db/schema';
import { ragChat } from '@/lib/rag';

import type { SelectChat } from '@/lib/db/schema';

export function getOwnedChat(userId: string, id: string) {
  return db.query.chatsTable.findFirst({
    where: and(eq(chatsTable.userId, userId), eq(chatsTable.id, id))
  });
}

export function getChatMessages(chat: SelectChat, amount?: number) {
  return ragChat.history.getMessages({ sessionId: chat.id, amount });
}
