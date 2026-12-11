import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { Prisma } from "@prisma/client";
import { z } from "zod";

const saleSchema = z.object({
  paymentMethod: z.enum(["CASH", "TRANSFER"]),
  branchId: z.string().min(1).optional(),
  items: z.array(
    z.object({
      productVariantId: z.string().min(1),
      quantity: z.number().int().min(1),
    })
  ).min(1),
});

export async function GET(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = request.nextUrl;
  const branchId = searchParams.get("branchId");
  const role = (session.user as { role?: string }).role;
  const userBranchId = (session.user as { branchId?: string }).branchId;
  const userId = session.user.id;

  // Sales users can only see their own sales records (from their branch).
  const where =
    role === "SALES"
      ? { branchId: userBranchId, soldById: userId }
      : branchId
      ? { branchId }
      : undefined;

  const sales = await prisma.sale.findMany({
    where,
    include: {
      productVariant: {
        include: {
          product: {
            include: { category: true, brand: true },
          },
        },
      },
      soldBy: { select: { id: true, firstName: true, lastName: true } },
      branch: true,
      saleReturns: {
        select: {
          id: true,
          quantity: true,
          createdAt: true,
          refundedBy: { select: { firstName: true, lastName: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return Response.json(sales);
}

export async function POST(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const role = (session.user as { role?: string }).role;
  const userBranchId = (session.user as { branchId?: string }).branchId;

  if (role !== "SALES" && role !== "SUPER_ADMIN") {
    return Response.json({ error: "Only sales users and super admins can make sales" }, { status: 403 });
  }

  const body = await request.json();
  const parsed = saleSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: parsed.error.flatten() }, { status: 400 });

  const { items, paymentMethod, branchId: requestedBranchId } = parsed.data;
  const targetBranchId = role === "SALES" ? userBranchId : requestedBranchId;

  if (!targetBranchId) {
    return Response.json(
      { error: role === "SALES" ? "Sales user not assigned to a branch" : "Select a branch before completing the sale" },
      { status: 400 }
    );
  }

  // Use transaction to ensure stock consistency
  try {
    const { saleRecords, activityEntries } = await prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const records = [];
        const activities: {
          action: string;
          entityType: string;
          entityId: string;
          actorId: string;
          description: string;
          metadata: Prisma.JsonObject;
        }[] = [];

        for (const item of items) {
          const variant = await tx.productVariant.findUnique({
            where: { id: item.productVariantId },
            include: { product: { include: { brand: true } } },
          });
          if (!variant) throw new Error("Variant not found");
          if (!variant.isActive) throw new Error("Variant has been removed from stock");
          if (variant.product.branchId !== targetBranchId) throw new Error("Item is not in the selected branch");

          const updated = await tx.productVariant.updateMany({
            where: {
              id: item.productVariantId,
              isActive: true,
              quantity: { gte: item.quantity },
            },
            data: { quantity: { decrement: item.quantity } },
          });

          if (updated.count === 0) {
            throw new Error(`Insufficient stock for ${variant.product.brand.name} ${variant.product.name} (${variant.size})`);
          }

          const createdSale = await tx.sale.create({
            data: {
              productVariantId: item.productVariantId,
              quantity: item.quantity,
              unitPrice: variant.product.sellingPrice,
              costPrice: variant.product.priceIn,
              paymentMethod,
              soldById: session.user.id,
              branchId: targetBranchId,
            },
            include: {
              productVariant: {
                include: {
                  product: {
                    include: { category: true, brand: true },
                  },
                },
              },
            },
          });

          activities.push({
            action: "SALE_CREATE",
            entityType: "Sale",
            entityId: createdSale.id,
            actorId: session.user.id,
            description: `Recorded sale of ${item.quantity} unit(s) for ${variant.product.name} (${variant.size})`,
            metadata: {
              productVariantId: item.productVariantId,
              quantity: item.quantity,
              branchId: targetBranchId,
              paymentMethod,
            },
          });

          records.push(createdSale);
        }

        return { saleRecords: records, activityEntries: activities };
      },
      { maxWait: 10000, timeout: 15000 }
    );

    if (activityEntries.length > 0) {
      try {
        await prisma.activityLog.createMany({ data: activityEntries });
      } catch (activityError) {
        console.error("Failed to record sale activity:", activityError);
      }
    }

    return Response.json({ sales: saleRecords }, { status: 201 });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Sale failed" }, { status: 400 });
  }
}
