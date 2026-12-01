import { and, eq } from "drizzle-orm";
import db from "../../../database";
import {
  integrationLabelImportTable,
  integrationTable,
  labelTable,
} from "../../../database/schema";
import { publishEvent } from "../../../events";
import { activeIntegrationCondition } from "../../active-integration-condition";
import type { IntegrationDatabase } from "../../github/services/integration-task-scope";
import type { GitlabConfig } from "../config";
import { createGitlabClient } from "./gitlab-api";
import { isSystemLabelName } from "./system-labels";

type CatalogLabel = { name: string; color?: string | null };

function hexColor(color: string | null | undefined) {
  return color ? `#${color.replace(/^#/, "")}` : "#6B7280";
}

/**
 * Adds GitLab labels the integration has not imported before to the
 * workspace label list, so they can be picked for any task. Each label is
 * imported once: one deleted in Kaneo is not brought back. Status and
 * priority labels stay out, since they drive task fields.
 */
export async function importGitlabLabels(
  integration: { id: string; projectId: string; workspaceId: string },
  labels: CatalogLabel[],
  database: IntegrationDatabase = db,
): Promise<number> {
  const byName = new Map<string, CatalogLabel>();
  for (const label of labels) {
    const name = label.name?.trim();
    if (name && !isSystemLabelName(name)) byName.set(name, label);
  }
  if (byName.size === 0) return 0;

  const seen = await database
    .insert(integrationLabelImportTable)
    .values(
      [...byName.keys()].map((name) => ({
        integrationId: integration.id,
        name,
      })),
    )
    .onConflictDoNothing()
    .returning({ name: integrationLabelImportTable.name });

  let created = 0;
  for (const { name } of seen) {
    try {
      // The partial unique index on workspace labels keeps an existing one.
      const inserted = await database
        .insert(labelTable)
        .values({
          name,
          color: hexColor(byName.get(name)?.color),
          workspaceId: integration.workspaceId,
          taskId: null,
        })
        .onConflictDoNothing()
        .returning({ id: labelTable.id });
      created += inserted.length;
    } catch (error) {
      // A label being deleted refuses new rows with its name.
      console.warn("Skipping GitLab label for the workspace label list", {
        integrationId: integration.id,
        name,
        error,
      });
    }
  }

  if (created > 0) {
    await publishEvent("project.updated", { projectId: integration.projectId });
  }
  return created;
}

/** Imports new labels of every active GitLab integration's project. */
export async function importAllGitlabLabels(): Promise<{ degraded: boolean }> {
  const integrations = await db.query.integrationTable.findMany({
    where: and(
      eq(integrationTable.type, "gitlab"),
      activeIntegrationCondition(),
    ),
    with: { project: true },
  });

  let degraded = false;
  for (const integration of integrations) {
    try {
      const config = JSON.parse(integration.config) as GitlabConfig;
      if (!config.baseUrl || !config.accessToken || !config.projectPath)
        continue;
      const labels = await createGitlabClient(config).listLabels(
        config.projectPath,
      );
      await importGitlabLabels(
        {
          id: integration.id,
          projectId: integration.projectId,
          workspaceId: integration.project.workspaceId,
        },
        labels,
      );
    } catch (error) {
      degraded = true;
      console.error("Failed to import GitLab labels", {
        integrationId: integration.id,
        error,
      });
    }
  }
  return { degraded };
}
