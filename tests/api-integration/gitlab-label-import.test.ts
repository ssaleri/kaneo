import { and, eq, isNull } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { importGitlabLabels } from "../../apps/api/src/plugins/gitlab/utils/label-catalog";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

beforeEach(resetTestDatabase);

async function setup() {
  const { workspace } = await createWorkspaceMember({ role: "owner" });
  const { project } = await createProjectFixture({
    workspaceId: workspace.id,
  });
  const [integration] = await db
    .insert(schema.integrationTable)
    .values({ projectId: project.id, type: "gitlab", config: "{}" })
    .returning();
  if (!integration) throw new Error("Failed to seed integration");
  return {
    workspace,
    scope: {
      id: integration.id,
      projectId: project.id,
      workspaceId: workspace.id,
    },
  };
}

async function workspaceLabels(workspaceId: string) {
  const rows = await db
    .select({ name: schema.labelTable.name, color: schema.labelTable.color })
    .from(schema.labelTable)
    .where(
      and(
        eq(schema.labelTable.workspaceId, workspaceId),
        isNull(schema.labelTable.taskId),
      ),
    );
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

describe("GitLab label import", () => {
  it("adds GitLab labels to the workspace labels, without status and priority", async () => {
    const { workspace, scope } = await setup();

    const created = await importGitlabLabels(scope, [
      { name: "app:duo-dj", color: "#336699" },
      { name: "Bug", color: "dc143c" },
      { name: "status:done", color: "#000000" },
      { name: "priority:high", color: "#000000" },
    ]);

    expect(created).toBe(2);
    expect(await workspaceLabels(workspace.id)).toEqual([
      { name: "app:duo-dj", color: "#336699" },
      { name: "Bug", color: "#dc143c" },
    ]);
  });

  it("keeps a workspace label that already exists", async () => {
    const { workspace, scope } = await setup();
    await db.insert(schema.labelTable).values({
      name: "Bug",
      color: "#111111",
      workspaceId: workspace.id,
    });

    await importGitlabLabels(scope, [{ name: "Bug", color: "#dc143c" }]);

    expect(await workspaceLabels(workspace.id)).toEqual([
      { name: "Bug", color: "#111111" },
    ]);
  });

  it("does not bring back a label deleted in Kaneo after its import", async () => {
    const { workspace, scope } = await setup();
    await importGitlabLabels(scope, [{ name: "Bug", color: "#dc143c" }]);
    await db
      .delete(schema.labelTable)
      .where(eq(schema.labelTable.workspaceId, workspace.id));

    const created = await importGitlabLabels(scope, [
      { name: "Bug", color: "#dc143c" },
      { name: "Feature", color: "#00ff00" },
    ]);

    expect(created).toBe(1);
    expect(await workspaceLabels(workspace.id)).toEqual([
      { name: "Feature", color: "#00ff00" },
    ]);
  });
});
