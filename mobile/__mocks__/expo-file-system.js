// A file system in memory: enough of `File` / `Directory` for the kept data files (`src/lib/body-cache.ts`).
const files = new Map();
class Directory { constructor(...parts) { this.uri = parts.map((p) => p.uri ?? p).join("/"); } create() {} }
class File {
  constructor(...parts) { this.uri = parts.map((p) => p.uri ?? p).join("/"); }
  get exists() { return files.has(this.uri); }
  create() { files.set(this.uri, ""); }
  writeSync(text) { files.set(this.uri, text); }
  textSync() { return files.get(this.uri); }
  delete() { files.delete(this.uri); }
}
module.exports = { File, Directory, Paths: { cache: "cache", document: "document" }, __files: files };
