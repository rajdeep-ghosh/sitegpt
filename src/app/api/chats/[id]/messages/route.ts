import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';

import { messageLimitSchema, useChatReqSchema } from '@/lib/api/schema';
import { getChatMessages, getOwnedChat } from '@/lib/chat-data';
import { ratelimit } from '@/lib/ratelimit';

import type { NextRequest } from 'next/server';

type RouteProps = {
  params: {
    id: string;
  };
};

// Allow this function to run for max 25 seconds
export const maxDuration = 25;

export async function GET(req: NextRequest, { params }: RouteProps) {
  const { searchParams } = req.nextUrl;

  const { userId } = await auth();

  if (!userId) {
    return NextResponse.json(
      { status: 'error', message: 'Unauthorized' },
      { status: 401 }
    );
  }

  try {
    const { limit, remaining, reset, success } =
      await ratelimit.messages.limit(userId);
    const ratelimitHeaders = {
      'RateLimit-Limit': limit.toString(),
      'RateLimit-Remaining': remaining.toString(),
      'RateLimit-Reset': reset.toString()
    };

    if (!success) {
      return NextResponse.json(
        { status: 'error', message: 'Rate limit exceeded' },
        { status: 429, headers: ratelimitHeaders }
      );
    }

    const amount = messageLimitSchema.safeParse(
      searchParams.get('limit') ?? undefined
    );
    if (
      !useChatReqSchema.safeParse(params).success ||
      !amount.success ||
      searchParams.getAll('limit').length > 1
    ) {
      return NextResponse.json(
        { status: 'error', message: 'Invalid chat ID or limit' },
        { status: 400 }
      );
    }
    const chat = await getOwnedChat(userId, params.id);

    if (!chat) {
      return NextResponse.json(
        { status: 'error', message: 'Not Found' },
        { status: 404, headers: ratelimitHeaders }
      );
    }

    const messages = await getChatMessages(chat, amount.data);

    return NextResponse.json(
      { status: 'success', data: messages },
      { headers: ratelimitHeaders }
    );
  } catch (err) {
    if (err instanceof Error) {
      return NextResponse.json(
        { status: 'error', message: err.message },
        { status: 500 }
      );
    }
    return NextResponse.json(
      { status: 'error', message: 'Internal Server Error' },
      { status: 500 }
    );
  }
}
