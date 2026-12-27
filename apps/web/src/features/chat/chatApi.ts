import { chatHistoryLimit, type ChatHistory, type ChatMessage } from "@krikbuzz/shared";
import { baseApi } from "@/lib/api/baseApi";

// A socket frame can arrive before the first history response.
type Feed = { messages: ChatMessage[]; moderation?: ChatHistory["moderation"] };

export const chatApi = baseApi.enhanceEndpoints({ addTagTypes: ["Chat"] }).injectEndpoints({
  endpoints: (build) => ({
    chat: build.query<Feed, string>({
      query: (matchId) => "/matches/" + matchId + "/chat",
      providesTags: ["Chat"],
      keepUnusedDataFor: 0,
      merge(current, incoming) {
        // The POST receipt, live echo and reconnect history can contain the same message.
        const byId = new Map(
          [...current.messages, ...incoming.messages].map((message) => [message.id, message]),
        );
        current.messages = [...byId.values()]
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))
          .slice(0, chatHistoryLimit);
        if (incoming.moderation) current.moderation = incoming.moderation;
      },
    }),
    sendChat: build.mutation<{ message: ChatMessage }, { matchId: string; text: string }>({
      query: ({ matchId, text }) => ({
        url: "/matches/" + matchId + "/chat",
        method: "POST",
        body: { text },
      }),
    }),
  }),
});

export function receiveChat(message: ChatMessage) {
  return chatApi.util.upsertQueryEntries([
    { endpointName: "chat", arg: message.matchId, value: { messages: [message] } },
  ]);
}
