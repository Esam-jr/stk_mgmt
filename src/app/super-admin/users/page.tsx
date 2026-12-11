"use client";

import { useCallback, useEffect, useState } from "react";
import { DataTable } from "@/components/ui/DataTable";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { Input } from "@/components/ui/Input";
import { Edit2, Trash2, Users, ShieldCheck, UserPlus } from "lucide-react";
import toast from "react-hot-toast";
import { Branch } from "@prisma/client";

type User = {
  branch: Branch | null;
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: string;
};

export default function UsersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [userToDelete, setUserToDelete] = useState<User | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  
  // Form state
  const [formData, setFormData] = useState({
    firstName: "", lastName: "", email: "", password: "", role: "SALES", branchId: ""
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      const [uRes, bRes] = await Promise.all([
        fetch("/api/users"),
        fetch("/api/branches")
      ]);
      if (uRes.ok) setUsers(await uRes.json());
      if (bRes.ok) setBranches(await bRes.json());
    } catch {
      toast.error("Failed to load data");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const [uRes, bRes] = await Promise.all([
          fetch("/api/users"),
          fetch("/api/branches"),
        ]);
        if (active && uRes.ok) setUsers(await uRes.json());
        if (active && bRes.ok) setBranches(await bRes.json());
      } catch {
        if (active) toast.error("Failed to load data");
      } finally {
        if (active) setIsLoading(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, []);

  const handleEdit = (user: User) => {
    setEditingUserId(user.id);
    setFormData({
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      password: "", // empty means leave unchanged
      role: user.role,
      branchId: user.branch?.id || "" // wait, branch is not guaranteed to have id in type if we don't fetch it, let's fix type
    });
    setIsModalOpen(true);
  };

  const confirmDelete = async () => {
    if (!userToDelete) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/users/${userToDelete.id}`, { method: "DELETE" });
      if (!res.ok) {
        const payload = await res.json().catch(() => null);
        throw new Error(payload?.error || "Failed to delete user");
      }
      toast.success("User deleted successfully");
      setUserToDelete(null);
      fetchData();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to delete user");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const isEditing = !!editingUserId;
      const url = isEditing ? `/api/users/${editingUserId}` : "/api/users";
      const method = isEditing ? "PUT" : "POST";
      
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            ...formData,
            branchId: formData.role === "SALES" ? formData.branchId || undefined : undefined
        }),
      });
      
      if (!res.ok) throw new Error(await res.text());
      toast.success(isEditing ? "User updated successfully" : "User created successfully");
      closeModal();
      fetchData();
    } catch {
      toast.error(editingUserId ? "Failed to update user" : "Failed to create user");
    } finally {
      setIsSubmitting(false);
    }
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingUserId(null);
    setFormData({ firstName: "", lastName: "", email: "", password: "", role: "SALES", branchId: "" });
  };

  const columns = [
    { header: "Name", cell: (u: User) => `${u.firstName} ${u.lastName}` },
    { header: "Email", accessorKey: "email" as keyof User },
    { header: "Role", cell: (u: User) => <span className="rounded bg-zinc-200 px-2 py-1 text-xs text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">{u.role}</span> },
    { header: "Branch", cell: (u: User) => u.branch?.name || "All Branches" },
    {
      header: "Actions",
      cell: (u: User) => (
        <div className="flex gap-2 justify-end">
          <Button variant="ghost" size="sm" onClick={() => handleEdit(u)}>
            <Edit2 className="w-4 h-4 text-zinc-400" />
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setUserToDelete(u)}>
            <Trash2 className="w-4 h-4 text-red-400" />
          </Button>
        </div>
      )
    }
  ];

  const salesCount = users.filter((u) => u.role === "SALES").length;
  const adminCount = users.filter((u) => u.role === "MAIN_ADMIN" || u.role === "SUPER_ADMIN").length;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-zinc-200 bg-linear-to-br from-white to-zinc-100 p-5 shadow-sm dark:border-zinc-800 dark:from-zinc-900 dark:to-zinc-950">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-zinc-900 dark:text-white">
              <Users className="h-6 w-6 text-indigo-500" />
              User Management
            </h1>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              Manage access, roles, and branch assignments for all users.
            </p>
          </div>
          <Button onClick={() => setIsModalOpen(true)} className="gap-2">
            <UserPlus className="h-4 w-4" />
            Add User
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-xs uppercase tracking-wide text-zinc-500">Total Users</p>
          <p className="mt-1 text-2xl font-semibold text-zinc-900 dark:text-zinc-100">{users.length}</p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-xs uppercase tracking-wide text-zinc-500">Admins</p>
          <p className="mt-1 text-2xl font-semibold text-zinc-900 dark:text-zinc-100">{adminCount}</p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-xs uppercase tracking-wide text-zinc-500">Sales Users</p>
          <p className="mt-1 text-2xl font-semibold text-zinc-900 dark:text-zinc-100">{salesCount}</p>
        </div>
      </div>

      {isLoading ? (
        <TableSkeleton />
      ) : (
        <DataTable columns={columns} data={users} className="rounded-2xl shadow-xs" />
      )}

      <ConfirmModal
        isOpen={!!userToDelete}
        onClose={() => setUserToDelete(null)}
        onConfirm={confirmDelete}
        title="Delete User"
        description={`Are you sure you want to delete ${userToDelete?.firstName ?? ""} ${userToDelete?.lastName ?? ""}?`}
        isLoading={isDeleting}
      />

      <Modal isOpen={isModalOpen} onClose={closeModal} title={editingUserId ? "Edit User" : "Create New User"}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="mb-1 block text-sm text-zinc-600 dark:text-zinc-400">First Name</label>
              <Input required value={formData.firstName} onChange={e => setFormData({ ...formData, firstName: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block text-sm text-zinc-600 dark:text-zinc-400">Last Name</label>
              <Input required value={formData.lastName} onChange={e => setFormData({ ...formData, lastName: e.target.value })} />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-sm text-zinc-600 dark:text-zinc-400">Email</label>
            <Input type="email" required value={formData.email} onChange={e => setFormData({ ...formData, email: e.target.value })} />
          </div>
          <div>
            <label className="mb-1 block text-sm text-zinc-600 dark:text-zinc-400">Password {editingUserId && "(Leave empty to keep)"}</label>
            <Input type="password" required={!editingUserId} minLength={6} value={formData.password} onChange={e => setFormData({ ...formData, password: e.target.value })} />
          </div>
          <div>
            <label className="mb-1 block text-sm text-zinc-600 dark:text-zinc-400">Role</label>
            <select 
              className="flex h-10 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
              value={formData.role} 
              onChange={e => setFormData({ ...formData, role: e.target.value })}
            >
              <option value="SALES">Sales</option>
              <option value="MAIN_ADMIN">Main Admin</option>
              <option value="SUPER_ADMIN">Super Admin</option>
            </select>
          </div>
          
          {formData.role === "SALES" && (
            <div>
              <label className="mb-1 block text-sm text-zinc-600 dark:text-zinc-400">Branch Allocation</label>
              <select 
                className="flex h-10 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                value={formData.branchId} 
                onChange={e => setFormData({ ...formData, branchId: e.target.value })}
                required={formData.role === "SALES"}
              >
                <option value="">Select a branch...</option>
                {branches.map(b => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-start gap-2 rounded-md border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
            <ShieldCheck className="mt-0.5 h-4 w-4 text-indigo-500" />
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              Roles define dashboard access. Sales users must be assigned to a branch.
            </p>
          </div>

          <div className="mt-6 flex justify-end gap-3">
            <Button variant="ghost" type="button" onClick={closeModal}>Cancel</Button>
            <Button type="submit" isLoading={isSubmitting}>{editingUserId ? "Save Changes" : "Create User"}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
