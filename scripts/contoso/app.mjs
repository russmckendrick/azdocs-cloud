// Photographs the real desktop app. A build with the `driver` feature takes clicks and
// screenshots over its standard input, so no pointer moves and nothing is mocked up.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { converse } from "./tools.mjs";

const WINDOW = "1380x850";
const click = (label) => ({ click: label });

/** The words the app gives a snapshot on its timeline. */
function snapshotLabel({ collected, notes, resources, findings, subscriptions, status }) {
  const date = new Date(collected);
  const month = date.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  return [
    `${date.getUTCDate()} ${month} ${date.getUTCFullYear()}`,
    collected.slice(11, 16),
    notes,
    `${resources} resources`,
    `${findings} findings`,
    `${subscriptions} subscriptions`,
    status,
  ].join(" · ");
}

/** Three windows' worth of pictures. Each window is opened by itself, side by side. */
const sittings = (story, evidence) => [
  {
    theme: "light",
    shots: [
      { name: "overview", go: ["key secondary-1"] },
      {
        name: "estate",
        go: ["key secondary-2", click("Map"), ...story.estateView.map(click)],
      },
      { name: "review", go: ["key secondary-3"] },
      { name: "reports", go: ["key secondary-4"] },
      { name: "snapshots", go: ["key secondary-5"] },
    ],
  },
  {
    theme: "light",
    shots: [
      ...evidence.examples.map(({ severity, finding, resource }, i) => {
        const level = severity[0].toUpperCase() + severity.slice(1);
        const total = evidence.snapshots.at(-1).severities[severity];
        return {
          name: `finding-${i + 1}`,
          go: [
            "key secondary-3",
            click(`${level} · ${total}`),
            { click: `${level} · ${finding} · ${resource}`, scroll: "400 600" },
          ],
        };
      }),
      ...evidence.snapshots.slice(0, -1).map((snapshot, i) => ({
        name: `history-${i + 1}`,
        go: ["key secondary-5", click(snapshotLabel(snapshot))],
      })),
    ],
  },
  {
    theme: "dark",
    shots: ["bicep/modules/*.bicep", "terraform/*.tf", "azcli/*.sh"].map((file, i) => ({
      name: `code-${file.split("/")[0]}`,
      go: [
        "key secondary-4",
        "click id:iac",
        // The three cards along the top of the page, by where they are.
        `click ${[370, 640, 915][i]} 140`,
        { click: file.replace("*", story.code.group), scroll: "340 600" },
      ],
    })),
  },
];

/** The app keeps its appearance beside its config, wherever the system puts that. */
async function preferences(home, theme) {
  const folder =
    process.platform === "darwin"
      ? path.join(home, "Library/Application Support/azdocs")
      : path.join(home, ".config/azdocs");
  await mkdir(folder, { recursive: true });
  await writeFile(path.join(folder, "gpui-theme"), theme);
  // A notice about a newer version would be in every picture.
  await writeFile(path.join(folder, "gpui-updates"), "off");
}

async function sit(azdocs, { config, database, home, out }, { theme, shots }) {
  await preferences(home, theme);
  const app = converse(azdocs, ["--config", config, "app", database], {
    env: {
      HOME: home,
      XDG_CONFIG_HOME: path.join(home, ".config"),
      GPUI_KIT_DRIVER: "stdin",
      GPUI_KIT_DRIVER_SIZE: WINDOW,
    },
  });
  const tell = async (command) => {
    const reply = await app.ask(command);
    if (!reply.ok) throw new Error(`${command}: ${reply.error}`);
  };
  /** Clicks something by its words, first scrolling the list it is in until all of
   *  it shows: a click on a row that is cut off can miss. */
  async function press({ click, scroll }) {
    const target = `label:${JSON.stringify(click)}`;
    for (let tries = 0; scroll && tries < 20; tries++) {
      const { elements = [] } = await app.ask(`find ${target}`);
      const { y, height } = elements[0]?.bounds ?? { y: Infinity, height: 0 };
      if (y > 120 && y + height < 790) break;
      await tell(`scroll ${scroll} 0 -200 pixels`);
      await tell("wait 250");
    }
    await tell(`click ${target}`);
  }
  try {
    for (const { name, go } of shots) {
      for (const step of go) {
        await (typeof step === "string" ? tell(step) : press(step));
        await tell("wait 800");
      }
      // Away from anything that lights up under a pointer, and long enough for the
      // app to hide the scroll bars it showed.
      await tell("move 700 4");
      await tell("wait 2200");
      await tell(`screenshot ${path.join(out, name + ".png")}`);
    }
    await tell("quit");
  } finally {
    app.stop();
  }
}

export async function photograph(azdocs, { home, out, story, evidence, ...rest }) {
  await mkdir(out, { recursive: true });
  await Promise.all(
    sittings(story, evidence).map((sitting, i) =>
      sit(azdocs, { ...rest, out, home: `${home}-${i}` }, sitting),
    ),
  );
}
