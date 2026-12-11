import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { generateUniqueBarcode } from "@/lib/barcode";
import { Prisma } from "@prisma/client";
import { z } from "zod";

const stockSchema = z
  .object({
    name: z.string().min(1),
    brandId: z.string().min(1),
    categoryId: z.string().min(1),
    size: z.string().min(1),
    color: z.string().optional().nullable(),
    quantity: z.coerce.number().int().min(0),
    priceIn: z.coerce.number().positive(),
    sellingPrice: z.coerce.number().positive(),
    branchId: z.string().min(1),
    barcode: z.string().regex(/^\d{3,12}$/, "Code must be 3 to 12 digits").optional().nullable(),
  })
  .refine((data) => data.sellingPrice > data.priceIn, {
    path: ["sellingPrice"],
    message: "Sell price must be higher than buy price",
  });

export async function GET(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const role = (session.user as { role?: string }).role;
  const userBranchId = (session.user as { branchId?: string }).branchId;
  const { searchParams } = request.nextUrl;
  const requestedBranchId = searchParams.get("branchId");

  if (role === "SALES" && !userBranchId) {
    return Response.json({ error: "Sales user not assigned to a branch" }, { status: 400 });
  }

  const branchId = role === "SALES" ? userBranchId : requestedBranchId;

  const variants = await prisma.productVariant.findMany({
    where: {
      isActive: true,
      ...(branchId ? { product: { branchId } } : {}),
    },
    include: {
      product: { include: { category: true, brand: true, branch: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const stocks = variants.map((variant) => ({
    id: variant.id,
    productId: variant.productId,
    name: variant.product.name,
    brand: variant.product.brand.name,
    brandId: variant.product.brandId,
    category: variant.product.category.name,
    categoryId: variant.product.categoryId,
    size: variant.size,
    color: variant.color,
    quantity: variant.quantity,
    barcode: variant.barcode,
    ...(role !== "SALES" ? { priceIn: Number(variant.product.priceIn) } : {}),
    sellingPrice: Number(variant.product.sellingPrice),
    branchId: variant.product.branchId,
    branch: variant.product.branch,
    createdAt: variant.createdAt,
    updatedAt: variant.updatedAt,
  }));

  return Response.json(stocks);
}

export async function POST(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const role = (session.user as { role?: string }).role;
  if (role !== "MAIN_ADMIN" && role !== "SUPER_ADMIN") {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await request.json();
  const parsed = stockSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: parsed.error.flatten() }, { status: 400 });

  try {
    const stock = await prisma.$transaction(
      async (tx) => {
        const product = await tx.product.findFirst({
          where: {
            name: parsed.data.name,
            brandId: parsed.data.brandId,
            categoryId: parsed.data.categoryId,
            branchId: parsed.data.branchId,
            priceIn: parsed.data.priceIn,
            sellingPrice: parsed.data.sellingPrice,
          },
        });

        const productRecord =
          product ??
          (await tx.product.create({
            data: {
              name: parsed.data.name,
              brandId: parsed.data.brandId,
              categoryId: parsed.data.categoryId,
              branchId: parsed.data.branchId,
              priceIn: parsed.data.priceIn,
              sellingPrice: parsed.data.sellingPrice,
            },
          }));

        const normalizedColor = parsed.data.color || null;
        const existingInactive = await tx.productVariant.findFirst({
          where: {
            productId: productRecord.id,
            size: parsed.data.size,
            color: normalizedColor,
            isActive: false,
          },
        });

        const variant = existingInactive
          ? await tx.productVariant.update({
              where: { id: existingInactive.id },
              data: {
                isActive: true,
                quantity: parsed.data.quantity,
                ...(parsed.data.barcode ? { barcode: parsed.data.barcode } : {}),
              },
              include: {
                product: { include: { category: true, brand: true, branch: true } },
              },
            })
          : await tx.productVariant.create({
              data: {
                productId: productRecord.id,
                size: parsed.data.size,
                color: normalizedColor,
                quantity: parsed.data.quantity,
                barcode: parsed.data.barcode || (await generateUniqueBarcode(tx)),
              },
              include: {
                product: { include: { category: true, brand: true, branch: true } },
              },
            });

        return {
          id: variant.id,
          productId: variant.productId,
          name: variant.product.name,
          brand: variant.product.brand.name,
          brandId: variant.product.brandId,
          category: variant.product.category.name,
          categoryId: variant.product.categoryId,
          size: variant.size,
          color: variant.color,
          quantity: variant.quantity,
          barcode: variant.barcode,
          priceIn: Number(variant.product.priceIn),
          sellingPrice: Number(variant.product.sellingPrice),
          branchId: variant.product.branchId,
          branch: variant.product.branch,
          createdAt: variant.createdAt,
          updatedAt: variant.updatedAt,
        };
      },
      { maxWait: 10000, timeout: 15000 }
    );

    await logActivity(prisma, {
      action: "STOCK_CREATE",
      entityType: "ProductVariant",
      entityId: stock.id,
      actorId: session.user.id,
      description: `Added stock variant ${stock.brand} ${stock.name} (${stock.size}${stock.color ? `/${stock.color}` : ""})`,
      metadata: {
        branchId: stock.branchId,
        quantity: stock.quantity,
      },
    });

    return Response.json(stock, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return Response.json(
        { error: "A stock variant with this product, size, color, or barcode already exists" },
        { status: 409 }
      );
    }
    return Response.json(
      { error: error instanceof Error ? error.message : "Failed to create stock" },
      { status: 400 }
    );
  }
}
