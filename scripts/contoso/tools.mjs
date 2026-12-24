import { spawn } from "node:child_process";
import readline from "node:readline";

/** Runs a program to its end and gives back what it printed. */
export function run(program, args, { cwd, env, show = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, {
      cwd,
      env: { ...process.env, ...env },
      stdio: ["ignore", show ? "inherit" : "pipe", show ? "inherit" : "pipe"],
    });
    let out = "";
    let err = "";
    child.stdout?.on("data", (data) => (out += data));
    child.stderr?.on("data", (data) => (err += data));
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0
        ? resolve(out)
        : reject(
            new Error(`${program} ${args.join(" ")} ended with ${code}\n${err}`),
          ),
    );
  });
}

/**
 * A program that reads lines and answers each with a line of JSON, as both the
 * MCP server and the app's driver do.
 */
export function converse(program, args, { env, patience = 60_000 } = {}) {
  const child = spawn(program, args, {
    env: { ...process.env, ...env },
    stdio: ["pipe", "pipe", "pipe"],
  });
  let err = "";
  child.stderr.on("data", (data) => (err += data));
  const waiting = [];
  let ended;
  const end = (reason) => {
    ended ??= new Error(`${program} ${reason}\n${err}`);
    for (const { reject } of waiting.splice(0)) reject(ended);
  };
  child.on("error", (error) => end(error.message));
  child.on("close", (code) => end(`stopped with ${code}`));
  child.stdin.on("error", () => {});
  readline.createInterface({ input: child.stdout }).on("line", (line) => {
    if (line.startsWith("{")) waiting.shift()?.resolve(JSON.parse(line));
  });
  return {
    tell: (line) => child.stdin.write(line + "\n"),
    ask: (line) =>
      new Promise((resolve, reject) => {
        if (ended) return reject(ended);
        const timer = setTimeout(() => {
          end(`did not answer: ${line}`);
          child.kill();
        }, patience);
        const settle = (then) => (value) => {
          clearTimeout(timer);
          then(value);
        };
        waiting.push({ resolve: settle(resolve), reject: settle(reject) });
        child.stdin.write(line + "\n");
      }),
    stop: () => child.kill(),
  };
}

/** Finds the one thing that must be there, or says what is missing. */
export function need(value, what) {
  if (value === undefined || value === null || value === "")
    throw new Error(
      `${what} is not in the sample estate. If Contoso changed, update src/data/story.json to match.`,
    );
  return value;
}
