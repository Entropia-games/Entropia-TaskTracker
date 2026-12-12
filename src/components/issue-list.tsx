"use client"

import { useState, useEffect, useRef, useMemo } from "react"
import {
  DndContext,
  DragOverlay,
  pointerWithin,
  rectIntersection,
  PointerSensor,
  useSensor,
  useSensors,
  useDroppable,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core"
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { Calendar } from "@/components/ui/calendar"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import {   Circle, ChevronDown, Trash2, X, ArrowUp, ArrowDown, ArrowUpDown, Minus, AlertCircle, CircleDot, CircleCheck, CircleOff, Eye, Layers, GitPullRequest, Diamond, Plus, Link, List, LayoutGrid, Loader2, ShieldOff, Shield, Check, SlidersHorizontal, CalendarIcon } from "lucide-react"
import { CreateIssueModal } from "@/components/create-issue-modal"
import { IssueDetailModal } from "@/components/issue-detail-modal"
import { IssueContextMenu } from "@/components/issue-context-menu"
import { BulkEditMenu } from "@/components/bulk-edit-menu"
import { useIssues, type Issue, type IssueStatus, type IssuePriority, type IssueTeam, type IssueType, type Milestone } from "@/lib/issues-context"
import { TYPE_OPTIONS, issueTypeIcon, issueTypeColor } from "@/lib/issue-types"
import { useAuthGate } from "@/lib/auth-gate-context"
import { getSupabase } from "@/lib/supabase"
import type { Database } from "@/lib/database.types"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { UserDisplayName } from "@/components/ui/display-name"
import { cn, userAvatarColor } from "@/lib/utils"
import { format } from "date-fns"
import { useDeptMap } from "@/lib/use-dept-map"

const statusLabels: Record<IssueStatus, string> = {
  backlog: "Backlog",
  todo: "Todo",
  in_progress: "In Progress",
  in_review: "In Review",
  done: "Done",
}

const statusMeta: Record<IssueStatus, { icon: typeof Circle; color: string }> = {
  backlog: { icon: CircleOff, color: "text-muted-foreground/40" },
  todo: { icon: Circle, color: "text-muted-foreground" },
  in_progress: { icon: CircleDot, color: "text-yellow-400" },
  in_review: { icon: Eye, color: "text-violet-400" },
  done: { icon: CircleCheck, color: "text-green-400" },
}

const statusHeaderBg: Record<IssueStatus, string> = {
  backlog: "bg-muted-foreground/10",
  todo: "bg-slate-400/10",
  in_progress: "bg-yellow-400/15",
  in_review: "bg-violet-400/15",
  done: "bg-green-400/15",
}

const priorityIcons: Record<IssuePriority, typeof Minus> = {
  none:   Minus,
  low:    ArrowDown,
  medium: Minus,
  high:   ArrowUp,
  urgent: AlertCircle,
}

const priorityColors: Record<IssuePriority, string> = {
  none:   "text-muted-foreground/30",
  low:    "text-muted-foreground",
  medium: "text-blue-400",
  high:   "text-orange-400",
  urgent: "text-red-400",
}

const teamColors: Record<string, string> = {
  "3D":     "text-red-400",
  Concept:  "text-blue-400",
  DEV:      "text-purple-400",
  QA:       "text-white/80",
  GD:       "text-yellow-400",
  Sound:    "text-orange-400",
  LD:       "text-green-400",
  CM:       "text-pink-400",
}

const SORT_OPTIONS = [
  { value: "newest", label: "Newest" },
  { value: "oldest", label: "Oldest" },
  { value: "updated", label: "Recently updated" },
  { value: "priority", label: "Priority" },
  { value: "status", label: "Status" },
] as const
type SortBy = (typeof SORT_OPTIONS)[number]["value"]

const priorityRank: Record<IssuePriority, number> = { urgent: 0, high: 1, medium: 2, low: 3, none: 4 }
const statusRank: Record<IssueStatus, number> = { backlog: 0, todo: 1, in_progress: 2, in_review: 3, done: 4 }

function sortIssues(list: Issue[], by: SortBy): Issue[] {
  const arr = [...list]
  arr.sort((a, b) => {
    switch (by) {
      case "newest": return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      case "oldest": return new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      case "updated": return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
      case "priority": return priorityRank[a.priority] - priorityRank[b.priority]
      case "status": return statusRank[a.status] - statusRank[b.status]
    }
  })
  return arr
}

type Props = {
  title: string
  issues: Issue[]
  focusId?: number
  showTypeFilter?: boolean
}

function SortableBoardCard({ issue, children }: { issue: Issue; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: issue.id })
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.3 : undefined,
  }
  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners}>
      {children}
    </div>
  )
}

function BoardColumn({ status, children }: { status: string; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: status })
  return (
    <div ref={setNodeRef} className={cn("flex h-full w-72 shrink-0 flex-col gap-2 rounded-md", isOver && "bg-muted/10")}>
      {children}
    </div>
  )
}

const boardCollisionDetection: CollisionDetection = (args) => {
  const pointerCollisions = pointerWithin(args)
  if (pointerCollisions.length > 0) return pointerCollisions
  return rectIntersection(args)
}

