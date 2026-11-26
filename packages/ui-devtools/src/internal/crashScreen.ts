import type * as MessageLog from "@effect/ui/MessageLog"
import type * as Renderer from "@effect/ui/Renderer"
import * as Effect from "effect/Effect"
import * as Schema from "effect/Schema"
import * as Frames from "./crashFrames.ts"
import * as Report from "./crashReport.ts"
import { styles } from "./crashStyles.ts"

interface StackFrame extends Frames.Frame {
  readonly mapped?: Frames.Location | undefined
}

const coordinates = (frame: StackFrame) => {
  const location = frame.mapped ?? frame
  return `${
    "file" in location ? location.file : location.url
  }:${location.line}:${location.column}`
}

const display = (value: unknown): string => JSON.stringify(value, null, 2)

const textOf = (
  report: Report.Report,
  stacks: ReadonlyArray<ReadonlyArray<StackFrame>>
): string =>
  [
    `Effect UI root crash: ${report.path} · ${report.phase}${
      report.operation === undefined ? "" : " · " + report.operation
    }`,
    ...report.reasons.map((reason, index) =>
      [
        `\n${reason.kind}: ${reason.title}`,
        reason.detail,
        ...stacks[index].map((frame) =>
          `  at ${frame.name} (${coordinates(frame)})`
        )
      ].filter(Boolean).join("\n")
    ),
    ...(report.trace === undefined
      ? []
      : [`\nTracing:\n${display(report.trace)}`]),
    ...(report.message === undefined
      ? []
      : [`\nMessage:\n${display(report.message)}`]),
    ...(report.model === undefined
      ? []
      : [`\nModel:\n${display(report.model)}`]),
    ...report.history.map(({ path, message }) =>
      `\nPrevious message · ${path}\n${display(message)}`
    )
  ].join("\n")

const decodeLocations = Schema.decodeUnknownSync(Frames.Locations)

const locate = async (
  view: Window,
  report: Report.Report,
  endpoint: string,
  signal: AbortSignal
): Promise<Array<Array<StackFrame>>> => {
  const base = new URL(view.location.href)
  const paths = report.reasons.flatMap(({ frames }) =>
    frames.flatMap((frame) => {
      try {
        const url = new URL(frame.url, base)
        return url.origin === base.origin
          ? [{
            url: url.pathname + url.search,
            line: frame.line,
            column: frame.column
          }]
          : []
      } catch {
        return []
      }
    })
  ).slice(0, 48)
  const key = (frame: { url: string; line: number; column: number }) =>
    JSON.stringify([frame.url, frame.line, frame.column])
  const mapped = new Map<string, Frames.Location>()
  for (
    const [index, location] of (await view.fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(paths),
      signal
    }).then(async (response) =>
      response.ok ? decodeLocations(await response.json()) : []
    )).entries()
  ) {
    if (location !== null && paths[index] !== undefined) {
      mapped.set(key(paths[index]), location)
    }
  }
  return report.reasons.map(({ frames }) =>
    frames.map((frame) => {
      try {
        const url = new URL(frame.url, base)
        if (url.origin !== base.origin) return frame
        return {
          ...frame,
          mapped: mapped.get(key({ ...frame, url: url.pathname + url.search }))
        }
      } catch {
        return frame
      }
    })
  )
}

