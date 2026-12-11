import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { environment, login, ok, owner, partner, request } from "../tests/helpers/local-album.mjs";

const fixture = JSON.parse(await readFile(new URL("./memories.json", import.meta.url), "utf8"));
const directory = await mkdtemp(join(tmpdir(), "capsule-demo-"));
const runtime = environment(directory);

try {
  const cookie = await login(runtime, owner);
  const write = (route, fields) => ok(request(runtime, route, cookie, "PUT", {
    ...fields, revision: 0, mutation: randomUUID()
  }));
  await write("/api/access", { email: partner });
  const cover = await readFile(new URL("../src/cover.jpg", import.meta.url));
  const photo = await (await ok(request(runtime, "/api/upload", cookie, "POST", cover), 201)).json();
  const tone = await readFile(new URL("../tests/fixtures/tone.m4a", import.meta.url));
  const recording = await (await ok(request(runtime, "/api/recordings", cookie, "POST", tone, {
    "x-capsule-filename": "demo-tone.m4a"
  }), 201)).json();
  for (const memory of fixture.memories) {
    await write("/api/memory/" + randomUUID(), {
      ...memory,
      photos: memory.kind === "together" ? [photo.id] : [],
      recordings: memory.kind === "remote" ? [recording.id] : []
    });
  }
  const url = await runtime.ready;
  console.log(`Local demo: ${url.href}\nEmail: ${owner} or ${partner}\nCode: 123456\nPress Ctrl+C to exit.`);
  if (!process.argv.includes("--check")) {
    await new Promise(resolve => process.once("SIGINT", resolve));
  }
} finally {
  await runtime.dispose();
  await rm(directory, { recursive: true, force: true });
}
