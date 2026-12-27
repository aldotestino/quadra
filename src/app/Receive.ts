import { Effect, Schema } from "effect";
import { Message } from "./Model.ts";

/** Decodes a native event, which no type covers. */
export const receive = <A>(schema: Schema.Codec<A, unknown>, onSuccess: (value: A) => Message) => {
  const decode = Schema.decodeUnknownEffect(schema);
  return (payload: unknown): Message =>
    Effect.runSync(
      Effect.match(decode(payload), {
        onSuccess,
        onFailure: (error) => Message.FailedEvent({ error: String(error) }),
      }),
    );
};
