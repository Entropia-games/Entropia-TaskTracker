"use client"

import { useState, type ReactNode } from "react"
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CalendarOff,
  ChevronDown,
  Circle,
  CircleCheck,
  CircleDot,
  CircleOff,
  Diamond,
  Eye,
  Minus,
  Pencil,
} from "lucide-react"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { UserDisplayName } from "@/components/ui/display-name"
import {
  useIssues,
  type Issue,
  type IssuePriority,
  type IssueStatus,
  type IssueTeam,
} from "@/lib/issues-context"
import { useDeptMap } from "@/lib/use-dept-map"
import { cn, userAvatarColor } from "@/lib/utils"
import type { Database } from "@/lib/database.types"

type AppUser = Database["public"]["Tables"]["users"]["Row"]

const STATUSES: { value: IssueStatus; label: string; icon: typeof Circle; color: string }[] = [
  { value: "backlog", label: "Backlog", icon: CircleOff, color: "text-muted-foreground/40" },
  { value: "todo", label: "Todo", icon: Circle, color: "text-muted-foreground" },
  { value: "in_progress", label: "In Progress", icon: CircleDot, color: "text-yellow-400" },
  { value: "in_review", label: "In Review", icon: Eye, color: "text-violet-400" },
  { value: "done", label: "Done", icon: CircleCheck, color: "text-green-400" },
]

const PRIORITIES: { value: IssuePriority; label: string; icon: typeof Minus; color: string }[] = [
  { value: "none", label: "None", icon: Minus, color: "text-muted-foreground/30" },
  { value: "low", label: "Low", icon: ArrowDown, color: "text-muted-foreground" },
  { value: "medium", label: "Medium", icon: Minus, color: "text-blue-400" },
  { value: "high", label: "High", icon: ArrowUp, color: "text-orange-400" },
  { value: "urgent", label: "Urgent", icon: AlertCircle, color: "text-red-400" },
]

const TEAMS: { value: IssueTeam; color: string }[] = [
  { value: "3D", color: "text-red-400" },
  { value: "Concept", color: "text-blue-400" },
  { value: "DEV", color: "text-purple-400" },
  { value: "QA", color: "text-white/80" },
  { value: "GD", color: "text-yellow-400" },
  { value: "Sound", color: "text-orange-400" },
  { value: "LD", color: "text-green-400" },
  { value: "CM", color: "text-pink-400" },
]

type Props = {
  users: AppUser[]
  onApply: (changes: Partial<Issue>) => void
}

function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="border-t border-border/40 py-2 first:border-t-0 first:pt-0">
      <div className="mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/50">{label}</div>
      {children}
    </div>
  )
}

function Chip({ icon, children, onClick }: { icon?: ReactNode; children: ReactNode; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="flex items-center gap-1 rounded-md border border-border/40 px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
    >
      {icon}
      {children}
    </button>
  )
}

export function BulkEditMenu({ users, onApply }: Props) {
  const { milestones } = useIssues()
  const deptMap = useDeptMap()
  const [open, setOpen] = useState(false)

  const apply = (changes: Partial<Issue>) => {
    onApply(changes)
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button className="flex items-center gap-1 rounded-md border border-border/40 px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
            <Pencil className="size-3" />
            Edit
            <ChevronDown className="size-3" />
          </button>
        }
      />
      <PopoverContent side="top" align="start" className="max-h-[70vh] w-64 overflow-y-auto p-2">
        <Section label="Status">
          <div className="flex flex-wrap gap-1">
            {STATUSES.map((s) => {
              const Icon = s.icon
              return (
                <Chip key={s.value} icon={<Icon className={cn("size-3.5", s.color)} />} onClick={() => apply({ status: s.value })}>
                  {s.label}
                </Chip>
              )
            })}
          </div>
        </Section>
        <Section label="Priority">
          <div className="flex flex-wrap gap-1">
            {PRIORITIES.map((p) => {
              const Icon = p.icon
              return (
                <Chip key={p.value} icon={<Icon className={cn("size-3.5", p.color)} />} onClick={() => apply({ priority: p.value })}>
                  {p.label}
                </Chip>
              )
            })}
          </div>
        </Section>
        <Section label="Team">
          <div className="flex flex-wrap gap-1">
            <Chip icon={<Circle className="size-3.5 text-muted-foreground/40" />} onClick={() => apply({ team: null })}>No Team</Chip>
            {TEAMS.map((t) => (
              <Chip key={t.value} icon={<Circle className={cn("size-3.5", t.color)} />} onClick={() => apply({ team: t.value })}>
                {t.value}
              </Chip>
            ))}
          </div>
        </Section>
        <Section label="Assignee">
          <div className="max-h-36 overflow-y-auto">
            <button
              onClick={() => apply({ assignee_id: null })}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <span className="flex size-4 items-center justify-center rounded-full bg-muted-foreground/20 text-[9px]">?</span>
              No Assignee
            </button>
            {users.map((u) => (
              <button
                key={u.id}
                onClick={() => apply({ assignee_id: u.id })}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <Avatar className="size-4">
                  <AvatarFallback className={cn(userAvatarColor((u.name ?? u.email)), "text-[9px]")}>
                    {(u.name ?? u.email)[0].toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <UserDisplayName name={u.name} email={u.email} displayName={u.display_name} department={deptMap.get(u.id)} />
              </button>
            ))}
          </div>
        </Section>
        <Section label="Milestone">
          <div className="max-h-36 overflow-y-auto">
            <button
              onClick={() => apply({ milestone_id: null })}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <Diamond className="size-3.5 text-muted-foreground/40" />
              No Milestone
            </button>
            {milestones.map((m) => (
              <button
                key={m.id}
                onClick={() => apply({ milestone_id: m.id })}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <Diamond className="size-3.5 shrink-0 text-red-400/60" />
                <span className="truncate">{m.name}</span>
              </button>
            ))}
          </div>
        </Section>
        <Section label="Due date">
          <Chip icon={<CalendarOff className="size-3.5" />} onClick={() => apply({ due_date: null })}>Clear date</Chip>
        </Section>
      </PopoverContent>
    </Popover>
  )
}
