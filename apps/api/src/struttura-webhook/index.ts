import { subscribeToEvent } from "../events";

// Structure webhook (vintage-radio-server fork): tells an outside service when
// a workspace or a project is created, renamed, moved, archived,
// unarchived or deleted, so it can mirror the
// change elsewhere (GitLab groups and projects). Off unless both variables are
// set. The secret goes in the X-Kaneo-Struttura header.
const EVENTS = [
  "workspace.created",
  "workspace.updated",
  "project.created",
  "project.renamed",
  "project.moved",
  "project.archived",
  "project.unarchived",
  "project.deleted",
];

export function startStrutturaWebhook(): void {
  const url = process.env.STRUTTURA_WEBHOOK_URL;
  const secret = process.env.STRUTTURA_WEBHOOK_SECRET;
  if (!url || !secret) return;

  for (const type of EVENTS) {
    subscribeToEvent<Record<string, unknown>>(type, async (data) => {
      // Retry for about a minute, so a restart of the receiver loses nothing.
      // Runs in the background: the request that caused the event never waits.
      void deliver(url, secret, type, data);
    });
  }
}

async function deliver(
  url: string,
  secret: string,
  type: string,
  data: Record<string, unknown>,
): Promise<void> {
  const body = JSON.stringify({ type, data });
  for (let attempt = 0; attempt < 7; attempt++) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Kaneo-Struttura": secret,
        },
        body,
        signal: AbortSignal.timeout(10_000),
      });
      if (response.ok) return;
      if (response.status < 500) {
        console.error(`Structure webhook ${type}: HTTP ${response.status}`);
        return;
      }
    } catch (error) {
      if (attempt === 6) {
        console.error(`Structure webhook ${type} failed:`, error);
        return;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** attempt));
  }
  console.error(`Structure webhook ${type}: gave up`);
}
