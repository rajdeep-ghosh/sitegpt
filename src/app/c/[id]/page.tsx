import { notFound } from 'next/navigation';
import { auth } from '@clerk/nextjs/server';

import { useChatReqSchema } from '@/lib/api/schema';
import { getChatMessages, getOwnedChat } from '@/lib/chat-data';
import { ratelimit } from '@/lib/ratelimit';
import ChatContainer from '@/components/chat-container';
import ChatHeader from '@/components/chat-header';
import ChatProvider from '@/components/chat-provider';

type ChatPageProps = {
  params: {
    id: string;
  };
};

export default async function ChatPage({ params }: ChatPageProps) {
  const { userId } = await auth();

  if (!userId || !useChatReqSchema.safeParse(params).success) notFound();

  const [chatLimit, messageLimit] = await Promise.all([
    ratelimit.chat.read.limit(userId),
    ratelimit.messages.limit(userId)
  ]);
  if (!chatLimit.success || !messageLimit.success) notFound();

  const chat = await getOwnedChat(userId, params.id);
  if (!chat) notFound();
  const messages = await getChatMessages(chat, 100);

  return (
    <ChatProvider data={{ status: 'success', data: chat }}>
      <ChatHeader />
      <ChatContainer initialMessages={messages} />
    </ChatProvider>
  );
}
