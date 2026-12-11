"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { TableSkeleton } from "@/components/ui/Skeleton";
import toast from "react-hot-toast";

type ActivityItem = {
  id: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  description: string;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
  actor?: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    role: string;
  } | null;
};

const ACTION_LABELS: Record<string, string> = {
  STOCK_CREATE: "Stock added",
  STOCK_UPDATE: "Stock updated",
  STOCK_DELETE: "Stock removed",
  SALE_CREATE: "Sale recorded",
  SALE_RETURN: "Sale returned",
  TRANSFER_CREATE: "Stock transferred",
  CATEGORY_CREATE: "Category added",
  CATEGORY_DELETE: "Category removed",
  BRAND_CREATE: "Brand added",
  BRAND_DELETE: "Brand removed",
  USER_CREATE: "User created",
  USER_UPDATE: "User updated",
  USER_DELETE: "User deleted",
  BRANCH_CREATE: "Branch created",
  BRANCH_UPDATE: "Branch updated",
  BRANCH_DELETE: "Branch deleted",
};

const ENTITY_LABELS: Record<string, string> = {
  ProductVariant: "Stock item",
  Sale: "Sale",
  SaleReturn: "Sale return",
  StockTransfer: "Transfer",
  Category: "Category",
  Brand: "Brand",
  User: "User",
  Branch: "Branch",
};

function formatMetadata(metadata?: Record<string, unknown> | null): string[] {
  if (!metadata) return [];
  const entries = Object.entries(metadata);
  return entries.map(([key, value]) => {
    const prettyKey = key
      .replace(/([A-Z])/g, " $1")
      .replace(/^./, (char) => char.toUpperCase());
    return `${prettyKey}: ${String(value)}`;
  });
}