export function IssueList({ title, issues, focusId, showTypeFilter = true }: Props) {
  const { issues: allIssues, deleteIssues, updateIssue, updateIssues, currentProject, milestones: projectMilestones, depsVersion, issueEpics, setIssueEpics } = useIssues()
  const { requireAuth } = useAuthGate()
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
  const [detailIssueId, setDetailIssueId] = useState<number | null>(null)
  const appliedFocusId = useRef<number | null>(null)
  const detailIssue = allIssues.find((i) => i.id === detailIssueId) ?? null
  const [detailParentIssue, setDetailParentIssue] = useState<Issue | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [statusFilter, setStatusFilter] = useState<IssueStatus | null>(null)
  const [priorityFilter, setPriorityFilter] = useState<IssuePriority | null>(null)
  const [teamFilter, setTeamFilter] = useState<IssueTeam | null>(null)
  const [milestoneFilter, setMilestoneFilter] = useState<number | null>(null)
  const [assigneeFilter, setAssigneeFilter] = useState<string | null>(null)
  const [typeFilter, setTypeFilter] = useState<"all" | IssueType>("all")
  const [sortBy, setSortBy] = useState<SortBy>("newest")
  const [openFilter, setOpenFilter] = useState<string | null>(null)
  const [view, setView] = useState<"list" | "board">("list")
  const [viewLoading, setViewLoading] = useState(false)
  const switchView = (next: "list" | "board") => {
    if (next === view) return
    setView(next)
    setViewLoading(true)
    window.setTimeout(() => {
      setViewLoading(false)
    }, 220)
  }
  const [openTeamPopover, setOpenTeamPopover] = useState<number | null>(null)
  const [openMilestonePopover, setOpenMilestonePopover] = useState<number | null>(null)
  const [openAssigneePopover, setOpenAssigneePopover] = useState<number | null>(null)
  const [openLinkPopover, setOpenLinkPopover] = useState<number | null>(null)
  const [linkEpicSearch, setLinkEpicSearch] = useState("")
  const [openPriorityPopover, setOpenPriorityPopover] = useState<number | null>(null)
  const [openDueDatePopover, setOpenDueDatePopover] = useState<number | null>(null)
  const [showDone, setShowDone] = useState(true)
  const [showBlocked, setShowBlocked] = useState(true)
  const [collapsedStatuses, setCollapsedStatuses] = useState<Set<IssueStatus>>(new Set())
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)
  const [users, setUsers] = useState<Database["public"]["Tables"]["users"]["Row"][]>([])
  const [linkedPRMap, setLinkedPRMap] = useState<Map<number, { count: number; firstUrl: string; firstState: string }>>(new Map())
  const rowClickTarget = useRef<number | null>(null)
  const [ctxMenu, setCtxMenu] = useState<{ issue: Issue; x: number; y: number } | null>(null)
  const [blockedIds, setBlockedIds] = useState<Set<number>>(new Set())
  const [blockersByIssue, setBlockersByIssue] = useState<Map<number, number[]>>(new Map())
  const [blockingIds, setBlockingIds] = useState<Set<number>>(new Set())

  // Editing an issue that is part of the selection updates the whole group.
  const applyIssueChange = (id: number, changes: Partial<Issue>) => {
    const ids = selectedIds.has(id) && selectedIds.size > 1 ? Array.from(selectedIds) : [id]
    requireAuth(() => (ids.length > 1 ? updateIssues(ids, changes) : updateIssue(ids[0], changes)))
  }

  // Explicit bulk edit from the selection toolbar (no single issue involved).
  const applyBulkChange = (changes: Partial<Issue>) => {
    if (selectedIds.size === 0) return
    const ids = Array.from(selectedIds)
    requireAuth(() => (ids.length > 1 ? updateIssues(ids, changes) : updateIssue(ids[0], changes)))
  }

  const applyCtxChange = (changes: Partial<Issue>) => {
    if (!ctxMenu) return
    setCtxMenu(null)
    applyIssueChange(ctxMenu.issue.id, changes)
  }

  useEffect(() => {
    getSupabase().from("users").select("*").then(({ data }) => {
      if (data) setUsers(data)
    })
  }, [])

  // Open the issue from ?issue=... only once per focusId. `issues` changes on
  // every edit/comment, so re-running this would yank the user back to the
  // originally linked issue after they navigated to another one in the modal.
  useEffect(() => {
    if (!focusId || appliedFocusId.current === focusId) return
    const found = issues.find((i) => i.id === focusId)
    if (!found) return
    appliedFocusId.current = focusId
    setDetailIssueId(found.id)
  }, [focusId, issues])

  useEffect(() => {
    const ids = issues.map((i) => i.id)
    if (ids.length === 0) return
    getSupabase().from("issue_links").select("issue_id, pr_url, pr_state").in("issue_id", ids).then(({ data }) => {
      if (!data) return
      const map = new Map<number, { count: number; firstUrl: string; firstState: string }>()
      for (const link of data) {
        const existing = map.get(link.issue_id)
        if (existing) {
          existing.count++
        } else {
          map.set(link.issue_id, { count: 1, firstUrl: link.pr_url, firstState: link.pr_state })
        }
      }
      setLinkedPRMap(map)
    })
  }, [issues])

  useEffect(() => {
    const ids = issues.map((i) => i.id)
    if (ids.length === 0) return
    getSupabase().from("issue_dependencies").select("issue_id, blocked_by_id").in("issue_id", ids).then(({ data }) => {
      if (data) {
        setBlockedIds(new Set(data.map((d) => d.issue_id)))
        const map = new Map<number, number[]>()
        for (const d of data) {
          const arr = map.get(d.issue_id)
          if (arr) arr.push(d.blocked_by_id)
          else map.set(d.issue_id, [d.blocked_by_id])
        }
        setBlockersByIssue(map)
      } else {
        setBlockedIds(new Set())
        setBlockersByIssue(new Map())
      }
    })
    getSupabase().from("issue_dependencies").select("blocked_by_id").in("blocked_by_id", ids).then(({ data }) => {
      if (data) setBlockingIds(new Set(data.map((d) => d.blocked_by_id)))
    })
  }, [issues, depsVersion])

  const userMap = new Map(users.map((u) => [u.id, u]))
  const deptMap = useDeptMap()
  const milestoneMap = new Map(projectMilestones.map((m) => [m.id, m]))
  const epics = issues.filter((i) => i.is_epic)

  const filteredIssues = issues.filter((i) => {
    if (statusFilter && i.status !== statusFilter) return false
    if (priorityFilter && i.priority !== priorityFilter) return false
    if (teamFilter && i.team !== teamFilter) return false
    if (milestoneFilter && i.milestone_id !== milestoneFilter) return false
    if (assigneeFilter === "__none__") {
      if (i.assignee_id) return false
    } else if (assigneeFilter && i.assignee_id !== assigneeFilter) {
      return false
    }
    if (typeFilter !== "all" && i.issue_type !== typeFilter) return false
    if (!showBlocked && blockedIds.has(i.id)) return false
    return true
  })

  const sortedIssues = useMemo(() => sortIssues(filteredIssues, sortBy), [filteredIssues, sortBy])

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleDelete = () => {
    if (selectedIds.size === 0) return
    requireAuth(() => setConfirmDelete(true))
  }

  const confirmDeleteAction = () => {
    const ids = Array.from(selectedIds)
    deleteIssues(ids)
    setSelectedIds(new Set())
    setConfirmDelete(false)
  }

  const [activeDragId, setActiveDragId] = useState<number | null>(null)
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
  )
  const activeDragIssue = activeDragId ? allIssues.find((i) => i.id === activeDragId) ?? null : null

  const handleDragStart = (event: DragStartEvent) => {
    setActiveDragId(event.active.id as number)
  }

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveDragId(null)
    const { active, over } = event
    if (!over) return
    const draggedId = active.id as number
    const overId = over.id
    let targetStatus: IssueStatus | null = null
    if (["backlog", "todo", "in_progress", "in_review", "done"].includes(overId as string)) {
      targetStatus = overId as IssueStatus
    } else {
      const overIssue = allIssues.find((i) => i.id === overId)
      if (overIssue) targetStatus = overIssue.status
    }
    if (targetStatus) {
      const draggedIssue = allIssues.find((i) => i.id === draggedId)
      if (draggedIssue && draggedIssue.status !== targetStatus) {
        // Dragging one of several selected issues moves the whole selection.
        const idsToMove = selectedIds.has(draggedId) && selectedIds.size > 1
          ? Array.from(selectedIds).filter((id) => allIssues.find((i) => i.id === id)?.status !== targetStatus)
          : [draggedId]
        requireAuth(() => (idsToMove.length > 1
          ? updateIssues(idsToMove, { status: targetStatus })
          : updateIssue(idsToMove[0], { status: targetStatus })))
      }
    }
  }

  const handleDragCancel = () => {
    setActiveDragId(null)
  }

  const grouped = (["backlog", "todo", "in_progress", "in_review", "done"] as IssueStatus[])
    .filter((s) => showDone || s !== "done")
    .map((status) => ({
      status,
      issues: sortedIssues.filter((i) => i.status === status),
    }))

  const sortControl = (
    <Popover open={openFilter === "sort"} onOpenChange={(o) => setOpenFilter(o ? "sort" : null)}>
      <PopoverTrigger
        render={
          <button className={cn("flex items-center gap-1.5 rounded-md px-2 py-1 text-xs hover:bg-accent", sortBy !== "newest" ? "text-foreground" : "text-muted-foreground")}>
            <ArrowUpDown className="size-3.5" />
            {SORT_OPTIONS.find((o) => o.value === sortBy)?.label}
            <ChevronDown className="size-3" />
          </button>
        }
      />
      <PopoverContent className="w-44 p-1" align="start" onClick={() => setOpenFilter(null)}>
        {SORT_OPTIONS.map((o) => (
          <button key={o.value} className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent", sortBy === o.value ? "text-foreground" : "text-muted-foreground")} onClick={() => setSortBy(o.value)}>
            {o.label}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  )

  const filterControlsBody = (
    <>
      <span className="flex items-center gap-2 text-sm text-muted-foreground">
        Enable Done
        <button
          onClick={() => setShowDone((v) => !v)}
          className={cn(
            "relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-border/30 transition-colors",
            showDone ? "bg-green-500/20 border-green-500/40" : "bg-muted/30",
          )}
        >
          <span className={cn(
            "inline-block size-3.5 rounded-full transition-transform",
            showDone ? "translate-x-[18px] bg-green-400" : "translate-x-[2px] bg-muted-foreground/50",
          )} />
        </button>
      </span>
      <span className="flex items-center gap-2 text-sm text-muted-foreground">
        Enable Blocked
        <button
          onClick={() => setShowBlocked((v) => !v)}
          className={cn(
            "relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-border/30 transition-colors",
            showBlocked ? "bg-red-500/20 border-red-500/40" : "bg-muted/30",
          )}
        >
          <span className={cn(
            "inline-block size-3.5 rounded-full transition-transform",
            showBlocked ? "translate-x-[18px] bg-red-400" : "translate-x-[2px] bg-muted-foreground/50",
          )} />
        </button>
      </span>
      <span className="mx-1 hidden h-4 w-px bg-border md:block" />
      {showTypeFilter && (
      <Popover open={openFilter === "type"} onOpenChange={(o) => setOpenFilter(o ? "type" : null)}>
        <PopoverTrigger
          render={
            <button className={cn("flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm hover:bg-accent", typeFilter !== "all" ? "text-foreground" : "text-muted-foreground")}>
              {typeFilter !== "all" ? (TYPE_OPTIONS.find((o) => o.value === typeFilter)?.label ?? typeFilter) : "All types"}
              <ChevronDown className="size-3" />
            </button>
          }
        />
        <PopoverContent className="w-36 p-1" align="end" onClick={() => setOpenFilter(null)}>
          <button className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent", typeFilter === "all" ? "text-foreground" : "text-muted-foreground")} onClick={() => setTypeFilter("all")}>All</button>
          {TYPE_OPTIONS.map((opt) => {
            const TIcon = opt.icon
            return (
              <button key={opt.value} className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent", typeFilter === opt.value ? "text-foreground" : "text-muted-foreground")} onClick={() => setTypeFilter(opt.value)}>
                <TIcon className={cn("size-3.5", opt.color)} />
                {opt.label}
              </button>
            )
          })}
        </PopoverContent>
      </Popover>
      )}
      <Popover open={openFilter === "status"} onOpenChange={(o) => setOpenFilter(o ? "status" : null)}>
        <PopoverTrigger
          render={
            <button className={cn("flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm hover:bg-accent", statusFilter ? "text-foreground" : "text-muted-foreground")}>
              Status{statusFilter ? `: ${statusLabels[statusFilter]}` : ""}
              <ChevronDown className="size-3" />
            </button>
          }
        />
        <PopoverContent className="w-40 p-1" align="end" onClick={() => setOpenFilter(null)}>
          <button className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-accent" onClick={() => setStatusFilter(null)}>All</button>
          {(["backlog", "todo", "in_progress", "in_review", "done"] as IssueStatus[]).map((s) => {
            const statusIconMap: Record<string, typeof Circle> = { backlog: CircleOff, todo: Circle, in_progress: CircleDot, in_review: Eye, done: CircleCheck }
            const statusColorMap: Record<string, string> = { backlog: "text-muted-foreground/40", todo: "text-muted-foreground", in_progress: "text-yellow-400", in_review: "text-violet-400", done: "text-green-400" }
            const SIcon = statusIconMap[s]
            return (
              <button key={s} className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent", statusFilter === s ? "text-foreground" : "text-muted-foreground")} onClick={() => setStatusFilter(s)}>
                <SIcon className={cn("size-3.5", statusColorMap[s])} />
                {statusLabels[s]}
              </button>
            )
          })}
        </PopoverContent>
      </Popover>
      <Popover open={openFilter === "priority"} onOpenChange={(o) => setOpenFilter(o ? "priority" : null)}>
        <PopoverTrigger
          render={
            <button className={cn("flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm hover:bg-accent", priorityFilter ? "text-foreground" : "text-muted-foreground")}>
              Priority{priorityFilter ? `: ${priorityFilter}` : ""}
              <ChevronDown className="size-3" />
            </button>
          }
        />
        <PopoverContent className="w-40 p-1" align="end" onClick={() => setOpenFilter(null)}>
          <button className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-accent" onClick={() => setPriorityFilter(null)}>All</button>
          {(["none", "low", "medium", "high", "urgent"] as IssuePriority[]).map((p) => {
            const PIcon = priorityIcons[p]
            return (
              <button key={p} className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent", priorityFilter === p ? "text-foreground" : "text-muted-foreground")} onClick={() => setPriorityFilter(p)}>
                <PIcon className={cn("size-3.5", priorityColors[p])} />
                {p}
              </button>
            )
          })}
        </PopoverContent>
      </Popover>
      <Popover open={openFilter === "team"} onOpenChange={(o) => setOpenFilter(o ? "team" : null)}>
        <PopoverTrigger
          render={
            <button className={cn("flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm hover:bg-accent", teamFilter ? "text-foreground" : "text-muted-foreground")}>
              Team{teamFilter ? `: ${teamFilter}` : ""}
              <ChevronDown className="size-3" />
            </button>
          }
        />
        <PopoverContent className="w-32 p-1" align="end" onClick={() => setOpenFilter(null)}>
          <button className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-accent" onClick={() => setTeamFilter(null)}>All</button>
          {(["3D", "Concept", "DEV", "QA", "GD", "Sound", "LD", "CM"] as IssueTeam[]).map((t) => (
            <button key={t} className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent", teamFilter === t ? "text-foreground" : "text-muted-foreground")} onClick={() => setTeamFilter(t)}>
              <Circle className={cn("size-3 fill-current", teamColors[t])} />
              {t}
            </button>
          ))}
        </PopoverContent>
      </Popover>
      {projectMilestones.length > 0 && (
        <Popover open={openFilter === "milestone"} onOpenChange={(o) => setOpenFilter(o ? "milestone" : null)}>
          <PopoverTrigger
            render={
              <button className={cn("flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm hover:bg-accent", milestoneFilter ? "text-foreground" : "text-muted-foreground")}>
                <Diamond className={cn("size-3", milestoneFilter ? "text-red-400/60" : "text-muted-foreground/40")} />
                Milestone{milestoneFilter ? `: ${projectMilestones.find((m) => m.id === milestoneFilter)?.name}` : ""}
                <ChevronDown className="size-3" />
              </button>
            }
          />
          <PopoverContent className="w-48 p-1" align="end" onClick={() => setOpenFilter(null)}>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-accent" onClick={() => setMilestoneFilter(null)}>All</button>
            {projectMilestones.map((m) => (
              <button key={m.id} className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent", milestoneFilter === m.id ? "text-foreground" : "text-muted-foreground")} onClick={() => setMilestoneFilter(m.id)}>
                <Diamond className="size-3 text-red-400/60 shrink-0" />
                {m.name}
              </button>
            ))}
          </PopoverContent>
        </Popover>
      )}
      <Popover open={openFilter === "assignee"} onOpenChange={(o) => setOpenFilter(o ? "assignee" : null)}>
        <PopoverTrigger
          render={
            <button className={cn("flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm hover:bg-accent", assigneeFilter ? "text-foreground" : "text-muted-foreground")}>
              {assigneeFilter === "__none__"
                ? "Unassigned"
                : assigneeFilter
                  ? <><UserDisplayName name={users.find((u) => u.id === assigneeFilter)?.name} email={users.find((u) => u.id === assigneeFilter)?.email ?? ""} displayName={users.find((u) => u.id === assigneeFilter)?.display_name} department={deptMap.get(assigneeFilter ?? "")} /></>
                  : "Assignee"}
              <ChevronDown className="size-3" />
            </button>
          }
        />
        <PopoverContent className="w-48 p-1" align="end" onClick={() => setOpenFilter(null)}>
          <button className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-accent" onClick={() => setAssigneeFilter(null)}>All</button>
          <button className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-accent" onClick={() => setAssigneeFilter("__none__")}>
            <span className="flex size-4 items-center justify-center rounded-full bg-muted-foreground/20 text-[9px]">?</span>
            Unassigned
          </button>
          {users.map((u) => (
            <button key={u.id} className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent", assigneeFilter === u.id ? "text-foreground" : "text-muted-foreground")} onClick={() => setAssigneeFilter(u.id)}>
              <Avatar className="size-4">
                <AvatarFallback className={cn(userAvatarColor((u.name ?? u.email)), "text-[9px]")}>{(u.name ?? u.email)[0].toUpperCase()}</AvatarFallback>
              </Avatar>
              <UserDisplayName name={u.name} email={u.email} displayName={u.display_name} department={deptMap.get(u.id)} />
            </button>
          ))}
        </PopoverContent>
      </Popover>
      <div className="flex items-center rounded-md border border-border/30 p-0.5">
        <button onClick={() => switchView("list")} className={cn("flex items-center gap-1 rounded px-2 py-1 text-xs transition-colors", view === "list" ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground")}>
          <List className="size-3.5" />
          List
        </button>
        <button onClick={() => switchView("board")} className={cn("flex items-center gap-1 rounded px-2 py-1 text-xs transition-colors", view === "board" ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground")}>
          <LayoutGrid className="size-3.5" />
          Board
        </button>
      </div>
    </>
  )

  const mobileFilterControls = (
    <div className="flex flex-col gap-3">
      {sortControl}
      {filterControlsBody}
    </div>
  )

  return (
    <div className="relative flex flex-1 flex-col">
      <div className="sticky top-0 z-30 border-b border-border/50 bg-background px-4 py-3 md:px-6">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2 md:gap-3">
            <h1 className="truncate text-sm font-medium">{title}</h1>
            <Badge variant="secondary" className="rounded-sm text-[11px] font-normal">
              {filteredIssues.length}
            </Badge>
            <div className="hidden md:block">{sortControl}</div>
          </div>
          <div className="flex items-center gap-2">
            <div className="hidden md:flex md:flex-wrap md:items-center md:gap-2 md:flex-nowrap">
              {filterControlsBody}
              <span className="mx-1 hidden h-4 w-px bg-border md:block" />
            </div>
            <CreateIssueModal />
            <Button variant="outline" size="sm" className="h-8 gap-1.5 px-2.5 text-xs md:hidden" onClick={() => setMobileFiltersOpen(true)}>
              <SlidersHorizontal className="size-3.5" />
              Filters
            </Button>
          </div>
        </div>
        <Sheet open={mobileFiltersOpen} onOpenChange={setMobileFiltersOpen}>
          <SheetContent side="right" className="w-[85vw] max-w-sm overflow-y-auto p-0 md:hidden">
            <SheetHeader className="border-b border-border/50 px-4 py-3">
              <SheetTitle>Filters &amp; View</SheetTitle>
            </SheetHeader>
            <div className="flex flex-col gap-3 p-4">
              {mobileFilterControls}
            </div>
          </SheetContent>
        </Sheet>
      </div>
      {view === "board" ? (
        <DndContext sensors={sensors} collisionDetection={boardCollisionDetection} onDragStart={handleDragStart} onDragEnd={handleDragEnd} onDragCancel={handleDragCancel}>
          <div className="flex-1 overflow-auto flex gap-4 p-4 md:p-6">
            {(["backlog", "todo", "in_progress", "in_review", "done"] as IssueStatus[])
              .filter((s) => showDone || s !== "done")
              .map((status) => {
                const columnIssues = sortedIssues.filter((i) => i.status === status)
                return (
                  <BoardColumn key={status} status={status}>
                    <div className={cn("flex items-center gap-2 rounded-md px-2 py-1 group/header", statusHeaderBg[status])}>
                      <span className={cn("text-sm font-medium uppercase tracking-wider", statusMeta[status].color)}>{statusLabels[status]}</span>
                      <span className="text-xs text-muted-foreground/50">{columnIssues.length}</span>
                      <button
                        onClick={(e) => { e.stopPropagation(); setCollapsedStatuses((prev) => { const next = new Set(prev); if (next.has(status)) next.delete(status); else next.add(status); return next }) }}
                        className="ml-auto mr-5 rounded p-0.5 text-muted-foreground/30 hover:text-muted-foreground transition-colors"
                      >
                        <ChevronDown className={cn("size-3.5 transition-transform", collapsedStatuses.has(status) ? "-rotate-90" : "")} />
                      </button>
                    </div>
                    <SortableContext items={columnIssues.map((i) => i.id)} strategy={verticalListSortingStrategy}>
                      {!collapsedStatuses.has(status) && columnIssues.length === 0 && (
                        <div className="flex min-h-24 flex-1 items-center justify-center rounded-md border border-dashed border-border/30 p-4">
                          <span className="text-xs text-muted-foreground/30">Drop here</span>
                        </div>
                      )}
                      {!collapsedStatuses.has(status) && columnIssues.map((issue) => (
                        <SortableBoardCard key={issue.id} issue={issue}>
                          <div
                            className={cn(
                              "group relative flex flex-col gap-2 cursor-pointer rounded-md border border-border/60 bg-muted/40 p-2.5 transition-colors hover:border-border hover:bg-muted/60",
                              selectedIds.has(issue.id) && "border-border bg-muted/70",
                            )}
                            onClick={(e) => { if (openTeamPopover === issue.id || openMilestonePopover === issue.id || openAssigneePopover === issue.id || openLinkPopover === issue.id || openPriorityPopover === issue.id || openDueDatePopover === issue.id) return; if ((e.target as HTMLElement).closest("[data-pr-link], [data-team-btn], [data-milestone-btn], [data-assignee-btn], [data-link-btn], [data-priority-btn], [data-due-btn]")) return; requireAuth(() => setDetailIssueId(issue.id)) }}
                            onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); setCtxMenu({ issue, x: e.clientX, y: e.clientY }) }}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-1.5 text-sm font-mono text-muted-foreground/60">
                                {issue.issue_type && issue.issue_type !== "task" && (() => {
                                  const TypeIcon = issueTypeIcon(issue.issue_type)
                                  return <TypeIcon className={cn("size-3.5 shrink-0", issueTypeColor(issue.issue_type))} />
                                })()}
                                <span className="truncate">{currentProject?.code ?? "?"}-{issue.display_id}</span>
                              </div>
                              <div onClick={(e) => e.stopPropagation()}>
                                <Checkbox
                                  checked={selectedIds.has(issue.id)}
                                  onCheckedChange={() => toggleSelect(issue.id)}
                                  className={`size-4 ${selectedIds.has(issue.id) ? "opacity-100" : "opacity-100 md:opacity-0 md:group-hover:opacity-100"}`}
                                />
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              {(() => { const S = statusMeta[issue.status]; const SIcon = S.icon; return <SIcon className={cn("size-3.5 shrink-0", S.color)} /> })()}
                              <span className="min-w-0 flex-1 truncate text-sm">{issue.title}</span>
                              <Popover open={openDueDatePopover === issue.id} onOpenChange={(v) => setOpenDueDatePopover(v ? issue.id : null)}>
                                <PopoverTrigger
                                  render={
                                    <button
                                      data-due-btn
                                      onClick={(e) => e.stopPropagation()}
                                      className={cn(
                                        "flex h-7 w-[4.75rem] shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded px-0.5 text-xs transition-colors hover:bg-accent",
                                        issue.due_date ? "text-muted-foreground/60" : "text-transparent"
                                      )}
                                    >
                                      <CalendarIcon className={cn("size-3 shrink-0", !issue.due_date && "text-muted-foreground/0 group-hover:text-muted-foreground/30")} />
                                      <span className="whitespace-nowrap">{issue.due_date ? format(new Date(issue.due_date), "MMM d") : ""}</span>
                                    </button>
                                  }
                                />
                                <PopoverContent className="w-auto p-0" align="start" onClick={(e) => e.stopPropagation()}>
                                  <Calendar
                                    mode="single"
                                    selected={issue.due_date ? new Date(issue.due_date) : undefined}
                                    onSelect={(date) => {
                                      applyIssueChange(issue.id, { due_date: date ? format(date, "yyyy-MM-dd") : null })
                                      setOpenDueDatePopover(null)
                                    }}
                                  />
                                  {issue.due_date && (
                                    <div className="border-t border-border/50 p-1">
                                      <button
                                        className="flex w-full items-center justify-center rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent"
                                        onClick={(e) => { e.stopPropagation(); applyIssueChange(issue.id, { due_date: null }); setOpenDueDatePopover(null) }}
                                      >
                                        Clear date
                                      </button>
                                    </div>
                                  )}
                                </PopoverContent>
                              </Popover>
                              <span className="flex w-4 shrink-0 items-center justify-center">
                                {blockedIds.has(issue.id) && (() => {
                                  const blockerIds = blockersByIssue.get(issue.id) ?? []
                                  const allBlockersDone = blockerIds.length > 0 && blockerIds.every((id) => allIssues.find((i) => i.id === id)?.status === "done")
                                  return <ShieldOff className={cn("size-3 shrink-0", allBlockersDone ? "text-green-400" : "text-red-400")} />
                                })()}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 overflow-x-auto pb-0.5 [scrollbar-width:thin]">
                              <Popover open={openPriorityPopover === issue.id} onOpenChange={(v) => setOpenPriorityPopover(v ? issue.id : null)}>
                                <PopoverTrigger
                                  render={
                                    <button
                                      data-priority-btn
                                      onClick={(e) => e.stopPropagation()}
                                      className="flex size-4 shrink-0 items-center justify-center rounded hover:bg-accent"
                                    >
                                      {(() => {
                                        const PIcon = priorityIcons[issue.priority]
                                        return <PIcon className={`size-4 shrink-0 ${priorityColors[issue.priority]}`} />
                                      })()}
                                    </button>
                                  }
                                />
                                <PopoverContent className="w-36 p-1" align="start">
                                  {(["none", "low", "medium", "high", "urgent"] as IssuePriority[]).map((p) => {
                                    const PIcon = priorityIcons[p]
                                    return (
                                      <button
                                        key={p}
                                        className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-accent", issue.priority === p ? "text-foreground" : "text-muted-foreground")}
                                        onClick={(e) => { e.stopPropagation(); applyIssueChange(issue.id, { priority: p }); setOpenPriorityPopover(null) }}
                                      >
                                        <PIcon className={cn("size-3.5", priorityColors[p])} />
                                        <span className="capitalize">{p}</span>
                                      </button>
                                    )
                                  })}
                                </PopoverContent>
                              </Popover>
                              <span className="flex w-5 shrink-0 items-center justify-center">{linkedPRMap.has(issue.id) && (() => {
                                const pr = linkedPRMap.get(issue.id)!
                                const isMerged = pr.firstState === "merged"
                                const isClosed = pr.firstState === "closed"
                                return (
                                  <a data-pr-link
                                    href={pr.firstUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className={cn(
                                      "flex shrink-0 items-center gap-0.5 transition-colors",
                                      isMerged ? "text-purple-400/70 hover:text-purple-400" :
                                      isClosed ? "text-red-400/70 hover:text-red-400" :
                                      "text-green-400/70 hover:text-green-400",
                                    )}
                                  >
                                    <GitPullRequest className="size-4" />
                                    {pr.count > 1 && <span className="text-sm font-medium">{pr.count}</span>}
                                  </a>
                                )
                              })()}                  </span>
              {!issue.is_epic && (
                <Popover open={openLinkPopover === issue.id} onOpenChange={(v) => { setOpenLinkPopover(v ? issue.id : null); setLinkEpicSearch("") }}>
                  <div className="relative">
                    <PopoverTrigger
                      render={
                        <button
                          data-link-btn
                          onClick={(e) => e.stopPropagation()}
                          className={cn("peer flex size-7 shrink-0 items-center justify-center rounded border border-transparent transition-colors hover:border-border/30 hover:bg-accent", (issueEpics[issue.id]?.length ?? 0) > 0 ? "text-purple-400" : "text-muted-foreground/30 md:text-transparent md:group-hover:text-muted-foreground/50")}
                        >
                          <Link className="size-3.5" />
                        </button>
                      }
                    />
                    {(() => {
                      const currentEpicIds = issueEpics[issue.id] ?? (issue.parent_epic_id ? [issue.parent_epic_id] : [])
                      if (currentEpicIds.length === 0) return null
                      return (
                        <div className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden peer-hover:block z-50 rounded-md bg-zinc-800 px-3 py-1.5 text-xs text-muted-foreground border border-border/60 shadow-md">
                          {currentEpicIds.map((eid) => {
                            const epic = epics.find((e) => e.id === eid)
                            return epic ? (
                              <div key={eid} className="flex items-center gap-1.5 whitespace-nowrap">
                                <Layers className="size-3 shrink-0" />
                                <span>{epic.title}</span>
                              </div>
                            ) : null
                          })}
                        </div>
                      )
                    })()}
                  </div>
                  <PopoverContent className="w-56 p-1 max-h-60 overflow-y-auto" align="end">
                    {(() => {
                      const currentEpicIds = issueEpics[issue.id] ?? (issue.parent_epic_id ? [issue.parent_epic_id] : [])
                      const q = linkEpicSearch.trim().toLowerCase()
                      const filteredEpics = epics.filter((e) => !q || e.title.toLowerCase().includes(q))
                      return (
                        <>
                          <input
                            placeholder="Search epics..."
                            value={linkEpicSearch}
                            onChange={(e) => setLinkEpicSearch(e.target.value)}
                            onClick={(e) => e.stopPropagation()}
                            className="w-full rounded border border-border/50 bg-transparent px-2 py-1 text-xs text-muted-foreground outline-none mb-1 placeholder:text-muted-foreground/30"
                          />
                          {currentEpicIds.length > 0 && (
                            <button
                              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent"
                              onClick={(e) => { e.stopPropagation(); requireAuth(() => setIssueEpics(issue.id, [])); setOpenLinkPopover(null) }}
                            >
                              <Circle className="size-3 text-muted-foreground/40" />
                              Remove from all epics
                            </button>
                          )}
                          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/50">Select epics</div>
                          {filteredEpics.map((epic) => {
                            const checked = currentEpicIds.includes(epic.id)
                            return (
                              <label
                                key={epic.id}
                                className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-accent cursor-pointer", checked ? "text-purple-400" : "text-muted-foreground")}
                              >
                                <span
                                  role="checkbox"
                                  aria-checked={checked}
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    const next = checked
                                      ? currentEpicIds.filter((id) => id !== epic.id)
                                      : [...currentEpicIds, epic.id]
                                    requireAuth(() => setIssueEpics(issue.id, next))
                                  }}
                                  className={cn(
                                    "flex size-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors cursor-pointer",
                                    checked ? "border-primary bg-primary text-primary-foreground" : "border-input"
                                  )}
                                >
                                  {checked && <Check className="size-3" />}
                                </span>
                                <Layers className="size-3.5 shrink-0 text-purple-400" />
                                <span className="truncate">{epic.title}</span>
                              </label>
                            )
                          })}
                          {epics.length === 0 ? (
                            <span className="block px-2 py-1.5 text-xs text-muted-foreground/50">No epics yet</span>
                          ) : filteredEpics.length === 0 ? (
                            <span className="block px-2 py-1.5 text-xs text-muted-foreground/50">No matches</span>
                          ) : null}
                        </>
                      )
                    })()}
                  </PopoverContent>
                </Popover>
              )}
                              <Popover open={openTeamPopover === issue.id} onOpenChange={(v) => setOpenTeamPopover(v ? issue.id : null)}>
                                <PopoverTrigger
                                  render={
                                    <button
                                      data-team-btn
                                      onClick={(e) => e.stopPropagation()}
                                      className={cn("flex w-16 shrink-0 items-center justify-center rounded border px-1 py-0.5 text-sm font-medium transition-colors hover:bg-accent", issue.team ? (cn("border-border/30", teamColors[issue.team] ?? "text-muted-foreground/70")) : "border-dashed border-transparent group-hover:border-border/30 text-transparent group-hover:text-muted-foreground/40 hover:border-border/60 hover:text-muted-foreground/70")}
                                    >
                                      {issue.team ?? <><Plus className="size-3 mr-0.5" />Team</>}
                                    </button>
                                  }
                                />
                                <PopoverContent className="w-32 p-1" align="start">
                                  <button
                                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-accent"
                                      onClick={(e) => { e.stopPropagation(); applyIssueChange(issue.id, { team: null }); setOpenTeamPopover(null) }}
                                  >
                                    <Circle className="size-3 text-muted-foreground/40" />
                                    No Team
                                  </button>
                                  {(["3D", "Concept", "DEV", "QA", "GD", "Sound", "LD", "CM"] as IssueTeam[]).map((t) => (
                                    <button
                                      key={t}
                                      className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent", issue.team === t ? "text-foreground" : "text-muted-foreground")}
                                      onClick={(e) => { e.stopPropagation(); applyIssueChange(issue.id, { team: t }); setOpenTeamPopover(null) }}
                                    >
                                      <Circle className={cn("size-3", teamColors[t])} />
                                      {t}
                                    </button>
                                  ))}
                                </PopoverContent>
                              </Popover>
                              <Popover open={openMilestonePopover === issue.id} onOpenChange={(v) => setOpenMilestonePopover(v ? issue.id : null)}>
                                <PopoverTrigger
                                  render={
                                    <button
                                      data-milestone-btn
                                      onClick={(e) => e.stopPropagation()}
                                      className={cn("flex w-28 shrink-0 items-center gap-1 rounded border px-1 py-0.5 text-sm font-medium transition-colors hover:bg-accent", issue.milestone_id ? (cn("border-border/30 text-red-400/60 [&_svg]:text-red-400/60")) : "border-dashed border-transparent group-hover:border-border/30 text-transparent group-hover:text-muted-foreground/40 hover:border-border/60 hover:text-muted-foreground/70")}
                                    >
                                      {issue.milestone_id && milestoneMap.has(issue.milestone_id) ? (
                                        <><Diamond className="size-3.5 shrink-0" /><span className="truncate">{milestoneMap.get(issue.milestone_id)!.name}</span></>
                                      ) : (
                                        <><Plus className="size-3 mr-0.5 shrink-0" />Milestone</>
                                      )}
                                    </button>
                                  }
                                />
                                <PopoverContent className="w-40 p-1" align="start">
                                  <button
                                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-accent"
                                      onClick={(e) => { e.stopPropagation(); applyIssueChange(issue.id, { milestone_id: null }); setOpenMilestonePopover(null) }}
                                  >
                                    <Diamond className="size-3 text-muted-foreground/40" />
                                    No Milestone
                                  </button>
                                  {projectMilestones.map((m) => (
                                    <button
                                      key={m.id}
                                      className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent", issue.milestone_id === m.id ? "text-foreground" : "text-muted-foreground")}
                                      onClick={(e) => { e.stopPropagation(); applyIssueChange(issue.id, { milestone_id: m.id }); setOpenMilestonePopover(null) }}
                                    >
                                      <Diamond className="size-3 text-red-400/60 shrink-0" />
                                      {m.name}
                                    </button>
                                  ))}
                                </PopoverContent>
                              </Popover>
                              <Popover open={openAssigneePopover === issue.id} onOpenChange={(v) => setOpenAssigneePopover(v ? issue.id : null)}>
                                <PopoverTrigger
                                  render={
                                    <button
                                      data-assignee-btn
                                      onClick={(e) => e.stopPropagation()}
                                      className={cn("flex w-36 shrink-0 items-center justify-end gap-1.5 rounded border px-1 py-0.5 text-sm font-medium transition-colors hover:bg-accent", issue.assignee_id && userMap.has(issue.assignee_id) ? "border-border/30" : "border-dashed border-transparent group-hover:border-border/30 text-transparent group-hover:text-muted-foreground/40 hover:border-border/60 hover:text-muted-foreground/70")}
                                    >
                                      {issue.assignee_id && userMap.has(issue.assignee_id) ? (
                                        <>
                                          <span className="text-sm text-muted-foreground truncate">
                                            <UserDisplayName name={userMap.get(issue.assignee_id)?.name} email={userMap.get(issue.assignee_id)?.email ?? ""} displayName={userMap.get(issue.assignee_id)?.display_name} department={deptMap.get(issue.assignee_id)} />
                                          </span>
                                          <Avatar className="size-6">
                                            <AvatarFallback className={cn(userAvatarColor((userMap.get(issue.assignee_id)?.name ?? "?")), "text-[11px]")}>
                                              {(userMap.get(issue.assignee_id)?.name ?? "?")[0].toUpperCase()}
                                            </AvatarFallback>
                                          </Avatar>
                                        </>
                                      ) : (
                                        <><Plus className="size-3 mr-0.5 shrink-0" />Assignee</>
                                      )}
                                    </button>
                                  }
                                />
                                <PopoverContent className="w-36 p-1" align="end">
                                  <button
                                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-accent"
                                      onClick={(e) => { e.stopPropagation(); applyIssueChange(issue.id, { assignee_id: null }); setOpenAssigneePopover(null) }}
                                  >
                                    <Circle className="size-3 text-muted-foreground/40" />
                                    No Assignee
                                  </button>
                                  {users.map((u) => (
                                    <button
                                      key={u.id}
                                      className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent", issue.assignee_id === u.id ? "text-foreground" : "text-muted-foreground")}
                                      onClick={(e) => { e.stopPropagation(); applyIssueChange(issue.id, { assignee_id: u.id }); setOpenAssigneePopover(null) }}
                                    >
                                        <Avatar className="size-5">
                                          <AvatarFallback className={cn(userAvatarColor((u.name ?? u.email)), "text-[9px]")}>{(u.name ?? u.email)[0].toUpperCase()}</AvatarFallback>
                                        </Avatar>
                                         <UserDisplayName name={u.name} email={u.email} displayName={u.display_name} department={deptMap.get(u.id)} />
                                      </button>
                                    ))}
                                  </PopoverContent>
                                </Popover>
                              </div>
                            </div>
                        </SortableBoardCard>
                      ))}
                    </SortableContext>
                  </BoardColumn>
                )
              })}
          </div>
          <DragOverlay>
            {activeDragIssue ? (
              <div className="rounded-md border border-border/60 bg-muted/90 p-2.5 shadow-lg">
                <div className="flex items-center gap-2 text-sm font-mono text-muted-foreground/60">
                  {activeDragIssue.issue_type && activeDragIssue.issue_type !== "task" && (() => {
                    const TypeIcon = issueTypeIcon(activeDragIssue.issue_type)
                    return <TypeIcon className={cn("size-3.5 shrink-0", issueTypeColor(activeDragIssue.issue_type))} />
                  })()}
                  <span>{currentProject?.code ?? "?"}-{activeDragIssue.display_id}</span>
                </div>
                <div className="flex items-center gap-2 mt-2">
                  {(() => { const S = statusMeta[activeDragIssue.status]; const SIcon = S.icon; return <SIcon className={cn("size-3.5 shrink-0", S.color)} /> })()}
                  <span className="min-w-0 flex-1 truncate text-sm">{activeDragIssue.title}</span>
                </div>
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      ) : (
        <div className="flex-1 overflow-auto">
          {grouped.map((group) => {
            const isCollapsed = collapsedStatuses.has(group.status)
            return (
              <div key={group.status}>
                <div className="sticky top-0 z-10 flex items-center gap-2 bg-background px-3 py-2 group/header">
                  <span className={cn("pointer-events-none absolute inset-y-1 left-3 right-3 rounded-lg", statusHeaderBg[group.status])} />
                  <span className={cn("relative ml-3 text-sm font-medium uppercase tracking-wider", statusMeta[group.status].color)}>{statusLabels[group.status]}</span>
                  <span className="relative text-xs text-muted-foreground/50">{group.issues.length}</span>
                  <button
                    onClick={() => setCollapsedStatuses((prev) => { const next = new Set(prev); if (next.has(group.status)) next.delete(group.status); else next.add(group.status); return next })}
                    className="relative ml-auto mr-5 rounded p-0.5 text-muted-foreground/30 hover:text-muted-foreground transition-colors"
                  >
                    <ChevronDown className={cn("size-3.5 transition-transform", isCollapsed ? "-rotate-90" : "")} />
                  </button>
                </div>
                {!collapsedStatuses.has(group.status) && group.issues.map((issue) => (
                  <div
                    key={issue.id}
                    className={cn("group mx-3 flex cursor-pointer flex-nowrap items-center gap-2 rounded-lg px-3 py-2 transition-colors hover:bg-accent/30 md:gap-3 md:py-2.5", selectedIds.has(issue.id) && "bg-accent/20")}
                    onClick={(e) => { if (openTeamPopover === issue.id || openMilestonePopover === issue.id || openAssigneePopover === issue.id || openLinkPopover === issue.id || openPriorityPopover === issue.id || openDueDatePopover === issue.id) return; if ((e.target as HTMLElement).closest("[data-pr-link], [data-team-btn], [data-milestone-btn], [data-assignee-btn], [data-link-btn], [data-priority-btn], [data-due-btn]")) return; requireAuth(() => setDetailIssueId(issue.id)) }}
                    onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); setCtxMenu({ issue, x: e.clientX, y: e.clientY }) }}
                  >
                    <div className="hidden md:block" onClick={(e) => e.stopPropagation()}>
                      <Checkbox
                        checked={selectedIds.has(issue.id)}
                        onCheckedChange={() => toggleSelect(issue.id)}
                        className={`size-4 ${selectedIds.has(issue.id) ? "opacity-100" : "opacity-100 md:opacity-0 md:group-hover:opacity-100"}`}
                      />
                    </div>
                    <div className="hidden md:block">
                    <Popover open={openPriorityPopover === issue.id} onOpenChange={(v) => setOpenPriorityPopover(v ? issue.id : null)}>
                      <PopoverTrigger
                        render={
                          <button
                            data-priority-btn
                            onClick={(e) => e.stopPropagation()}
                            className="flex size-4 shrink-0 items-center justify-center rounded hover:bg-accent"
                          >
                            {(() => {
                              const PIcon = priorityIcons[issue.priority]
                              return <PIcon className={`size-4 shrink-0 ${priorityColors[issue.priority]}`} />
                            })()}
                          </button>
                        }
                      />
                      <PopoverContent className="w-36 p-1" align="start">
                        {(["none", "low", "medium", "high", "urgent"] as IssuePriority[]).map((p) => {
                          const PIcon = priorityIcons[p]
                          return (
                            <button
                              key={p}
                              className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-accent", issue.priority === p ? "text-foreground" : "text-muted-foreground")}
                              onClick={(e) => { e.stopPropagation(); applyIssueChange(issue.id, { priority: p }); setOpenPriorityPopover(null) }}
                            >
                              <PIcon className={cn("size-3.5", priorityColors[p])} />
                              <span className="capitalize">{p}</span>
                            </button>
                          )
                        })}
                      </PopoverContent>
                    </Popover>
                    </div>
                    <span className="hidden md:flex w-5 shrink-0 items-center justify-center">{issue.issue_type && issue.issue_type !== "task" && (() => {
                      const TypeIcon = issueTypeIcon(issue.issue_type)
                      return <TypeIcon className={cn("size-4 shrink-0", issueTypeColor(issue.issue_type))} />
                    })()}</span>
                    <span className={cn("min-w-[4rem] text-sm font-mono", issue.status === "done" ? "text-muted-foreground/30 line-through" : "text-muted-foreground/60")}>
                      {currentProject?.code ?? "?"}-{issue.display_id}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm">{issue.title}</span>
                    <Popover open={openDueDatePopover === issue.id} onOpenChange={(v) => setOpenDueDatePopover(v ? issue.id : null)}>
                      <PopoverTrigger
                        render={
                          <button
                            data-due-btn
                            onClick={(e) => e.stopPropagation()}
                            className={cn(
                              "hidden h-7 w-[4.75rem] shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded px-0.5 text-xs md:flex transition-colors hover:bg-accent",
                              issue.due_date ? "text-muted-foreground/60" : "text-transparent"
                            )}
                          >
                            <CalendarIcon className={cn("size-3 shrink-0", !issue.due_date && "text-muted-foreground/0 group-hover:text-muted-foreground/30")} />
                            <span className="whitespace-nowrap">{issue.due_date ? format(new Date(issue.due_date), "MMM d") : ""}</span>
                          </button>
                        }
                      />
                      <PopoverContent className="w-auto p-0" align="start" onClick={(e) => e.stopPropagation()}>
                        <Calendar
                          mode="single"
                          selected={issue.due_date ? new Date(issue.due_date) : undefined}
                          onSelect={(date) => {
                            applyIssueChange(issue.id, { due_date: date ? format(date, "yyyy-MM-dd") : null })
                            setOpenDueDatePopover(null)
                          }}
                        />
                        {issue.due_date && (
                          <div className="border-t border-border/50 p-1">
                            <button
                              className="flex w-full items-center justify-center rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent"
                              onClick={(e) => { e.stopPropagation(); applyIssueChange(issue.id, { due_date: null }); setOpenDueDatePopover(null) }}
                            >
                              Clear date
                            </button>
                          </div>
                        )}
                      </PopoverContent>
                    </Popover>
                    <span className="hidden w-4 shrink-0 items-center justify-center md:flex">
                      {blockedIds.has(issue.id) && (() => {
                        const blockerIds = blockersByIssue.get(issue.id) ?? []
                        const allBlockersDone = blockerIds.length > 0 && blockerIds.every((id) => allIssues.find((i) => i.id === id)?.status === "done")
                        return <ShieldOff className={cn("size-3.5 shrink-0", allBlockersDone ? "text-green-400" : "text-red-400")} />
                      })()}
                    </span>
                    <span className="hidden w-5 shrink-0 items-center justify-center md:flex">{linkedPRMap.has(issue.id) && (() => {
                      const pr = linkedPRMap.get(issue.id)!
                      const isMerged = pr.firstState === "merged"
                      const isClosed = pr.firstState === "closed"
                      return (
                        <a data-pr-link
                          href={pr.firstUrl}
                          target="_blank"
                          rel="noreferrer"
                          className={cn(
                            "flex shrink-0 items-center gap-0.5 transition-colors",
                            isMerged ? "text-purple-400/70 hover:text-purple-400" :
                            isClosed ? "text-red-400/70 hover:text-red-400" :
                            "text-green-400/70 hover:text-green-400",
                          )}
                        >
                          <GitPullRequest className="size-4" />
                          {pr.count > 1 && <span className="text-sm font-medium">{pr.count}</span>}
                        </a>
                      )
                    })()}                  </span>
                    {!issue.is_epic && (
                      <Popover open={openLinkPopover === issue.id} onOpenChange={(v) => { setOpenLinkPopover(v ? issue.id : null); setLinkEpicSearch("") }}>
                        <div className="relative hidden md:block">
                          <PopoverTrigger
                            render={
                              <button
                                data-link-btn
                                onClick={(e) => e.stopPropagation()}
                                className={cn("peer flex size-7 shrink-0 items-center justify-center rounded border border-transparent transition-colors hover:border-border/30 hover:bg-accent", (issueEpics[issue.id]?.length ?? 0) > 0 ? "text-purple-400" : "text-muted-foreground/30 md:text-transparent md:group-hover:text-muted-foreground/50")}
                              >
                                <Link className="size-3.5" />
                              </button>
                            }
                          />
                          {(() => {
                            const currentEpicIds = issueEpics[issue.id] ?? (issue.parent_epic_id ? [issue.parent_epic_id] : [])
                            if (currentEpicIds.length === 0) return null
                            return (
                              <div className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden peer-hover:block z-50 rounded-md bg-zinc-800 px-3 py-1.5 text-xs text-muted-foreground border border-border/60 shadow-md">
                                {currentEpicIds.map((eid) => {
                                  const epic = epics.find((e) => e.id === eid)
                                  return epic ? (
                                    <div key={eid} className="flex items-center gap-1.5 whitespace-nowrap">
                                      <Layers className="size-3 shrink-0" />
                                      <span>{epic.title}</span>
                                    </div>
                                  ) : null
                                })}
                              </div>
                            )
                          })()}
                        </div>
                        <PopoverContent className="w-56 p-1 max-h-60 overflow-y-auto" align="end">
                          {(() => {
                            const currentEpicIds = issueEpics[issue.id] ?? (issue.parent_epic_id ? [issue.parent_epic_id] : [])
                            const q = linkEpicSearch.trim().toLowerCase()
                            const filteredEpics = epics.filter((e) => !q || e.title.toLowerCase().includes(q))
                            return (
                              <>
                                <input
                                  placeholder="Search epics..."
                                  value={linkEpicSearch}
                                  onChange={(e) => setLinkEpicSearch(e.target.value)}
                                  onClick={(e) => e.stopPropagation()}
                                  className="w-full rounded border border-border/50 bg-transparent px-2 py-1 text-xs text-muted-foreground outline-none mb-1 placeholder:text-muted-foreground/30"
                                />
                                {currentEpicIds.length > 0 && (
                                  <button
                                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent"
                                    onClick={(e) => { e.stopPropagation(); requireAuth(() => setIssueEpics(issue.id, [])); setOpenLinkPopover(null) }}
                                  >
                                    <Circle className="size-3 text-muted-foreground/40" />
                                    Remove from all epics
                                  </button>
                                )}
                                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/50">Select epics</div>
                                {filteredEpics.map((epic) => {
                                  const checked = currentEpicIds.includes(epic.id)
                                  return (
                                    <label
                                      key={epic.id}
                                      className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-accent cursor-pointer", checked ? "text-purple-400" : "text-muted-foreground")}
                                    >
                                      <span
                                        role="checkbox"
                                        aria-checked={checked}
                                        onClick={(e) => {
                                          e.stopPropagation()
                                          const next = checked
                                            ? currentEpicIds.filter((id) => id !== epic.id)
                                            : [...currentEpicIds, epic.id]
                                          requireAuth(() => setIssueEpics(issue.id, next))
                                        }}
                                        className={cn(
                                          "flex size-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors cursor-pointer",
                                          checked ? "border-primary bg-primary text-primary-foreground" : "border-input"
                                        )}
                                      >
                                        {checked && <Check className="size-3" />}
                                      </span>
                                      <Layers className="size-3.5 shrink-0 text-purple-400" />
                                      <span className="truncate">{epic.title}</span>
                                    </label>
                                  )
                                })}
                                {epics.length === 0 ? (
                                  <span className="block px-2 py-1.5 text-xs text-muted-foreground/50">No epics yet</span>
                                ) : filteredEpics.length === 0 ? (
                                  <span className="block px-2 py-1.5 text-xs text-muted-foreground/50">No matches</span>
                                ) : null}
                              </>
                            )
                          })()}
                        </PopoverContent>
                      </Popover>
                    )}
                    <div className="hidden md:block">
                    <Popover open={openTeamPopover === issue.id} onOpenChange={(v) => setOpenTeamPopover(v ? issue.id : null)}>
                      <PopoverTrigger
                        render={
                          <button
                            data-team-btn
                            onClick={(e) => e.stopPropagation()}
                            className={cn("flex w-16 shrink-0 items-center justify-center rounded border px-1 py-0.5 text-sm font-medium transition-colors hover:bg-accent", issue.team ? (cn("border-border/30", teamColors[issue.team] ?? "text-muted-foreground/70")) : "border-dashed border-transparent group-hover:border-border/30 text-transparent group-hover:text-muted-foreground/40 hover:border-border/60 hover:text-muted-foreground/70")}
                          >
                            {issue.team ?? <><Plus className="size-3 mr-0.5" />Team</>}
                          </button>
                        }
                      />
                      <PopoverContent className="w-32 p-1" align="start">
                        <button
                          className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-accent"
                            onClick={(e) => { e.stopPropagation(); applyIssueChange(issue.id, { team: null }); setOpenTeamPopover(null) }}
                        >
                          <Circle className="size-3 text-muted-foreground/40" />
                          No Team
                        </button>
                        {(["3D", "Concept", "DEV", "QA", "GD", "Sound", "LD", "CM"] as IssueTeam[]).map((t) => (
                          <button
                            key={t}
                            className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent", issue.team === t ? "text-foreground" : "text-muted-foreground")}
                            onClick={(e) => { e.stopPropagation(); applyIssueChange(issue.id, { team: t }); setOpenTeamPopover(null) }}
                          >
                            <Circle className={cn("size-3", teamColors[t])} />
                            {t}
                          </button>
                        ))}
                      </PopoverContent>
                    </Popover>
                    </div>
                    <div className="hidden md:block">
                    <Popover open={openMilestonePopover === issue.id} onOpenChange={(v) => setOpenMilestonePopover(v ? issue.id : null)}>
                      <PopoverTrigger
                        render={
                          <button
                            data-milestone-btn
                            onClick={(e) => e.stopPropagation()}
                            className={cn("flex w-28 shrink-0 items-center gap-1 rounded border px-1 py-0.5 text-sm font-medium transition-colors hover:bg-accent", issue.milestone_id ? (cn("border-border/30 text-red-400/60 [&_svg]:text-red-400/60")) : "border-dashed border-transparent group-hover:border-border/30 text-transparent group-hover:text-muted-foreground/40 hover:border-border/60 hover:text-muted-foreground/70")}
                          >
                            {issue.milestone_id && milestoneMap.has(issue.milestone_id) ? (
                              <><Diamond className="size-3.5 shrink-0" /><span className="truncate">{milestoneMap.get(issue.milestone_id)!.name}</span></>
                            ) : (
                              <><Plus className="size-3 mr-0.5 shrink-0" />Milestone</>
                            )}
                          </button>
                        }
                      />
                      <PopoverContent className="w-40 p-1" align="start">
                        <button
                          className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-accent"
                            onClick={(e) => { e.stopPropagation(); applyIssueChange(issue.id, { milestone_id: null }); setOpenMilestonePopover(null) }}
                        >
                          <Diamond className="size-3 text-muted-foreground/40" />
                          No Milestone
                        </button>
                        {projectMilestones.map((m) => (
                          <button
                            key={m.id}
                            className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent", issue.milestone_id === m.id ? "text-foreground" : "text-muted-foreground")}
                            onClick={(e) => { e.stopPropagation(); applyIssueChange(issue.id, { milestone_id: m.id }); setOpenMilestonePopover(null) }}
                          >
                            <Diamond className="size-3 text-red-400/60 shrink-0" />
                            {m.name}
                          </button>
                        ))}
                      </PopoverContent>
                    </Popover>
                    </div>
                    <Popover open={openAssigneePopover === issue.id} onOpenChange={(v) => setOpenAssigneePopover(v ? issue.id : null)}>
                      <PopoverTrigger
                        render={
                          <button
                            data-assignee-btn
                            onClick={(e) => e.stopPropagation()}
                            className={cn("flex w-auto shrink-0 items-center justify-end gap-1.5 rounded border px-1 py-0.5 text-sm font-medium transition-colors hover:bg-accent md:w-36", issue.assignee_id && userMap.has(issue.assignee_id) ? "border-border/30" : "border-dashed border-transparent text-muted-foreground/50 hover:border-border/60 hover:text-muted-foreground/70 md:text-transparent md:group-hover:border-border/30 md:group-hover:text-muted-foreground/40")}
                          >
                            {issue.assignee_id && userMap.has(issue.assignee_id) ? (
                              <>
                                <span className="hidden text-sm text-muted-foreground truncate md:inline">
                                  <UserDisplayName name={userMap.get(issue.assignee_id)?.name} email={userMap.get(issue.assignee_id)?.email ?? ""} displayName={userMap.get(issue.assignee_id)?.display_name} department={deptMap.get(issue.assignee_id)} />
                                </span>
                                <Avatar className="size-6">
                                  <AvatarFallback className={cn(userAvatarColor((userMap.get(issue.assignee_id)?.name ?? "?")), "text-[11px]")}>
                                    {(userMap.get(issue.assignee_id)?.name ?? "?")[0].toUpperCase()}
                                  </AvatarFallback>
                                </Avatar>
                              </>
                            ) : (
                              <><Plus className="size-3 shrink-0 md:mr-0.5" /><span className="hidden md:inline">Assignee</span></>
                            )}
                          </button>
                        }
                      />
                      <PopoverContent className="w-36 p-1" align="end">
                        <button
                          className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-accent"
                            onClick={(e) => { e.stopPropagation(); applyIssueChange(issue.id, { assignee_id: null }); setOpenAssigneePopover(null) }}
                        >
                          <Circle className="size-3 text-muted-foreground/40" />
                          No Assignee
                        </button>
                        {users.map((u) => (
                          <button
                            key={u.id}
                            className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent", issue.assignee_id === u.id ? "text-foreground" : "text-muted-foreground")}
                            onClick={(e) => { e.stopPropagation(); applyIssueChange(issue.id, { assignee_id: u.id }); setOpenAssigneePopover(null) }}
                          >
                              <Avatar className="size-5">
                                <AvatarFallback className={cn(userAvatarColor((u.name ?? u.email)), "text-[9px]")}>{(u.name ?? u.email)[0].toUpperCase()}</AvatarFallback>
                              </Avatar>
                            <UserDisplayName name={u.name} email={u.email} displayName={u.display_name} department={deptMap.get(u.id)} />
                          </button>
                        ))}
                      </PopoverContent>
                    </Popover>
                  </div>
                ))}
              </div>
            )
          })}
        </div>
      )}

      {selectedIds.size > 0 && (
        <div className="sticky bottom-0 flex items-center justify-between border-t border-border/50 bg-background px-4 py-2.5 md:px-6">
          <div className="flex items-center gap-3">
            <span className="text-xs text-muted-foreground">
              {selectedIds.size} selected
            </span>
            <button
              className="text-xs text-muted-foreground/60 hover:text-muted-foreground"
              onClick={() => setSelectedIds(new Set())}
            >
              <X className="inline size-3 mr-1" />
              Clear
            </button>
            <BulkEditMenu users={users} onApply={applyBulkChange} />
          </div>
          <Button
            variant="destructive"
            size="sm"
            onClick={handleDelete}
          >
            <Trash2 className="size-3.5 mr-1" />
            Delete {selectedIds.size > 1 ? `(${selectedIds.size})` : ""}
          </Button>
        </div>
      )}
      <IssueDetailModal
        issue={detailIssue}
        users={users}
        open={detailIssue !== null}
        onOpenChange={(v) => { if (!v) { setDetailIssueId(null); setDetailParentIssue(null) } }}
        onOpenDetail={(target) => { setDetailParentIssue(target.is_epic ? null : detailIssue); setDetailIssueId(target.id) }}
        parentIssue={detailParentIssue}
      />
      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent className="sm:max-w-xs">
          <DialogTitle className="text-sm font-medium">Delete {selectedIds.size} {selectedIds.size === 1 ? "issue" : "issues"}?</DialogTitle>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setConfirmDelete(false)}>Cancel</Button>
            <Button variant="destructive" size="sm" onClick={confirmDeleteAction}>Delete</Button>
          </div>
        </DialogContent>
      </Dialog>
      {viewLoading && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-background/60 backdrop-blur-[1px]">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      )}
      {ctxMenu && (
        <IssueContextMenu
          issue={ctxMenu.issue}
          users={users}
          x={ctxMenu.x}
          y={ctxMenu.y}
          onChange={applyCtxChange}
          selectionCount={selectedIds.has(ctxMenu.issue.id) && selectedIds.size > 1 ? selectedIds.size : undefined}
          onClose={() => setCtxMenu(null)}
        />
      )}
    </div>
  )
}