const mount = (doc: Document, report: Report.Report) => {
  const view = doc.defaultView
  if (view === null) return
  const el = <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    style = "",
    text?: string
  ): HTMLElementTagNameMap[K] => {
    const node = doc.createElement(tag)
    if (style !== "") node.className = style
    if (text !== undefined) node.textContent = text
    return node
  }

  const host = el("div")
  host.setAttribute("data-effect-ui-crash", "")
  host.style.setProperty("display", "block", "important")
  const shadow = host.attachShadow({ mode: "open" })
  shadow.append(el("style", "", styles))

  const dialog = el("dialog")
  dialog.setAttribute("aria-labelledby", "crash-title")
  dialog.addEventListener("cancel", (event) => event.preventDefault())
  const main = el("main")
  const shell = el("div", "shell")
  const brand = el("p", "brand", "Effect UI")
  const header = el("header")
  const heading = el("div")
  heading.setAttribute("role", "alert")
  const title = el("h1", "", "The app stopped")
  title.id = "crash-title"
  title.tabIndex = -1
  heading.append(
    title,
    el("p", "subtitle", "Fix the error to restart this development page.")
  )
  const actions = el("div", "actions")
  const copy = el("button", "primary", "Copy report")
  const reload = el("button", "", "Reload page")
  const status = el("span", "status")
  status.setAttribute("role", "status")
  let stacks: ReadonlyArray<ReadonlyArray<StackFrame>> = report.reasons.map((
    reason
  ) => reason.frames)
  let copyAttempt = 0
  copy.onclick = async () => {
    const attempt = ++copyAttempt
    try {
      await view.navigator.clipboard.writeText(textOf(report, stacks))
      if (copyAttempt === attempt) status.textContent = "Report copied."
    } catch {
      if (copyAttempt !== attempt) return
      const selection = el("textarea")
      selection.value = textOf(report, stacks)
      selection.setAttribute("aria-label", "Crash report")
      status.replaceChildren(
        "Clipboard unavailable. Copy the selected report.",
        selection
      )
      selection.focus()
      selection.select()
    }
  }
  reload.onclick = () => view.location.reload()
  actions.append(copy, reload, status)
  header.append(heading, actions)

  const endpoint = doc.querySelector<HTMLMetaElement>(
    "meta[name=\"effect-ui-crash-frames\"]"
  )?.content
  const editorEndpoint = endpoint?.replace(/[^/]+$/, "__open-in-editor") ??
    "/__open-in-editor"
  const editor = (frame: StackFrame, label: string, style: string) => {
    const target = frame.mapped?.editor
    if (target === undefined) return el("span", style, label)
    const link = el("a", style, label)
    link.href = editorEndpoint + "?file=" + encodeURIComponent(target)
    link.onclick = (event) => {
      event.preventDefault()
      void view.fetch(link.href).catch(() => {})
    }
    return link
  }

  const details = (label: string, style = "") => {
    const item = el("details", style)
    item.append(el("summary", "", label))
    return item
  }

  const stackList = (frames: ReadonlyArray<StackFrame>) => {
    const list = el("ol", "stack")
    const packages = new Map<
      string,
      { list: HTMLOListElement; count: number; summary: HTMLElement }
    >()
    for (const frame of frames) {
      const name = frame.mapped?.dependency ?? Frames.dependency(frame.url)
      const item = el("li")
      item.append(
        el("span", "stack-name", frame.name),
        editor(frame, coordinates(frame), "location")
      )
      if (name === undefined) {
        list.append(item)
        continue
      }
      let group = packages.get(name)
      if (group === undefined) {
        const branch = el("details")
        const summary = el("summary")
        const nested = el("ol", "stack")
        branch.append(summary, nested)
        const slot = el("li")
        slot.append(branch)
        list.append(slot)
        group = { list: nested, count: 0, summary }
        packages.set(name, group)
      }
      group.list.append(item)
      group.count++
      group.summary.textContent = `${name} · ${group.count} ${
        group.count === 1 ? "frame" : "frames"
      }`
    }
    return list
  }

  const reasons = el("div", "column")
  const sections = report.reasons.map((reason) => {
    const article = el("section", "card")
    const lead = el("div", "card-head")
    lead.append(
      el("p", "reason-kind", reason.kind),
      el("h2", "reason-title", reason.title)
    )
    const source = el("div")
    const stack = details("Stack trace", "details")
    article.append(lead, source)
    if (reason.detail !== "") {
      article.append(el("pre", "content fields", reason.detail))
    }
    if (reason.frames.length > 0) article.append(stack)
    reasons.append(article)
    return { source, stack }
  })

  const showStacks = () => {
    for (const [index, frames] of stacks.entries()) {
      const { source, stack } = sections[index]
      const first = frames.find((frame) =>
        frame.mapped?.excerpt !== undefined
      ) ??
        frames.find((frame) =>
          frame.mapped?.dependency === undefined &&
          Frames.dependency(frame.url) === undefined
        )
      source.replaceChildren()
      if (first !== undefined) {
        const bar = el("div", "source-head")
        bar.append(el("span", "location", coordinates(first)))
        if (first.mapped?.editor !== undefined) {
          bar.append(
            editor(first, "Open in editor", "editor")
          )
        }
        source.append(bar)
        const excerpt = first.mapped?.excerpt
        if (excerpt !== undefined) {
          const code = el("div", "source")
          for (const line of excerpt) {
            const selected = line.line === first.mapped?.line
            const row = el("div", selected ? "selected" : "")
            if (selected) row.setAttribute("aria-current", "location")
            row.append(
              el("span", "lineno mono", String(line.line)),
              el("code", "", line.text)
            )
            code.append(row)
          }
          source.append(code)
        }
      }
      stack.querySelector(".stack")?.remove()
      stack.append(stackList(frames))
    }
  }

  const context = el("aside", "column")
  const snapshot = el("section", "card")
  const label = el("div", "card-head")
  label.append(el("h2", "", "Crash context"))
  const metadata = el("dl", "meta")
  const fact = (label: string, value: string, preformatted = false) => {
    const pair = el("div")
    const data = el("dd")
    data.append(preformatted ? el("pre", "", value) : value)
    pair.append(el("dt", "", label), data)
    metadata.append(pair)
  }
  fact("Component", report.path)
  fact("Phase", report.phase)
  if (report.operation !== undefined) fact("Operation", report.operation)
  if (report.message !== undefined) {
    fact("Message", display(report.message), true)
  }
  if (report.model !== undefined) {
    fact("Model at failure", display(report.model), true)
  }
  if (report.trace?.trace != null) fact("Trace ID", report.trace.trace)
  if (report.trace?.span != null) fact("Span ID", report.trace.span)
  snapshot.append(label, metadata)
  context.append(snapshot)

  if (report.history.length > 0) {
    const history = details(
      `Recent messages (${report.history.length})`,
      "card"
    )
    const list = el("ol", "messages")
    for (const entry of [...report.history].reverse()) {
      const item = el("li")
      item.append(
        el("p", "", entry.path),
        el("pre", "", display(entry.message))
      )
      list.append(item)
    }
    history.append(list)
    context.append(history)
  }

  const grid = el("div", "grid")
  grid.append(reasons, context)
  shell.append(brand, header, grid)
  main.append(shell)
  dialog.append(main)
  shadow.append(dialog)
  showStacks()
  doc.body.append(host)
  if (typeof dialog.showModal === "function") dialog.showModal()
  else dialog.open = true
  title.focus()

  const requests = new AbortController()
  if (
    endpoint !== undefined && endpoint.startsWith("/") &&
    !endpoint.startsWith("//")
  ) {
    void locate(view, report, endpoint, requests.signal).then((locations) => {
      if (requests.signal.aborted) return
      stacks = locations
      showStacks()
    }).catch(() => {})
  }
  return () => {
    requests.abort()
    host.remove()
  }
}

export const show = (
  crash: Renderer.RootCrash,
  container: Element,
  entries: ReadonlyArray<MessageLog.Entry>
) =>
  Effect.acquireRelease(
    Effect.sync(() =>
      mount(container.ownerDocument, Report.read(crash, entries))
    ),
    (close) => Effect.sync(() => close?.())
  ).pipe(Effect.asVoid)
