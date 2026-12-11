"use client";

import { useCallback, useEffect, useState } from "react";
import { DataTable } from "@/components/ui/DataTable";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { Input } from "@/components/ui/Input";
import { Building2, Edit2, MapPin, PlusCircle, Trash2 } from "lucide-react";
import toast from "react-hot-toast";

type Branch = { id: string; name: string; location: string | null };

export default function BranchesPage() {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBranchId, setEditingBranchId] = useState<string | null>(null);
  const [branchToDelete, setBranchToDelete] = useState<Branch | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Form state
  const [formData, setFormData] = useState({ name: "", location: "" });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch("/api/branches");
      if (res.ok) setBranches(await res.json());
    } catch {
      toast.error("Failed to load branches");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const res = await fetch("/api/branches");
        if (res.ok && active) setBranches(await res.json());
      } catch {
        if (active) toast.error("Failed to load branches");
      } finally {
        if (active) setIsLoading(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, []);

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingBranchId(null);
    setFormData({ name: "", location: "" });
  };

  const handleEdit = (branch: Branch) => {
    setEditingBranchId(branch.id);
    setFormData({ name: branch.name, location: branch.location ?? "" });
    setIsModalOpen(true);
  };

  const confirmDelete = async () => {
    if (!branchToDelete) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/branches/${branchToDelete.id}`, { method: "DELETE" });
      if (!res.ok) {
        const payload = await res.json().catch(() => null);
        throw new Error(payload?.error || "Failed to delete branch");
      }
      toast.success("Branch deleted successfully");
      setBranchToDelete(null);
      void fetchData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to delete branch");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const isEditing = !!editingBranchId;
      const url = isEditing ? `/api/branches/${editingBranchId}` : "/api/branches";
      const method = isEditing ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      if (!res.ok) {
        const payload = await res.json().catch(() => null);
        throw new Error(payload?.error || "Request failed");
      }
      toast.success(isEditing ? "Branch updated successfully" : "Branch created successfully");
      closeModal();
      void fetchData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to save branch");
    } finally {
      setIsSubmitting(false);
    }
  };

  const columns = [
    { header: "Branch Name", accessorKey: "name" as keyof Branch },
    { header: "Location", cell: (b: Branch) => b.location || "Not specified" },
    {
      header: "Actions",
      cell: (b: Branch) => (
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => handleEdit(b)} title="Edit branch">
            <Edit2 className="h-4 w-4 text-zinc-400" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setBranchToDelete(b)}
            title="Delete branch"
          >
            <Trash2 className="h-4 w-4 text-red-400" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-zinc-200 bg-linear-to-br from-white to-zinc-100 p-5 shadow-sm dark:border-zinc-800 dark:from-zinc-900 dark:to-zinc-950">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-zinc-900 dark:text-white">
              <Building2 className="h-6 w-6 text-indigo-500" />
              Branch Management
            </h1>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              Configure branch locations and keep your structure organized.
            </p>
          </div>
          <Button onClick={() => setIsModalOpen(true)} className="gap-2">
            <PlusCircle className="h-4 w-4" />
            Add Branch
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-xs uppercase tracking-wide text-zinc-500">Total Branches</p>
          <p className="mt-1 text-2xl font-semibold text-zinc-900 dark:text-zinc-100">{branches.length}</p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-xs uppercase tracking-wide text-zinc-500">With Location Data</p>
          <p className="mt-1 text-2xl font-semibold text-zinc-900 dark:text-zinc-100">
            {branches.filter((b) => !!b.location).length}
          </p>
        </div>
      </div>

      {isLoading ? (
        <TableSkeleton />
      ) : (
        <DataTable columns={columns} data={branches} className="rounded-2xl shadow-xs" />
      )}

      <ConfirmModal
        isOpen={!!branchToDelete}
        onClose={() => setBranchToDelete(null)}
        onConfirm={confirmDelete}
        title="Delete Branch"
        description={`Are you sure you want to delete "${branchToDelete?.name ?? ""}"? This action cannot be undone.`}
        isLoading={isDeleting}
      />

      <Modal
        isOpen={isModalOpen}
        onClose={closeModal}
        title={editingBranchId ? "Edit Branch" : "Create New Branch"}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm text-zinc-600 dark:text-zinc-400">Branch Name</label>
            <Input required value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} />
          </div>
          <div>
            <label className="mb-1 flex items-center gap-1 text-sm text-zinc-600 dark:text-zinc-400">
              <MapPin className="h-3.5 w-3.5 text-indigo-500" />
              Location / Address
            </label>
            <Input required value={formData.location} onChange={e => setFormData({ ...formData, location: e.target.value })} />
          </div>

          <div className="mt-6 flex justify-end gap-3">
            <Button variant="ghost" type="button" onClick={closeModal}>Cancel</Button>
            <Button type="submit" isLoading={isSubmitting}>
              {editingBranchId ? "Save Changes" : "Create Branch"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
