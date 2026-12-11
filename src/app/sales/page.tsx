"use client";

import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useSession } from "@/lib/auth-client";
import { Search, ShoppingCart, CreditCard, Banknote, Printer, Building2 } from "lucide-react";
import toast from "react-hot-toast";

type Branch = { id: string; name: string; location?: string | null };
type StockItem = {
  id: string; barcode: string; name: string; brand: string; category: string; size: string; color?: string | null;
  quantity: number; sellingPrice: number;
};
type CartItem = StockItem & { cartQty: number };
type CompletedReceipt = {
  items: CartItem[];
  paymentMethod: "CASH" | "TRANSFER";
  totalAmount: number;
  createdAt: string;
  branchName?: string;
};

export default function PosPage() {
  const { data: session } = useSession();
  const role = (session?.user as { role?: string } | undefined)?.role;
  const isSuperAdmin = role === "SUPER_ADMIN";

  const [branches, setBranches] = useState<Branch[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<StockItem[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "TRANSFER">("CASH");
  const [isSearching, setIsSearching] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [receipt, setReceipt] = useState<CompletedReceipt | null>(null);
  const searchSeqRef = useRef(0);
  const selectedBranchRef = useRef(selectedBranchId);

  useEffect(() => {
    selectedBranchRef.current = selectedBranchId;
  }, [selectedBranchId]);

  useEffect(() => {
    if (!isSuperAdmin) return;
    let active = true;
    const loadBranches = async () => {
      try {
        const res = await fetch("/api/branches");
        if (!res.ok) return;
        const data: Branch[] = await res.json();
        if (active) {
          setBranches(data);
          if (data.length > 0) {
            setSelectedBranchId((prev) => prev || data[0].id);
          }
        }
      } catch {
        if (active) toast.error("Failed to load branches");
      }
    };
    void loadBranches();
    return () => {
      active = false;
    };
  }, [isSuperAdmin]);

  const handleBranchChange = (nextBranchId: string) => {
    if (isProcessing) return;
    searchSeqRef.current += 1;
    selectedBranchRef.current = nextBranchId;
    setSelectedBranchId(nextBranchId);
    setCart([]);
    setSearchResults([]);
    setIsSearching(false);
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (!trimmed) return;
    const branchAtRequest = selectedBranchRef.current;
    if (isSuperAdmin && !branchAtRequest) {
      toast.error("Select a branch first");
      return;
    }

    const requestId = ++searchSeqRef.current;
    setIsSearching(true);
    try {
      const params = new URLSearchParams({ q: trimmed });
      if (isSuperAdmin && branchAtRequest) params.set("branchId", branchAtRequest);
      const res = await fetch(`/api/stock/search?${params.toString()}`);
      if (requestId !== searchSeqRef.current || (isSuperAdmin && branchAtRequest !== selectedBranchRef.current)) {
        return;
      }
      if (res.ok) {
        const results: StockItem[] = await res.json();
        if (requestId !== searchSeqRef.current || (isSuperAdmin && branchAtRequest !== selectedBranchRef.current)) {
          return;
        }
        if (results.length === 1 && results[0].barcode === trimmed && results[0].quantity > 0) {
          addToCart(results[0]);
          setSearchResults([]);
          setSearchQuery("");
        } else {
          setSearchResults(results);
        }
      } else {
        toast.error("Failed to search stock");
      }
    } catch {
      if (requestId === searchSeqRef.current) {
        toast.error("Error occurred while searching");
      }
    } finally {
      if (requestId === searchSeqRef.current) {
        setIsSearching(false);
      }
    }
  };

  const addToCart = (item: StockItem) => {
    if (item.quantity <= 0) {
      toast.error("Item is out of stock!");
      return;
    }
    
    setCart(prev => {
      const existing = prev.find(i => i.id === item.id);
      if (existing) {
        if (existing.cartQty >= item.quantity) {
          toast.error("Cannot add more than available stock");
          return prev;
        }
        return prev.map(i => i.id === item.id ? { ...i, cartQty: i.cartQty + 1 } : i);
      }
      return [...prev, { ...item, cartQty: 1 }];
    });
    toast.success("Added to cart");
  };

  const removeFromCart = (id: string) => {
    setCart(prev => prev.filter(i => i.id !== id));
  };

  const updateCartQty = (id: string, nextQty: number) => {
    setCart((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const safeQty = Number.isNaN(nextQty) ? 1 : Math.max(1, Math.min(nextQty, item.quantity));
        return { ...item, cartQty: safeQty };
      })
    );
  };

  const handleCheckout = async () => {
    if (cart.length === 0) return toast.error("Cart is empty");
    if (isSuperAdmin && !selectedBranchId) return toast.error("Select a branch first");
    setIsProcessing(true);

    try {
      const items = cart.map(item => ({ productVariantId: item.id, quantity: item.cartQty }));
      const res = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items,
          paymentMethod,
          ...(isSuperAdmin ? { branchId: selectedBranchId } : {}),
        }),
      });

      if (!res.ok) {
        const payload = await res.json().catch(() => null);
        throw new Error(payload?.error || "Sale failed");
      }
      const snapshotItems = [...cart];
      const snapshotTotal = snapshotItems.reduce((acc, item) => acc + item.sellingPrice * item.cartQty, 0);
      const selectedBranchName = branches.find((b) => b.id === selectedBranchId)?.name;
      toast.success("Sale completed successfully!");
      setReceipt({
        items: snapshotItems,
        paymentMethod,
        totalAmount: snapshotTotal,
        createdAt: new Date().toLocaleString(),
        branchName: selectedBranchName,
      });
      setCart([]);
      setSearchResults([]);
      setSearchQuery("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to process sale.");
    } finally {
      setIsProcessing(false);
    }
  };

  const totalAmount = cart.reduce((acc, item) => acc + (item.sellingPrice * item.cartQty), 0);
  const totalItems = cart.reduce((acc, item) => acc + item.cartQty, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-white">Point of Sale</h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">Search products, scan barcodes, and checkout quickly.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {isSuperAdmin && (
            <div className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
              <Building2 className="h-4 w-4 text-indigo-500" />
              <select
                aria-label="Selling branch"
                disabled={isProcessing}
                className="bg-transparent text-sm font-medium text-zinc-900 outline-none disabled:cursor-not-allowed disabled:opacity-50 dark:text-zinc-100"
                value={selectedBranchId}
                onChange={(e) => handleBranchChange(e.target.value)}
              >
                {branches.length === 0 && <option value="">No branches</option>}
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id} className="dark:bg-zinc-900">
                    {branch.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-center shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
              <p className="text-xs text-zinc-500">Items</p>
              <p className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">{totalItems}</p>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-center shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
              <p className="text-xs text-zinc-500">Total</p>
              <p className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">${totalAmount.toFixed(2)}</p>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:h-[calc(100vh-12rem)] lg:grid-cols-3 lg:gap-8">
        {/* Search & Results Section */}
        <div className="flex flex-col space-y-4 lg:col-span-2 lg:min-h-0">
          <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs dark:border-zinc-800 dark:bg-zinc-900 sm:p-6">
            <form onSubmit={handleSearch} className="relative flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-3.5 h-5 w-5 text-zinc-500" />
                <Input
                  autoFocus
                  type="text"
                  placeholder="Search by barcode, product, category, brand..."
                  className="h-12 pl-10 text-base"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
              <Button type="submit" size="lg" isLoading={isSearching} className="w-full sm:w-auto">Find Product</Button>
            </form>
          </div>

          <div className="flex-1 overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs dark:border-zinc-800 dark:bg-zinc-900 sm:p-6">
            <h2 className="mb-4 text-lg font-semibold text-zinc-900 dark:text-white">Search Results</h2>
            {searchResults.length === 0 ? (
              <div className="py-12 text-center text-zinc-500">
                <PackageIcon className="mx-auto mb-3 h-12 w-12 opacity-20" />
                <p>Search for a product to begin</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {searchResults.map((item) => (
                  <div key={item.id} className="flex flex-col justify-between rounded-lg border border-zinc-300 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-950">
                    <div>
                      <h3 className="font-medium text-zinc-900 dark:text-white">{item.brand} - {item.name}</h3>
                      <p className="text-sm text-zinc-600 dark:text-zinc-400">Category: {item.category} | Size: {item.size}{item.color ? ` | Color: ${item.color}` : ""}</p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">Barcode: {item.barcode}</p>
                      <div className="mt-2 text-lg font-bold text-indigo-400">${item.sellingPrice.toFixed(2)}</div>
                    </div>
                    <div className="mt-4 flex items-center justify-between">
                      <span
                        className={`text-sm font-medium ${
                          item.quantity > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"
                        }`}
                      >
                        {item.quantity > 0 ? `${item.quantity} available` : "Out of stock"}
                      </span>
                      <Button
                        size="sm"
                        onClick={() => addToCart(item)}
                        disabled={item.quantity === 0}
                        variant="secondary"
                      >
                        Add to Cart
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Cart & Checkout Section */}
        <div className="flex flex-col rounded-xl border border-zinc-300 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="mb-4 flex items-center gap-2 text-xl font-bold text-zinc-900 dark:text-white">
            <ShoppingCart className="h-5 w-5 text-indigo-400" /> Current Sale
          </h2>

          <div className="flex-1 space-y-3 overflow-y-auto pr-2">
            {cart.length === 0 ? (
              <p className="mt-10 text-center text-zinc-500">Cart is empty</p>
            ) : (
              cart.map((item) => (
                <div key={item.id} className="flex items-center justify-between rounded-md border border-zinc-300 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950">
                  <div>
                    <div className="font-medium text-zinc-800 dark:text-zinc-200">{item.brand} {item.name}</div>
                    <div className="text-xs text-zinc-500">Barcode: {item.barcode} | Size: {item.size}{item.color ? ` | Color: ${item.color}` : ""}</div>
                    <div className="text-xs text-zinc-500">Unit Price: ${item.sellingPrice.toFixed(2)} | Available: {item.quantity}</div>
                    <div className="mt-2 flex items-center gap-2">
                      <label className="text-xs text-zinc-600 dark:text-zinc-400">Qty</label>
                      <Input
                        type="number"
                        min={1}
                        max={item.quantity}
                        value={item.cartQty}
                        onChange={(e) => updateCartQty(item.id, Number(e.target.value))}
                        className="h-8 w-20"
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-bold text-zinc-900 dark:text-zinc-100">${(item.sellingPrice * item.cartQty).toFixed(2)}</span>
                    <button onClick={() => removeFromCart(item.id)} className="text-xl leading-none text-red-400 hover:text-red-300">&times;</button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="mt-6 space-y-4 border-t border-zinc-300 pt-6 dark:border-zinc-800">
            <div className="flex justify-between text-lg">
              <span className="text-zinc-600 dark:text-zinc-400">Total</span>
              <span className="text-2xl font-bold text-zinc-900 dark:text-white">${totalAmount.toFixed(2)}</span>
            </div>

            <div className="space-y-2">
              <label className="text-sm text-zinc-600 dark:text-zinc-400">Payment Method</label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  className={`flex items-center justify-center gap-2 rounded-md border py-3 transition-colors ${
                    paymentMethod === "CASH" ? "bg-indigo-600/20 border-indigo-500 text-indigo-600 dark:text-indigo-400 font-medium" : "bg-zinc-100 border-zinc-300 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-950 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800"
                  }`}
                  onClick={() => setPaymentMethod("CASH")}
                >
                  <Banknote className="h-4 w-4" /> Cash
                </button>
                <button
                  type="button"
                  className={`flex items-center justify-center gap-2 rounded-md border py-3 transition-colors ${
                    paymentMethod === "TRANSFER" ? "bg-indigo-600/20 border-indigo-500 text-indigo-600 dark:text-indigo-400 font-medium" : "bg-zinc-100 border-zinc-300 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-950 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800"
                  }`}
                  onClick={() => setPaymentMethod("TRANSFER")}
                >
                  <CreditCard className="h-4 w-4" /> Transfer
                </button>
              </div>
            </div>

            <Button
              className="h-14 w-full text-lg"
              onClick={handleCheckout}
              disabled={cart.length === 0 || isProcessing}
              isLoading={isProcessing}
            >
              Complete Sale
            </Button>
          </div>
        </div>
      </div>

      <Modal isOpen={!!receipt} onClose={() => setReceipt(null)} title="Sale Receipt">
        {receipt && (
          <div className="space-y-4">
            <div className="text-xs text-zinc-500">
              {receipt.branchName && <p>Branch: {receipt.branchName}</p>}
              <p>Date: {receipt.createdAt}</p>
              <p>Payment: {receipt.paymentMethod}</p>
            </div>
            <div className="divide-y divide-zinc-200 border-y border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
              {receipt.items.map((item) => (
                <div key={item.id} className="flex items-center justify-between py-2 text-sm">
                  <div>
                    <p className="font-medium text-zinc-900 dark:text-zinc-100">
                      {item.brand} {item.name} ({item.size}{item.color ? ` / ${item.color}` : ""})
                    </p>
                    <p className="text-xs text-zinc-500">
                      {item.cartQty} × ${item.sellingPrice.toFixed(2)}
                    </p>
                  </div>
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                    ${(item.sellingPrice * item.cartQty).toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between text-base font-bold text-zinc-900 dark:text-white">
              <span>Total Paid</span>
              <span>${receipt.totalAmount.toFixed(2)}</span>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => window.print()}>
                <Printer className="mr-2 h-4 w-4" />
                Print
              </Button>
              <Button onClick={() => setReceipt(null)}>Done</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function PackageIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg {...props} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M16.5 9.4 7.55 4.24"/><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.29 7 12 12 20.71 7"/><line x1="12" x2="12" y1="22" y2="12"/>
    </svg>
  );
}
