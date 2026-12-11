import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { Prisma } from "@prisma/client";
import { hashPassword } from "better-auth/crypto";
import { z } from "zod";

const createUserSchema = z.object({
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  email: z.string().email(),
  password: z.string().min(6),
  role: z.enum(["SUPER_ADMIN", "MAIN_ADMIN", "SALES"]),
  branchId: z.string().optional(),
}).refine((data) => {
  if (data.role === "SALES" && !data.branchId) return false;
  return true;
}, { message: "Branch is required for SALES role", path: ["branchId"] });

const userSelect = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  role: true,
  branchId: true,
  branch: true,
  createdAt: true,
  updatedAt: true,
} as const;

export async function GET(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const role = (session.user as { role?: string }).role;
  if (role !== "SUPER_ADMIN") return Response.json({ error: "Forbidden" }, { status: 403 });

  const users = await prisma.user.findMany({
    select: userSelect,
    orderBy: { createdAt: "desc" },
  });
  return Response.json(users);
}

export async function POST(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const role = (session.user as { role?: string }).role;
  if (role !== "SUPER_ADMIN") return Response.json({ error: "Forbidden" }, { status: 403 });

  const body = await request.json();
  const parsed = createUserSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: parsed.error.flatten() }, { status: 400 });

  const { firstName, lastName, email, password, role: userRole, branchId } = parsed.data;
  const hashedPassword = await hashPassword(password);

  try {
    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          firstName,
          lastName,
          email,
          password: hashedPassword,
          role: userRole,
          branchId: userRole === "SALES" ? branchId : null,
          accounts: {
            create: {
              accountId: email,
              providerId: "credential",
              password: hashedPassword,
            },
          },
        },
        select: userSelect,
      });

      await logActivity(tx, {
        action: "USER_CREATE",
        entityType: "User",
        entityId: created.id,
        actorId: session.user.id,
        description: `Created ${created.role} user ${created.firstName} ${created.lastName} (${created.email})`,
        metadata: { role: created.role, branchId: created.branchId },
      });

      return created;
    });

    return Response.json(user, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return Response.json({ error: "A user with this email already exists" }, { status: 409 });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      return Response.json({ error: "Selected branch does not exist" }, { status: 400 });
    }
    return Response.json({ error: "Failed to create user" }, { status: 500 });
  }
}
