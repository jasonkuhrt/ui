import * as Schema from "effect/Schema"
import { readFile, realpath } from "node:fs/promises"
import type { IncomingMessage, ServerResponse } from "node:http"
import { findPackageJSON, SourceMap } from "node:module"
import { dirname, isAbsolute, relative, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import * as Frames from "../../internal/crashFrames.ts"

type Request = typeof Frames.FrameRequest.Type

interface Module {
  readonly file: string | null
  readonly transformResult?: { readonly map?: unknown } | null
}

export interface Server {
  readonly config: {
    readonly root: string
    readonly cacheDir: string
    readonly base: string
    readonly server?: {
      readonly fs?: { readonly allow?: ReadonlyArray<string> }
    }
  }
  readonly environments: {
    readonly client: {
      readonly moduleGraph: {
        readonly getModuleByUrl: (url: string) => Promise<Module | undefined>
      }
    }
  }
  readonly middlewares: {
    readonly use: (
      route: string,
      handle: (req: IncomingMessage, res: ServerResponse) => void
    ) => unknown
  }
}

const MapData = Schema.Struct({
  version: Schema.Number,
  names: Schema.optionalKey(Schema.Array(Schema.String)),
  mappings: Schema.String,
  sources: Schema.Array(Schema.NullOr(Schema.String)),
  sourcesContent: Schema.optionalKey(
    Schema.NullOr(Schema.Array(Schema.NullOr(Schema.String)))
  ),
  sourceRoot: Schema.optionalKey(Schema.NullOr(Schema.String))
})

const decodeMap = Schema.decodeUnknownSync(MapData)
const decodeRequests = Schema.decodeUnknownSync(
  Frames.Requests.check(Schema.isMaxLength(48))
)

const inside = (root: string, path: string) => {
  const part = relative(root, path)
  return part !== "" && part !== ".." && !part.startsWith("../") &&
    !part.startsWith("..\\") && !isAbsolute(part)
}

const sourceFile = (source: string, root: string, file: string) => {
  if (source.startsWith("file:")) return fileURLToPath(source)
  if (source.includes("://") || root.includes("://")) return undefined
  return resolve(dirname(file), root, source)
}

const locate = (
  server: Server,
  modules = new Map<
    string,
    Promise<
      {
        readonly map: SourceMap | undefined
        readonly content: ReadonlyMap<string, string>
        readonly fallback: string
      } | undefined
    >
  >()
) => {
  const { root, cacheDir, base } = server.config
  const roots = [root, ...(server.config.server?.fs?.allow ?? [])]
  const packages = new Map<string, Promise<string | undefined>>()
  const nameOf = Schema.decodeUnknownSync(
    Schema.Struct({ name: Schema.String })
  )
  const dependencyOf = async (file: string) => {
    const installed = Frames.dependency(file)
    if (installed !== undefined) {
      return {
        name: installed,
        label: file.slice(
          file.lastIndexOf("/node_modules/" + installed) +
            "/node_modules/".length
        )
      }
    }
    if (inside(root, file) || !roots.some((allowed) => inside(allowed, file))) {
      return undefined
    }
    const manifest = findPackageJSON(pathToFileURL(file))
    if (
      manifest === undefined ||
      !roots.some((allowed) => inside(allowed, manifest))
    ) return undefined
    let pending = packages.get(manifest)
    if (pending === undefined) {
      pending = readFile(manifest, "utf8").then((body) =>
        nameOf(JSON.parse(body)).name
      ).catch(() => undefined)
      packages.set(manifest, pending)
    }
    const name = await pending
    return name === undefined
      ? undefined
      : { name, label: name + "/" + relative(dirname(manifest), file) }
  }
  const editor = async (file: string, line: number, column: number) => {
    const resolved = await realpath(file).catch(() => undefined)
    return resolved !== undefined &&
        roots.some((allowed) => inside(allowed, resolved))
      ? `${resolved}:${line}:${column}`
      : undefined
  }
  const load = async (url: string) => {
    const module = await server.environments.client.moduleGraph.getModuleByUrl(
      url
    )
    const file = module?.file
    if (file == null) return undefined
    let input = module?.transformResult?.map
    const cache = await realpath(cacheDir).catch(() => cacheDir)
    if (input == null && inside(cacheDir, file)) {
      const mapFile = await realpath(file + ".map").catch(() => undefined)
      if (mapFile !== undefined && inside(cache, mapFile)) {
        input = JSON.parse(await readFile(mapFile, "utf8"))
      }
    }
    if (input == null) {
      return { map: undefined, content: new Map(), fallback: file }
    }
    const map = decodeMap(input)
    const content = new Map<string, string>()
    const sources = map.sources.map((source, index) => {
      const path = source === null
        ? undefined
        : sourceFile(source, map.sourceRoot ?? "", file)
      if (path === undefined) return ""
      const uri = pathToFileURL(path).href
      const text = map.sourcesContent?.[index]
      if (typeof text === "string") content.set(uri, text)
      return uri
    })
    return {
      map: new SourceMap({
        version: map.version,
        file: pathToFileURL(file).href,
        sources,
        names: [...(map.names ?? [])],
        mappings: map.mappings,
        sourceRoot: "",
        sourcesContent: []
      }),
      content,
      fallback: file
    }
  }
  return async (request: Request): Promise<Frames.Location | null> => {
    const { url, line, column } = request
    if (!url.startsWith("/") || url.startsWith("//") || url.length > 2_048) {
      return null
    }
    const path = base !== "/" && url.startsWith(base)
      ? "/" + url.slice(base.length)
      : url
    try {
      let pending = modules.get(path)
      if (pending === undefined) {
        pending = load(path)
        modules.set(path, pending)
      }
      const bundle = await pending
      if (bundle === undefined) return null
      const mapping = bundle.map?.findEntry(line - 1, column - 1)
      const original = mapping !== undefined && "originalSource" in mapping &&
          mapping.originalSource.startsWith("file:") &&
          mapping.generatedLine === line - 1
        ? mapping
        : undefined
      const file = original === undefined
        ? bundle.fallback
        : fileURLToPath(original.originalSource)
      const dependency = await dependencyOf(file) ??
        await dependencyOf(bundle.fallback)
      const resolvedLine = original === undefined
        ? line
        : original.originalLine + 1
      const resolvedColumn = original === undefined
        ? column
        : original.originalColumn + 1
      const position = { line: resolvedLine, column: resolvedColumn }
      const open = original === undefined
        ? undefined
        : await editor(file, resolvedLine, resolvedColumn)
      if (dependency !== undefined) {
        return {
          ...position,
          file: dependency.label,
          dependency: dependency.name,
          ...(open === undefined ? {} : { editor: open })
        }
      }
      if (!inside(root, file) || original === undefined) return null
      // Use only the contents already in Vite's client sourcemap, never read
      // the original file in response to a frame request.
      const source = bundle.content.get(original.originalSource)?.split(/\r?\n/)
      const start = Math.max(0, resolvedLine - 4)
      return {
        ...position,
        file: relative(root, file),
        ...(open === undefined ? {} : { editor: open }),
        ...(source === undefined ? {} : {
          excerpt: source.slice(start, resolvedLine + 3).map((text, index) => ({
            text: text.slice(0, 400),
            line: start + index + 1
          }))
        })
      }
    } catch {
      return null
    }
  }
}

export const install = (server: Server): void => {
  server.middlewares.use(Frames.endpoint, (req, res) => {
    if (
      req.method !== "POST" ||
      req.headers["content-type"] !== "application/json" ||
      req.headers["sec-fetch-site"] === "cross-site"
    ) {
      res.writeHead(400).end()
      return
    }
    void (async () => {
      let body = ""
      req.setEncoding("utf8")
      for await (const chunk of req) {
        body += chunk
        if (body.length > 20_000) {
          res.writeHead(413).end()
          return
        }
      }
      const frames = decodeRequests(JSON.parse(body))
      const locations = await Promise.all(frames.map(locate(server)))
      res.writeHead(200, {
        "content-type": "application/json",
        "cache-control": "no-store"
      }).end(JSON.stringify(locations))
    })().catch(() => {
      if (!res.headersSent) res.writeHead(400).end()
    })
  })
}
