import { BrowserHost } from "@effect/ui/html"
import { Effect, Layer } from "effect"
import { Counter } from "./Counter.ts"

const root = document.getElementById("root")!

if (import.meta.env.DEV && new URLSearchParams(location.search).has("crash")) {
  const [{ DevTools }, { CrashDemo }] = await Promise.all([
    import("@effect/ui-devtools"),
    import("./CrashDemo.ts")
  ])
  const Main = BrowserHost.mount(CrashDemo, {}, root).pipe(
    Layer.provide(DevTools.layer({ crash: true }))
  )
  Effect.runFork(Layer.launch(Main))
} else {
  Effect.runFork(Layer.launch(BrowserHost.mount(Counter, {}, root)))
}