export default function ActivityPage() {
  const [isLoading, setIsLoading] = useState(true);
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedActivity, setSelectedActivity] = useState<ActivityItem | null>(null);
  const requestSeqRef = useRef(0);

  const loadActivity = async (opts?: { from?: string; to?: string; action?: string; q?: string }) => {
    const requestId = ++requestSeqRef.current;
    try {
      const params = new URLSearchParams({ limit: "200" });
      if (opts?.from) {
        params.set("from", new Date(`${opts.from}T00:00:00`).toISOString());
      }
      if (opts?.to) {
        params.set("to", new Date(`${opts.to}T23:59:59.999`).toISOString());
      }
      if (opts?.action) params.set("action", opts.action);
      if (opts?.q) params.set("q", opts.q);

      const res = await fetch(`/api/activity?${params.toString()}`);
      if (!res.ok) throw new Error("Failed");
      const payload = await res.json();
      if (requestId === requestSeqRef.current) {
        setActivities(payload.items ?? []);
      }
    } catch {
      if (requestId === requestSeqRef.current) {
        toast.error("Failed to load activity feed");
      }
    } finally {
      if (requestId === requestSeqRef.current) {
        setIsLoading(false);
      }
    }
  };

  useEffect(() => {
    let active = true;
    const requestId = ++requestSeqRef.current;
    const init = async () => {
      try {
        const res = await fetch("/api/activity?limit=200");
        if (!res.ok) throw new Error("Failed");
        const payload = await res.json();
        if (active && requestId === requestSeqRef.current) {
          setActivities(payload.items ?? []);
        }
      } catch {
        if (active && requestId === requestSeqRef.current) {
          toast.error("Failed to load activity feed");
        }
      } finally {
        if (active && requestId === requestSeqRef.current) {
          setIsLoading(false);
        }
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, []);

  const runFilteredLoad = (next?: { from?: string; to?: string; action?: string; q?: string }) => {
    const from = next?.from !== undefined ? next.from : fromDate;
    const to = next?.to !== undefined ? next.to : toDate;
    const action = next?.action !== undefined ? next.action : actionFilter;
    const q = next?.q !== undefined ? next.q : searchQuery;

    if (from && to && from > to) {
      toast.error("From Date cannot be after To Date");
      return;
    }

    setIsLoading(true);
    void loadActivity({
      from: from || undefined,
      to: to || undefined,
      action: action || undefined,
      q: q.trim() || undefined,
    });
  };

  const handleFromDateChange = (nextFrom: string) => {
    setFromDate(nextFrom);
    runFilteredLoad({ from: nextFrom });
  };

  const handleToDateChange = (nextTo: string) => {
    setToDate(nextTo);
    runFilteredLoad({ to: nextTo });
  };

  const handleActionChange = (nextAction: string) => {
    setActionFilter(nextAction);
    runFilteredLoad({ action: nextAction });
  };

  const clearFilter = () => {
    setFromDate("");
    setToDate("");
    setActionFilter("");
    setSearchQuery("");
    setIsLoading(true);
    void loadActivity();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-white">Platform Activity</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Global audit feed of user actions across stock, sales, transfers, and catalog changes.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          runFilteredLoad();
        }}
        className="rounded-2xl border border-zinc-200/80 bg-white p-4 shadow-xs dark:border-zinc-800 dark:bg-zinc-900"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-end">
          <div className="min-w-48 flex-1">
            <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">Search</label>
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search description or user..."
            />
          </div>
          <div>
            <label htmlFor="activity-action-filter" className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">Action</label>
            <select
              id="activity-action-filter"
              className="flex h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
              value={actionFilter}
              onChange={(e) => handleActionChange(e.target.value)}
            >
              <option value="">All Actions</option>
              {Object.entries(ACTION_LABELS).map(([key, label]) => (
                <option key={key} value={key}>{label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">From Date</label>
            <Input type="date" value={fromDate} onChange={(e) => handleFromDateChange(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">To Date</label>
            <Input type="date" value={toDate} onChange={(e) => handleToDateChange(e.target.value)} />
          </div>
          <div className="flex gap-2">
            <Button type="submit">Apply Filter</Button>
            <Button type="button" variant="secondary" onClick={clearFilter}>Clear</Button>
          </div>
        </div>
      </form>

      <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
        {isLoading ? (
          <TableSkeleton rows={6} />
        ) : activities.length === 0 ? (
          <div className="py-8 text-center text-sm text-zinc-500">No matching activity found.</div>
        ) : (
          <div className="space-y-3">
            {activities.map((activity) => (
              <div key={activity.id} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{activity.description}</p>
                  <span className="text-xs text-zinc-500">{new Date(activity.createdAt).toLocaleString()}</span>
                </div>
                <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                  {ACTION_LABELS[activity.action] ?? "Activity recorded"} • {ENTITY_LABELS[activity.entityType] ?? activity.entityType}
                  {activity.actor ? ` • ${activity.actor.firstName} ${activity.actor.lastName} (${activity.actor.role})` : " • System"}
                </p>
                <div className="mt-2 flex justify-end">
                  <Button size="sm" variant="secondary" onClick={() => setSelectedActivity(activity)}>
                    View Details
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal
        isOpen={!!selectedActivity}
        onClose={() => setSelectedActivity(null)}
        title="Activity Details"
        className="max-w-2xl"
      >
        {selectedActivity && (
          <div className="space-y-3 text-sm text-zinc-700 dark:text-zinc-300">
            <div><span className="font-semibold">Description:</span> {selectedActivity.description}</div>
            <div><span className="font-semibold">Activity type:</span> {ACTION_LABELS[selectedActivity.action] ?? "Activity recorded"}</div>
            <div><span className="font-semibold">Area:</span> {ENTITY_LABELS[selectedActivity.entityType] ?? selectedActivity.entityType}</div>
            <div><span className="font-semibold">Done by:</span> {selectedActivity.actor ? `${selectedActivity.actor.firstName} ${selectedActivity.actor.lastName} (${selectedActivity.actor.role})` : "System"}</div>
            <div><span className="font-semibold">Date & time:</span> {new Date(selectedActivity.createdAt).toLocaleString()}</div>
            <div>
              <span className="font-semibold">What changed:</span>
              {formatMetadata(selectedActivity.metadata).length === 0 ? (
                <p className="mt-1 text-zinc-600 dark:text-zinc-400">No additional details.</p>
              ) : (
                <ul className="mt-1 space-y-1">
                  {formatMetadata(selectedActivity.metadata).map((item) => (
                    <li key={item} className="rounded-md border border-zinc-300 bg-zinc-50 px-2 py-1 text-xs dark:border-zinc-800 dark:bg-zinc-950">
                      {item}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
