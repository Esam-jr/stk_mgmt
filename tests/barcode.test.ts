import test from "node:test";
import assert from "node:assert/strict";
import { Prisma } from "@prisma/client";
import { generateUniqueBarcode } from "../src/lib/barcode";

test("generateUniqueBarcode returns a 6-digit numeric string", async () => {
  const mockTx = {
    productVariant: {
      findUnique: async () => null,
    },
  } as unknown as Prisma.TransactionClient;

  const code = await generateUniqueBarcode(mockTx);
  assert.match(code, /^\d{6}$/);
});

test("generateUniqueBarcode retries on collision and throws after 50 collisions", async () => {
  let calls = 0;
  const mockRetryTx = {
    productVariant: {
      findUnique: async () => {
        calls += 1;
        return calls < 3 ? { id: "existing" } : null;
      },
    },
  } as unknown as Prisma.TransactionClient;

  const code = await generateUniqueBarcode(mockRetryTx);
  assert.equal(calls, 3);
  assert.match(code, /^\d{6}$/);

  const mockFullTx = {
    productVariant: {
      findUnique: async () => ({ id: "existing" }),
    },
  } as unknown as Prisma.TransactionClient;

  await assert.rejects(() => generateUniqueBarcode(mockFullTx), /Unable to generate unique stock barcode/);
});
