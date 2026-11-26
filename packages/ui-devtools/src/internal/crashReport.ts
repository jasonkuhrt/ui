import * as MessageLog from "@effect/ui/MessageLog"
import type * as Renderer from "@effect/ui/Renderer"
import * as Cause from "effect/Cause"
import * as Redacted from "effect/Redacted"
import type * as Schema from "effect/Schema"
import * as Frames from "./crashFrames.ts"

interface Reason {
  readonly kind: "Failure" | "Defect" | "Interruption"
  readonly title: string
  readonly detail: string
  readonly frames: ReadonlyArray<Frames.Frame>
}

const isObject = (value: unknown): value is object =>
  typeof value === "object" && value !== null

const own = (value: object, key: string): unknown =>
  Object.getOwnPropertyDescriptor(value, key)?.value

const title = (value: unknown): string => {
  if (!isObject(value)) return "Error"
  if (Redacted.isRedacted(value)) return "Redacted"
  const tag: unknown = own(value, "_tag")
  if (typeof tag === "string") return tag
  if (value instanceof Error) return value.name
  const name: unknown = own(value, "name")
  return typeof name === "string" ? name : "Error"
}

const describe = (
  value: unknown,
  seen = new Set<object>(),
  depth = 0,
  budget = { remaining: 512 }
): Schema.Json => {
  try {
    if (--budget.remaining < 0) return "[Size limit]"
    if (
      !isObject(value) || Redacted.isRedacted(value) || value instanceof Date
    ) {
      return typeof value === "string"
        ? value.slice(0, 4000)
        : MessageLog.structural(value)
    }
    if (depth === 6) return "[Depth limit]"
    if (seen.has(value)) return "[Circular]"
    seen.add(value)
    try {
      if (Cause.isCause(value)) {
        return value.reasons.slice(0, 20).map((reason) => ({
          kind: reason._tag,
          value: describe(valueOf(reason), seen, depth + 1, budget)
        }))
      }
      if (Array.isArray(value)) {
        return value.slice(0, 30).map((item: unknown) =>
          describe(item, seen, depth + 1, budget)
        )
      }
      const fields = Object.getOwnPropertyNames(value)
        .filter((key) => key !== "stack" && key !== "cause")
        .slice(0, 28)
      return {
        ...(depth > 0 && value instanceof Error ? { name: title(value) } : {}),
        ...Object.fromEntries(fields.map((key) => [
          key,
          describe(own(value, key), seen, depth + 1, budget)
        ])),
        ...(Object.hasOwn(value, "cause")
          ? { cause: describe(own(value, "cause"), seen, depth + 1, budget) }
          : {})
      }
    } finally {
      seen.delete(value)
    }
  } catch {
    return "[Unreadable value]"
  }
}

const valueOf = (reason: Cause.Reason<unknown>): unknown =>
  Cause.isFailReason(reason) ?
    reason.error :
    Cause.isDieReason(reason)
    ? reason.defect
    : { fiberId: reason.fiberId }

const text = (value: unknown) =>
  typeof value === "string" ? value : JSON.stringify(value, null, 2)

const readReason = (reason: Cause.Reason<unknown>): Reason => {
  const value = valueOf(reason)
  const description = describe(value)
  const kind = Cause.isFailReason(reason) ?
    "Failure" :
    Cause.isDieReason(reason)
    ? "Defect"
    : "Interruption"
  let stack: string | undefined
  let heading: string
  try {
    heading = title(value)
    stack = Cause.prettyErrors(Cause.fromReasons([reason]))[0]?.stack
  } catch {
    heading = "Error"
  }
  const parts = isObject(description) && "message" in description
    ? { ...description, message: undefined }
    : description
  const message = isObject(description) && "message" in description
    ? description.message
    : typeof description === "string"
    ? description
    : undefined
  const fields = message === description ? "" : text(parts)
  return {
    kind,
    title: kind === "Interruption" ?
      "Fiber interrupted" :
      typeof message === "string" && message !== ""
      ? `${heading}: ${message}`
      : heading,
    detail: fields === "{}" ? "" : fields,
    frames: Frames.frames(stack)
  }
}

const encoder = MessageLog.makeEncoder({ maxEntryBytes: 8_192 })

export const read = (
  crash: Renderer.RootCrash,
  entries: ReadonlyArray<MessageLog.Entry>
) => {
  const failed = entries.find((entry) =>
    entry._tag === "Failed" && entry.path === crash.path &&
    entry.cause === crash.cause
  )
  // The Cause is read separately so a failure's own formatting cannot hide
  // the Model or message.
  const failure = failed?._tag === "Failed"
    ? encoder.encode({ ...failed, cause: Cause.empty })
    : undefined
  const origin = failed?._tag === "Failed"
    ? entries.find((entry) =>
      entry.seq === (failed.issued?.seq ?? failed.causedBy)
    )
    : undefined
  const update = origin?._tag === "Update" ? encoder.encode(origin) : undefined
  const run = failed?._tag === "Failed" && failed.issued !== undefined
    ? entries.find((entry) =>
      entry._tag === "CommandStarted" &&
      entry.path === failed.path && entry.issued.seq === failed.issued?.seq &&
      entry.issued.index === failed.issued.index
    )
    : undefined
  return {
    path: crash.path,
    phase: crash.phase,
    operation: failed?._tag === "Failed" ? failed.name : undefined,
    reasons: crash.cause.reasons.map(readReason),
    model: failure?._tag === "Failed" ? failure.model : undefined,
    message: failure?._tag === "Failed" && failure.update !== undefined
      ? failure.update.message
      : update?._tag === "Update"
      ? update.message
      : undefined,
    trace: run?._tag === "CommandStarted"
      ? { span: run.spanId, trace: run.traceId }
      : undefined,
    history: entries.filter((entry) =>
      entry._tag === "Update" && entry !== origin &&
      (failed === undefined || entry.seq < failed.seq)
    ).slice(-12).flatMap((entry) => {
      const encoded = encoder.encode(entry)
      return encoded._tag === "Update"
        ? [{ path: encoded.path, message: encoded.message }]
        : []
    })
  }
}

export type Report = ReturnType<typeof read>
