import { headers } from "next/headers";
import { Sidebar } from "@/components/Sidebar";
import { auth } from "@/lib/auth";

export default async function SalesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth.api.getSession({ headers: await headers() });
  const role = ((session?.user as { role?: string } | undefined)?.role) || "SALES";

  return (
    <div className="flex min-h-screen flex-col bg-zinc-50 dark:bg-zinc-950 lg:h-screen lg:flex-row lg:overflow-hidden">
      <Sidebar role={role} />
      <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
        <div className="mx-auto max-w-7xl">
          {children}
        </div>
      </main>
    </div>
  );
}
