import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { Prisma } from "@prisma/client";
import { z } from "zod";

const branchSchema = z.object({
  name: z.string().trim().min(1).optional(),
  location: z.string().trim().optional(),
});

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const role = (session.user as { role?: string }).role;
  if (role !== "SUPER_ADMIN") return Response.json({ error: "Forbidden" }, { status: 403 });

  const { id } = await params;
  const body = await request.json();
  const parsed = branchSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: parsed.error.flatten() }, { status: 400 });

  try {
    const branch = await prisma.$transaction(async (tx) => {
      const updated = await tx.branch.update({ where: { id }, data: parsed.data });
      await logActivity(tx, {
        action: "BRANCH_UPDATE",
        entityType: "Branch",
        entityId: updated.id,
        actorId: session.user.id,
        description: `Updated branch ${updated.name}${updated.location ? ` (${updated.location})` : ""}`,
      });
      return updated;
    });
    return Response.json(branch);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      return Response.json({ error: "Branch not found" }, { status: 404 });
    }
    return Response.json({ error: "Failed to update branch" }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const role = (session.user as { role?: string }).role;
  if (role !== "SUPER_ADMIN") return Response.json({ error: "Forbidden" }, { status: 403 });

  const { id } = await params;
  try {
    await prisma.$transaction(async (tx) => {
      const existing = await tx.branch.findUnique({ where: { id } });
      if (!existing) throw new Error("NOT_FOUND");
      await tx.branch.delete({ where: { id } });
      await logActivity(tx, {
        action: "BRANCH_DELETE",
        entityType: "Branch",
        entityId: id,
        actorId: session.user.id,
        description: `Deleted branch ${existing.name}`,
      });
    });
    return Response.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message === "NOT_FOUND") {
      return Response.json({ error: "Branch not found" }, { status: 404 });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      return Response.json(
        { error: "Cannot delete branch with assigned users, stock, sales, or transfers" },
        { status: 409 }
      );
    }
    return Response.json({ error: "Failed to delete branch" }, { status: 500 });
  }
}
