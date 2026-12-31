"use client";
// The frame around every admin page, the same as the teacher's workspace.
import { ChartColumn, History, School, Users } from "lucide-react";
import type { ReactNode } from "react";
import { WorkspaceShell } from "@/ui/site/workspace-shell";

const CREATE = { label: "New teacher", links: [{ href: "/admin/accounts/new", label: "New teacher" }] };

export function AdminShell({ current, toReview, children }: {
  current?: "overview" | "accounts" | "universities" | "audit";
  /** University names waiting for a decision. */
  toReview: number;
  children: ReactNode;
}) {
  const places = [
    { section: "overview", href: "/admin", label: "Overview", Icon: ChartColumn },
    { section: "accounts", href: "/admin/accounts", label: "Accounts", Icon: Users },
    { section: "universities", href: "/admin/universities", label: "Universities", Icon: School, waiting: toReview },
    { section: "audit", href: "/admin/audit", label: "Audit log", Icon: History },
  ];
  return <WorkspaceShell label="Admin" page="admin" places={places} create={CREATE} current={current} data-admin>{children}</WorkspaceShell>;
}
