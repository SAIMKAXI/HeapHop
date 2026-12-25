"use client";
// How many join requests wait for the teacher. The teacher layout reads the number once, and the
// navigation shows it on every teacher page.
import { createContext, useContext, type ReactNode } from "react";

const Pending = createContext(0);

export function PendingRequests({ count, children }: { count: number; children: ReactNode }) {
  return <Pending value={count}>{children}</Pending>;
}

export const usePendingRequests = () => useContext(Pending);
