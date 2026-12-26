"use client";
// What the teacher navigation shows: the active classrooms and the join requests waiting in each.
// The teacher layout reads it once, for every teacher page.
import { createContext, useContext, type ReactNode } from "react";

export type NavClassroom = { id: string; name: string; pending: number };

const NavClassrooms = createContext<NavClassroom[]>([]);

export function TeacherNavData({ classrooms, children }: { classrooms: NavClassroom[]; children: ReactNode }) {
  return <NavClassrooms value={classrooms}>{children}</NavClassrooms>;
}

export const useNavClassrooms = () => useContext(NavClassrooms);
