import { Writable } from "node:stream";
import { createInterface } from "node:readline/promises";

export async function hiddenLine(prompt: string) {
  if (!process.stdin.isTTY) throw new Error("TTY_REQUIRED");
  const muted = new Writable({
    write(_chunk, _encoding, done) {
      done();
    },
  });
  const input = createInterface({ input: process.stdin, output: muted, terminal: true });
  const controller = new AbortController();
  input.once("SIGINT", () => controller.abort());
  process.stderr.write(prompt);
  try {
    return await input.question("", { signal: controller.signal });
  } finally {
    input.close();
    process.stderr.write("\n");
  }
}
