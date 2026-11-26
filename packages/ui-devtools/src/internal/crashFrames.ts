import * as Schema from "effect/Schema"

export const endpoint = "/__effect-ui-crash-frames"

export const FrameRequest = Schema.Struct({
  url: Schema.String,
  line: Schema.Int.check(Schema.isGreaterThan(0)),
  column: Schema.Int.check(Schema.isGreaterThan(0))
})

export const Requests = Schema.Array(FrameRequest)

export const Location = Schema.Struct({
  file: Schema.String,
  line: Schema.Number,
  column: Schema.Number,
  editor: Schema.optionalKey(Schema.String),
  excerpt: Schema.optionalKey(Schema.Array(Schema.Struct({
    line: Schema.Number,
    text: Schema.String
  }))),
  dependency: Schema.optionalKey(Schema.String)
})

export const Locations = Schema.Array(Schema.NullOr(Location))

export type Frame = typeof FrameRequest.Type & { readonly name: string }
export type Location = typeof Location.Type

export const dependency = (file: string): string | undefined => {
  const match =
    /(?:^|\/)node_modules\/((?!\.pnpm\/|\.vite\/)(?:@[^/]+\/)?[^/]+)/g
  return Array.from(file.matchAll(match)).at(-1)?.[1]
}

export const frames = (stack: string | undefined): Array<Frame> =>
  (stack ?? "").split("\n").flatMap((raw) => {
    const line = raw.trim()
    const chrome = /^at (?:(.*?) \()?(.+?):(\d+):(\d+)\)?$/.exec(line)
    const other = /^(.*?)@(.+?):(\d+):(\d+)$/.exec(line)
    const match = chrome ?? other
    if (match === null || !/^(?:[\w-]+:|\/)/.test(match[2])) return []
    return [{
      name: match[1] || "(anonymous)",
      url: match[2],
      line: Number(match[3]),
      column: Number(match[4])
    }]
  }).slice(0, 30)
