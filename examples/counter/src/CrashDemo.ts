import { Command, Component, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Cause, Effect, Redacted, Schema } from "effect"

class ProfileUnavailable extends Schema.TaggedError<ProfileUnavailable>()(
  "ProfileUnavailable",
  {
    message: Schema.String,
    profileId: Schema.String,
    retryable: Schema.Boolean,
    cause: Schema.Unknown
  }
) {}

class RefreshProfile
  extends Command.Service<RefreshProfile>()("RefreshProfile", {
    args: {},
    success: Schema.Void,
    error: ProfileUnavailable
  })
{
  static readonly layer = this.toLayer(() =>
    Effect.failCause(
      Cause.combine(
        Cause.fail(
          new ProfileUnavailable({
            message: "The profile could not be refreshed.",
            profileId: "profile-42",
            retryable: true,
            cause: new Error("Upstream returned HTTP 503")
          })
        ),
        Cause.die(new Error("Could not release the connection."))
      )
    ).pipe(Effect.withSpan("refresh-profile"))
  )
}

const Message = UiSchema.TaggedEnum({
  Incremented: {},
  Previewed: {},
  RefreshRequested: {},
  RefreshFinished: {}
})

export const CrashDemo = Html.component({
  name: "Counter",
  model: Schema.Struct({
    count: Schema.Number,
    previewing: Schema.Boolean,
    token: Schema.Redacted(Schema.String)
  }),
  message: Message
}).make({
  init: () => ({
    count: 0,
    previewing: false,
    token: Redacted.make("demo-secret-token")
  }),
  update: {
    Incremented: ($) => $.evolve({ count: (count) => count + 1 }),
    Previewed: ($) => $.evolve({ previewing: () => true }),
    RefreshRequested: ($) =>
      $.run(
        RefreshProfile.make().pipe(Command.match({
          onSuccess: () => Message.RefreshFinished(),
          onFailure: () => Message.RefreshFinished()
        }))
      ),
    RefreshFinished: ($) => $.model
  },
  view: (h, model) => {
    if (model.previewing) {
      throw new TypeError("The counter preview has no render target.")
    }
    return h.main.attrs({
      style: "max-width:34rem;margin:12vh auto;padding:2rem;font:16px system-ui"
    }).children(
      h.h1("Crash screen demo"),
      h.p("Add a few counts, then trigger a render or command failure."),
      h.p(`Count: ${model.count}`),
      h.div.attrs({ style: "display:flex;gap:12px;flex-wrap:wrap" }).children(
        h.button.on("click", Message.Incremented()).children("Add one"),
        h.button.on("click", Message.Previewed()).children("Crash in view"),
        h.button.on("click", Message.RefreshRequested()).children(
          "Fail loading a profile"
        )
      )
    )
  }
}).pipe(Component.provide(RefreshProfile.layer))
