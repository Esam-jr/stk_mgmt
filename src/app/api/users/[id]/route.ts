import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { hashPassword } from "better-auth/crypto";

const updateUserSchema = z.object({
  firstName: z.string().min(1).optional(),
  lastName: z.string().min(1).optional(),
  email: z.string().email().optional(),
  password: z.string().min(6).optional().or(z.literal("")),
  role: z.enum(["SUPER_ADMIN", "MAIN_ADMIN", "SALES"]).optional(),
  branchId: z.string().nullable().optional(),
});

type Context = { params: Promise<{ id: string }> };

export async function PUT(request: NextRequest, context: Context) {
  const { id } = await context.params;
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const role = (session.user as { role?: string }).role;
  if (role !== "SUPER_ADMIN") return Response.json({ error: "Forbidden" }, { status: 403 });

  const body = await request.json();
  const parsed = updateUserSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: parsed.error.flatten() }, { status: 400 });

  const existing = await prisma.user.findUnique({ where: { id } });
  if (!existing) return Response.json({ error: "User not found" }, { status: 404 });

  const { password, ...rest } = parsed.data;
  const nextRole = rest.role ?? existing.role;
  const nextBranchId =
    nextRole === "SALES"
      ? rest.branchId !== undefined
        ? rest.branchId
        : existing.branchId
      : null;

  if (nextRole === "SALES" && !nextBranchId) {
    return Response.json({ error: "Branch is required for SALES role" }, { status: 400 });
  }

  const updateData: Prisma.UserUncheckedUpdateInput = {
    ...rest,
    role: nextRole,
    branchId: nextBranchId,
  };

  let hashedPassword: string | undefined;
  if (password && password.length >= 6) {
    hashedPassword = await hashPassword(password);
    updateData.password = hashedPassword;
  }

  try {
    const user = await prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id },
        data: updateData,
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          role: true,
          branchId: true,
          branch: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      if (hashedPassword || rest.email) {
        const account = await tx.account.findFirst({
          where: { userId: id, providerId: "credential" },
        });
        if (account) {
          await tx.account.update({
            where: { id: account.id },
            data: {
              ...(hashedPassword ? { password: hashedPassword } : {}),
              ...(rest.email ? { accountId: rest.email } : {}),
            },
          });
        }
      }

      if (
        rest.role !== undefined ||
        rest.branchId !== undefined ||
        rest.email !== undefined ||
        hashedPassword !== undefined
      ) {
        await tx.session.deleteMany({ where: { userId: id } });
      }

      await logActivity(tx, {
        action: "USER_UPDATE",
        entityType: "User",
        entityId: updated.id,
        actorId: session.user.id,
        description: `Updated user ${updated.firstName} ${updated.lastName} (${updated.email})`,
        metadata: { role: updated.role, branchId: updated.branchId },
      });

      return updated;
    });

    return Response.json(user);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return Response.json({ error: "A user with this email already exists" }, { status: 409 });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      return Response.json({ error: "Selected branch does not exist" }, { status: 400 });
    }
    return Response.json({ error: "Failed to update user" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, context: Context) {
  const { id } = await context.params;
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const role = (session.user as { role?: string }).role;
  if (role !== "SUPER_ADMIN") return Response.json({ error: "Forbidden" }, { status: 403 });

  if (id === session.user.id) {
    return Response.json({ error: "Cannot delete your own account" }, { status: 400 });
  }

  try {
    await prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({ where: { id } });
      if (!existing) throw new Error("NOT_FOUND");

      await tx.user.delete({ where: { id } });
      await logActivity(tx, {
        action: "USER_DELETE",
        entityType: "User",
        entityId: id,
        actorId: session.user.id,
        description: `Deleted user ${existing.firstName} ${existing.lastName} (${existing.email})`,
      });
    });

    return Response.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message === "NOT_FOUND") {
      return Response.json({ error: "User not found" }, { status: 404 });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      return Response.json(
        { error: "Cannot delete user with existing sales, returns, or transfer records" },
        { status: 409 }
      );
    }
    return Response.json({ error: "Failed to delete user" }, { status: 500 });
  }
}
