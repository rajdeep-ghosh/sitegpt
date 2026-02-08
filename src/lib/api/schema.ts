import { z } from 'zod';

/*
  match all urls according to follwing conditions
  - must start with either http:// or https://
  - domain and subdomain with allowed characters (alphanumeric, hyphen)
  - requires at least 2 alphabetic characters for the TLD
  - optional path
  - optional query parameters
*/
const urlRegex =
  /^(https?:\/\/)([a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}(\/[^\s]*)?(\?[a-zA-Z0-9\-._~:/?#[\]@!$&'()*+,;=]*)?$/g;

export const createChatReqSchema = z.object({
  knowledge_src: z.string().max(2048).regex(urlRegex, 'Invalid URL')
});

export const updateChatReqSchema = {
  params: z.object({
    id: z.string().uuid()
  }),
  body: z.object({
    title: z.string().trim().min(1).max(256)
  })
};

export const deleteChatReqSchema = z.object({
  id: z.string().uuid()
});

export const useChatReqSchema = z.object({
  id: z.string().uuid()
});

export const useChatReqBodySchema = z
  .object({
    messages: z
      .array(
        z.object({
          content: z.string().max(16000),
          role: z.enum(['user', 'assistant'])
        })
      )
      .min(1)
      .max(101)
  })
  .refine(({ messages }) => {
    const last = messages.at(-1);
    return last?.role === 'user' && last.content.trim().length > 0;
  });

export const messageLimitSchema = z
  .string()
  .regex(/^[1-9]\d{0,2}$/)
  .transform(Number)
  .pipe(z.number().max(100))
  .optional();
