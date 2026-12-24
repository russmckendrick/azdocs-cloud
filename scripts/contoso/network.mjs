// Gives every resource of the sample a place, once, so the page only has to draw them.
// Regions stand roughly where they are in the world; links pull their ends together.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { need } from "./tools.mjs";

const CELL = 176;
const COLUMNS = 8;

/** Where a region's resources gather, in tiles from the middle of the estate. */
function gather(regions) {
  const total = regions.reduce((n, { resources }) => n + resources, 0);
  const middle = (key) =>
    regions.reduce((n, region) => n + region[key] * region.resources, 0) / total;
  const [longitude, latitude] = [middle("longitude"), middle("latitude")];
  return new Map(
    regions.map((region) => [
      region.name,
      {
        x: (region.longitude - longitude) * 0.15,
        y: (latitude - region.latitude) * 0.16,
      },
    ]),
  );
}

function layOut({ resources, links, regions }) {
  const homes = gather(regions);
  // Something global stands with whatever it is linked to.
  const home = resources.map(({ region }, i) => {
    if (homes.has(region)) return homes.get(region);
    const link = links.find(
      ([a, b]) =>
        (a === i && homes.has(resources[b].region)) ||
        (b === i && homes.has(resources[a].region)),
    );
    const near = link && resources[link[0] === i ? link[1] : link[0]].region;
    return homes.get(near) ?? homes.get(regions[0].name);
  });
  // A sunflower around each home: spread out, and the same every time.
  const nodes = home.map(({ x, y }, i) => {
    const angle = i * 2.399963;
    const out = 0.55 * Math.sqrt(i + 1);
    return { x: x + Math.cos(angle) * out, y: y + Math.sin(angle) * out };
  });
  const ends = new Map(links.map(([a, b]) => [`${a}-${b}`, [a, b]]));
  const degree = resources.map(() => 0);
  for (const [a, b] of ends.values()) degree[a]++, degree[b]++;
  const steps = 700;
  for (let step = 0; step < steps; step++) {
    const heat = 1 - step / steps;
    const push = nodes.map(() => ({ x: 0, y: 0 }));
    for (let i = 0; i < nodes.length; i++)
      for (let j = i + 1; j < nodes.length; j++) {
        const dx = nodes[i].x - nodes[j].x || 0.01;
        const dy = nodes[i].y - nodes[j].y || 0.01;
        const far = Math.hypot(dx, dy);
        if (far > 7) continue;
        const force = 0.16 / (far * far) + (far < 1.5 ? (1.5 - far) * 0.36 : 0);
        push[i].x += (dx / far) * force;
        push[i].y += (dy / far) * force;
        push[j].x -= (dx / far) * force;
        push[j].y -= (dy / far) * force;
      }
    for (const [a, b] of ends.values()) {
      const dx = nodes[b].x - nodes[a].x;
      const dy = nodes[b].y - nodes[a].y;
      const far = Math.hypot(dx, dy) || 0.01;
      const force = ((far - 1.7) * 0.11) / Math.sqrt(Math.min(degree[a], degree[b]));
      push[a].x += (dx / far) * force;
      push[a].y += (dy / far) * force;
      push[b].x -= (dx / far) * force;
      push[b].y -= (dy / far) * force;
    }
    nodes.forEach((node, i) => {
      push[i].x += (home[i].x - node.x) * 0.011;
      push[i].y += (home[i].y - node.y) * 0.013;
      const size = Math.hypot(push[i].x, push[i].y);
      const limit = Math.min(1, (0.05 + 0.6 * heat) / (size || 1));
      node.x += push[i].x * limit;
      node.y += push[i].y * limit;
    });
  }
  const round = (n) => Math.round(n * 100) / 100;
  return nodes.map(({ x, y }) => [round(x), round(y)]);
}

/** One picture of every icon, so the page makes one request for them. */
async function sheet(folder, icons, file) {
  const drawn = await Promise.all(
    icons.map(async (icon, i) => ({
      input: await sharp(path.join(folder, icon + ".svg"), { density: 600 })
        .resize(CELL, CELL, { fit: "contain", background: "#0000" })
        .png()
        .toBuffer(),
      left: (i % COLUMNS) * CELL,
      top: Math.floor(i / COLUMNS) * CELL,
    })),
  );
  await sharp({
    create: {
      width: COLUMNS * CELL,
      height: Math.ceil(icons.length / COLUMNS) * CELL,
      channels: 4,
      background: "#0000",
    },
  })
    .composite(drawn)
    .webp({ quality: 92, alphaQuality: 100 })
    .toFile(file);
}

/** `from` is what azdocs' `network` example wrote. */
export async function drawNetwork(from, story, out) {
  const network = JSON.parse(await readFile(path.join(from, "network.json"), "utf8"));
  const { resources, regions, peered } = network;
  const plain = (word) => story.relationships[word] ?? word;
  const seen = new Set();
  // Two networks peered with each other are one line on the page, not two.
  const links = network.links.filter(([a, b, word]) => {
    const key = [Math.min(a, b), Math.max(a, b), word].join();
    return !seen.has(key) && seen.add(key);
  });
  const place = (name) =>
    need(
      resources.findIndex((resource) => resource.name === name) + 1 || undefined,
      `A connected resource called ${name}`,
    ) - 1;
  const joined = (a, b) =>
    links.find(([from, to]) => (from === a && to === b) || (from === b && to === a));
  // The words on the page describe these links, so they have to be there.
  const journey = story.journey.map(({ resource, route, relies = [], ...step }) => {
    const nodes = (route ?? [resource]).filter(Boolean).map(place);
    nodes.slice(1).forEach((node, i) =>
      need(joined(nodes[i], node), `A link from ${route[i]} to ${route[i + 1]}`),
    );
    for (const word of relies)
      need(
        links.find(([a, b, kind]) => kind === word && [a, b].includes(nodes[0])),
        `${resource}: ${word}`,
      );
    return { ...step, nodes };
  });
  const icons = [...new Set(resources.map(({ icon }) => icon))].sort();
  await sheet(path.join(from, "icons"), icons, path.join(out, "icons.webp"));
  const points = layOut({ ...network, links });
  await writeFile(
    path.join(out, "network.json"),
    JSON.stringify({
      cell: CELL,
      columns: COLUMNS,
      resources: resources.map(({ name, kind, icon, region }, i) => [
        name,
        kind,
        icons.indexOf(icon),
        region,
        ...points[i],
      ]),
      links: links.map(([a, b, word]) => [a, b, plain(word)]),
      journey,
    }),
  );
  return {
    connected: resources.length,
    links: links.length,
    regions: regions.map((region) => ({
      ...region,
      connected: resources.filter((resource) => resource.region === region.name).length,
      peers: peered
        .filter((pair) => pair.includes(region.name))
        .map(([a, b]) => (a === region.name ? b : a)),
    })),
  };
}
