import { z } from "zod";

/** The earlier message a user message replies to, as the composer quoted it. */
export const ConversationQuote = z.object({
  messageId: z.string(),
  role: z.enum(["assistant", "system", "user"]),
  /** The quoted words: the whole message or the part the user picked. */
  text: z.string(),
});
export type ConversationQuote = z.infer<typeof ConversationQuote>;
