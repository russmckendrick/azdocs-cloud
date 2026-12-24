// Reads the saved snapshots the way a customer's tools do: through the MCP server
// and `azdocs snapshots diff`. Nothing on the site repeats a figure by hand.
import { converse, need, run } from "./tools.mjs";

const short = (id) => id.slice(0, 8);
const lastPart = (id) => id.split("/").at(-1);

async function connect(azdocs, flags) {
  const server = converse(azdocs, [...flags, "mcp"]);
  let id = 0;
  const request = async (method, params) => {
    const reply = await server.ask(
      JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
    );
    if (reply.error) throw new Error(`${method}: ${reply.error.message}`);
    return reply.result;
  };
  await request("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "azdocs-cloud", version: "1" },
  });
  server.tell(
    JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
  );
  return {
    async tool(name, args = {}) {
      const result = await request("tools/call", { name, arguments: args });
      const { text } = result.content[0];
      if (result.isError) throw new Error(`${name}: ${text}`);
      return JSON.parse(text);
    },
    stop: server.stop,
  };
}

export async function readEvidence(azdocs, flags, story) {
  const estate = await connect(azdocs, flags);
  try {
    const listed = await estate.tool("list_snapshots");
    const saved = listed.snapshots.toReversed();
    const diffs = await Promise.all(
      saved
        .slice(1)
        .map((snapshot, i) =>
          run(azdocs, [
            ...flags,
            ...["snapshots", "diff", "--format", "json"],
            saved[i].id,
            snapshot.id,
          ]).then(JSON.parse),
        ),
    );
    const severities = (counts) => ({
      high: counts.high,
      medium: counts.medium,
      low: counts.low,
      info: counts.info,
    });
    const snapshots = saved.map((snapshot, i) => {
      const since = diffs[i - 1];
      return {
        id: short(snapshot.id),
        collected: snapshot.collected,
        status: snapshot.status,
        notes: snapshot.notes,
        subscriptions: snapshot.subscriptions,
        resources: snapshot.resources,
        findings: snapshot.findings,
        severities: severities(since?.counts.target ?? diffs[0].counts.base),
        since: since && {
          added: since.resources.added.length,
          changed: since.resources.changed.length,
          removed: since.resources.removed.length,
          found: since.findings.added.length,
          resolved: since.findings.resolved.length,
        },
      };
    });

    const summary = await estate.tool("estate_summary");
    // The assistant on the page is asked what changed, so its own tool has to say so.
    const compared = await estate.tool("compare_snapshots");
    const examples = [];
    for (const example of story.examples) {
      const resource = await estate.tool("get_resource", {
        resource: example.resource,
      });
      const finding = need(
        resource.findings.find(({ check }) => check === example.check),
        `The ${example.check} finding on ${example.resource}`,
      );
      const change = need(
        compared.resources_changed.shown
          .find((row) => row.resource.name === example.resource)
          ?.fields.find(({ field, path }) =>
            `${field}.${path}`.endsWith(example.field),
          ),
        `A change to ${example.field} on ${example.resource}`,
      );
      const values = [change.before, change.after].map(String);
      // The words beside these values were written for them.
      if (values.join() !== example.values.join())
        throw new Error(
          `${example.resource} went from ${values.join(" to ")}, but src/data/story.json describes ${example.values.join(" to ")}.`,
        );
      examples.push({
        resource: resource.name,
        kind: resource.kind,
        group: resource.resource_group,
        severity: finding.severity,
        finding: finding.title,
        evidence: Object.entries(example.evidence).map(([label, key]) => [
          label,
          String(need(finding.detail[key] ?? finding[key], `${key} in ${example.check}`)),
        ]),
        setting: example.field,
        before: values[0],
        after: values[1],
        raised: compared.findings_added.shown.filter(
          ({ resource_id }) => resource_id === resource.id.toLowerCase(),
        ).length,
      });
    }

    const trace = await estate.tool("trace_connections", {
      resource: story.trace,
      depth: 1,
    });
    const [start] = trace.resources;
    const from = start.resource.id.toLowerCase();
    const reaches = (kind) =>
      need(
        trace.connections.find(
          (link) => link.kind === kind && link.from.toLowerCase() === from,
        )?.to,
        `A ${kind} connection from ${story.trace}`,
      );
    const subnet = reaches("nic_in_subnet").split("/");
    const target = lastPart(reaches("private_endpoint_for"));

    const high = await estate.tool("list_findings", { severity: "high" });
    return {
      summary: {
        collected: summary.snapshot.collected,
        resources: summary.resources,
        resourceGroups: summary.resource_groups,
        subscriptions: summary.subscriptions.length,
        findings: snapshots.at(-1).findings,
      },
      snapshots,
      examples,
      trace: {
        endpoint: start.resource.name,
        group: start.resource.resource_group,
        network: subnet.at(-3),
        subnet: subnet.at(-1),
        target,
      },
      high: { total: high.total, checks: high.checks.length },
      // How much each tool gave back for the questions on the page.
      returned: {
        trace: trace.connections.length,
        findings: high.returned,
        changes: compared.resources_changed.total,
      },
    };
  } finally {
    estate.stop();
  }
}
