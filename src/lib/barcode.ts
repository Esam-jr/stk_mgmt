import { Prisma } from "@prisma/client";

/**
 * Generates a unique 6-digit numeric barcode for a ProductVariant.
 */
export async function generateUniqueBarcode(tx: Prisma.TransactionClient): Promise<string> {
  for (let attempts = 0; attempts < 50; attempts += 1) {
    const candidate = String(100000 + Math.floor(Math.random() * 900000));
    const exists = await tx.productVariant.findUnique({ where: { barcode: candidate } });
    if (!exists) return candidate;
  }
  throw new Error("Unable to generate unique stock barcode");
}
