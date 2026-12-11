import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";

export async function GET(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const role = (session.user as { role?: string }).role;
  if (role !== "SUPER_ADMIN" && role !== "MAIN_ADMIN") {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  const [
    usersCount,
    branchesCount,
    transfersCount,
    salesCount,
    variants,
    sales,
    recentSales,
    recentTransfers,
    recentActivity,
  ] = await Promise.all([
    role === "SUPER_ADMIN" ? prisma.user.count() : Promise.resolve(0),
    prisma.branch.count(),
    prisma.stockTransfer.count(),
    prisma.sale.count(),
    prisma.productVariant.findMany({
      where: { isActive: true },
      select: {
        quantity: true,
        product: { select: { priceIn: true, sellingPrice: true } },
      },
    }),
    prisma.sale.findMany({
      select: {
        quantity: true,
        unitPrice: true,
        saleReturns: { select: { quantity: true } },
        productVariant: { select: { product: { select: { sellingPrice: true } } } },
      },
    }),
    role === "MAIN_ADMIN"
      ? prisma.sale.findMany({
          take: 5,
          orderBy: { createdAt: "desc" },
          include: {
            productVariant: {
              select: {
                size: true,
                color: true,
                product: { select: { name: true, brand: { select: { name: true } }, sellingPrice: true } },
              },
            },
            soldBy: { select: { firstName: true, lastName: true } },
            branch: { select: { name: true } },
          },
        })
      : Promise.resolve([]),
    role === "MAIN_ADMIN"
      ? prisma.stockTransfer.findMany({
          take: 5,
          orderBy: { createdAt: "desc" },
          include: {
            fromBranch: { select: { name: true } },
            toBranch: { select: { name: true } },
            productVariant: {
              select: {
                size: true,
                color: true,
                product: { select: { name: true, brand: { select: { name: true } } } },
              },
            },
          },
        })
      : Promise.resolve([]),
    role === "SUPER_ADMIN"
      ? prisma.activityLog.findMany({
          take: 8,
          orderBy: { createdAt: "desc" },
          include: {
            actor: {
              select: { firstName: true, lastName: true, role: true },
            },
          },
        })
      : Promise.resolve([]),
  ]);

  const inventoryValue = variants.reduce(
    (acc, item) => acc + item.quantity * Number(item.product.priceIn),
    0
  );
  const potentialRevenue = variants.reduce(
    (acc, item) => acc + item.quantity * Number(item.product.sellingPrice),
    0
  );
  const lowStockCount = variants.filter((item) => item.quantity < 10).length;

  const salesRevenue = sales.reduce((acc, sale) => {
    const returned = sale.saleReturns.reduce((sum, r) => sum + r.quantity, 0);
    const netQty = Math.max(0, sale.quantity - returned);
    const unitPrice =
      Number(sale.unitPrice) > 0
        ? Number(sale.unitPrice)
        : Number(sale.productVariant.product.sellingPrice);
    return acc + netQty * unitPrice;
  }, 0);

  return Response.json({
    usersCount,
    branchesCount,
    transfersCount,
    salesCount,
    salesRevenue,
    stockSummary: {
      totalItems: variants.length,
      inventoryValue,
      potentialRevenue,
      lowStockCount,
    },
    recentSales,
    recentTransfers,
    recentActivity,
  });
}
