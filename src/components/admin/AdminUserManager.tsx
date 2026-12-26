import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  KeyRound,
  Loader2,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  Trophy,
  UserRound,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { API_BASE } from "@/config/api";
import { useAdminAuth } from "@/lib/admin-auth-context";

interface ManagedUser {
  id: string;
  username: string;
  nickname: string;
  role: "admin" | "player";
  status: "active" | "disabled";
  mustChangePassword?: boolean;
  lastLoginAt?: string;
  achievementsLinked?: boolean;
}

interface UserAchievements {
  providerUsername: string;
  points: number;
  games: Array<{ gameId: number; title: string; consoleName: string; achievementsAwarded: number; achievementsTotal: number }>;
  recent: Array<{ achievementId: number; title: string; gameTitle: string; points: number; awardedAt: string }>;
}

interface AccountAuditEvent {
  id: string;
  actorUserId?: string | null;
  subjectUserId?: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  details?: Record<string, unknown>;
  createdAt: string;
}

type PendingUserMutation =
  | { kind: "role"; user: ManagedUser; nextValue: ManagedUser["role"] }
  | { kind: "status"; user: ManagedUser; nextValue: ManagedUser["status"] };

async function responseError(response: Response) {
  const data = await response.json().catch(() => ({}));
  return String(data.error || `Request failed (${response.status})`);
}

function dateTimeLabel(value?: string) {
  if (!value) return "Never";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "Unknown" : parsed.toLocaleString();
}

function roleLabel(role: ManagedUser["role"]) {
  return role === "admin" ? "Administrator" : "Player";
}

function auditActionLabel(action: string) {
  const labels: Record<string, string> = {
    "account.created": "Account created",
    "account.disabled": "Account disabled",
    "account.enabled": "Account enabled",
    "account.password_changed": "Password changed",
    "account.password_reset": "Temporary password issued",
    "account.role_changed": "Role changed",
    "device.revoked": "Device revoked",
    "profile.updated": "Profile updated",
    "preferences.updated": "Preferences updated",
    "retroachievements.linked": "RetroAchievements linked",
    "retroachievements.unlinked": "RetroAchievements unlinked",
    "session.revoked": "Session revoked",
  };
  return labels[action] || action.split(/[._]/).filter(Boolean).map((part) => `${part[0]?.toUpperCase() || ""}${part.slice(1)}`).join(" ");
}

function auditBadgeVariant(action: string): BadgeProps["variant"] {
  if (action === "account.disabled" || action === "account.password_reset") return "destructive";
  if (action === "account.enabled" || action === "account.created" || action === "account.password_changed") return "default";
  if (action === "account.role_changed") return "secondary";
  return "outline";
}

function auditDetail(event: AccountAuditEvent) {
  const details = event.details || {};
  if (event.action === "account.role_changed" && (details.role === "admin" || details.role === "player")) {
    return `New role: ${roleLabel(details.role)}`;
  }
  if (event.action === "account.created") {
    const role = details.role === "admin" ? "Administrator" : "Player";
    return `${role} account; ${details.status === "disabled" ? "disabled" : "active"}`;
  }
  if (event.action === "account.password_reset") return "User must replace this password at next sign-in";
  if (event.action === "account.password_changed" && details.otherSessionsRevoked === true) return "Other sessions revoked";
  return "";
}

export default function AdminUserManager() {
  const { user: signedInAdmin, refreshSession } = useAdminAuth();
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [auditEvents, setAuditEvents] = useState<AccountAuditEvent[]>([]);
  const [usersLoading, setUsersLoading] = useState(true);
  const [usersError, setUsersError] = useState("");
  const [auditLoading, setAuditLoading] = useState(true);
  const [auditError, setAuditError] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [newUsername, setNewUsername] = useState("");
  const [newNickname, setNewNickname] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState<ManagedUser["role"]>("player");
  const [newMustChangePassword, setNewMustChangePassword] = useState(true);
  const [addingUser, setAddingUser] = useState(false);
  const [resetUser, setResetUser] = useState<ManagedUser | null>(null);
  const [resetPassword, setResetPassword] = useState("");
  const [resettingPassword, setResettingPassword] = useState(false);
  const [pendingMutation, setPendingMutation] = useState<PendingUserMutation | null>(null);
  const [mutationBusy, setMutationBusy] = useState(false);
  const [deleteUser, setDeleteUser] = useState<ManagedUser | null>(null);
  const [confirmationUsername, setConfirmationUsername] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [achievementsUser, setAchievementsUser] = useState<ManagedUser | null>(null);
  const [achievements, setAchievements] = useState<UserAchievements | null>(null);
  const [achievementsLoading, setAchievementsLoading] = useState(false);
  const [achievementsError, setAchievementsError] = useState("");
  const achievementsRequestId = useRef(0);
  const [accountView, setAccountView] = useState<"users" | "activity">("users");
  const [userSearch, setUserSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | ManagedUser["role"]>("all");
  const [accessFilter, setAccessFilter] = useState<"all" | ManagedUser["status"]>("all");
  const [passwordFilter, setPasswordFilter] = useState<"all" | "ready" | "change-required">("all");
  const [pageSize, setPageSize] = useState(25);
  const [page, setPage] = useState(1);
  const deferredUserSearch = useDeferredValue(userSearch.trim().toLowerCase());

  const adminFetch = useCallback(async (path: string, init: RequestInit = {}) => {
    const request = () => fetch(`${API_BASE}${path}`, {
      ...init,
      cache: "no-store",
      credentials: "same-origin",
    });
    let response = await request();
    if (response.status === 401 && await refreshSession()) response = await request();
    return response;
  }, [refreshSession]);

  const loadUsers = useCallback(async () => {
    setUsersLoading(true);
    setUsersError("");
    try {
      const response = await adminFetch("/api/admin/accounts/users");
      if (!response.ok) throw new Error(await responseError(response));
      const data = await response.json();
      setUsers(Array.isArray(data.users) ? data.users : []);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Users could not be loaded";
      setUsersError(message);
      throw error;
    } finally {
      setUsersLoading(false);
    }
  }, [adminFetch]);

  const loadAudit = useCallback(async () => {
    setAuditLoading(true);
    setAuditError("");
    try {
      const response = await adminFetch("/api/admin/accounts/audit");
      if (!response.ok) throw new Error(await responseError(response));
      const data = await response.json();
      setAuditEvents(Array.isArray(data.events) ? data.events : []);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Account activity could not be loaded";
      setAuditError(message);
      throw error;
    } finally {
      setAuditLoading(false);
    }
  }, [adminFetch]);

  const openAchievements = async (user: ManagedUser) => {
    const requestId = ++achievementsRequestId.current;
    setAchievementsUser(user);
    setAchievements(null);
    setAchievementsError("");
    if (!user.achievementsLinked) return;
    setAchievementsLoading(true);
    try {
      const response = await adminFetch(`/api/admin/accounts/users/${encodeURIComponent(user.id)}/achievements`);
      if (!response.ok) throw new Error(await responseError(response));
      const result = await response.json();
      if (requestId === achievementsRequestId.current) setAchievements(result);
    } catch (error) {
      if (requestId === achievementsRequestId.current) setAchievementsError(error instanceof Error ? error.message : "Achievements could not be loaded");
    } finally {
      if (requestId === achievementsRequestId.current) setAchievementsLoading(false);
    }
  };

  useEffect(() => {
    void Promise.allSettled([loadUsers(), loadAudit()]).then((results) => {
      if (results.every((result) => result.status === "rejected")) toast.error("Account management data could not be loaded");
    });
  }, [loadAudit, loadUsers]);

  const userLookup = useMemo(() => new Map(users.map((user) => [user.id, user])), [users]);
  const readableAuditEvents = useMemo(() => auditEvents.map((event) => ({
    ...event,
    actor: event.actorUserId ? (userLookup.get(event.actorUserId) ? `@${userLookup.get(event.actorUserId)?.username}` : "Former user") : "EmuHub system",
    subject: event.subjectUserId ? (userLookup.get(event.subjectUserId) ? `@${userLookup.get(event.subjectUserId)?.username}` : "Former user") : "System",
    detail: auditDetail(event),
  })), [auditEvents, userLookup]);

  const filteredUsers = useMemo(() => users.filter((user) => {
    if (deferredUserSearch && !`${user.nickname} ${user.username}`.toLowerCase().includes(deferredUserSearch)) return false;
    if (roleFilter !== "all" && user.role !== roleFilter) return false;
    if (accessFilter !== "all" && user.status !== accessFilter) return false;
    if (passwordFilter === "ready" && user.mustChangePassword) return false;
    if (passwordFilter === "change-required" && !user.mustChangePassword) return false;
    return true;
  }), [accessFilter, deferredUserSearch, passwordFilter, roleFilter, users]);
  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / pageSize));
  const visibleUsers = filteredUsers.slice((page - 1) * pageSize, page * pageSize);
  const firstVisibleUser = filteredUsers.length === 0 ? 0 : (page - 1) * pageSize + 1;
  const lastVisibleUser = Math.min(page * pageSize, filteredUsers.length);
  const adminCount = users.filter((user) => user.role === "admin").length;
  const activeCount = users.filter((user) => user.status === "active").length;

  useEffect(() => {
    setPage(1);
  }, [accessFilter, deferredUserSearch, pageSize, passwordFilter, roleFilter]);

  useEffect(() => {
    setPage((current) => Math.min(current, totalPages));
  }, [totalPages]);

  const patchUser = async (userId: string, patch: Record<string, unknown>) => {
    const response = await adminFetch(`/api/admin/accounts/users/${encodeURIComponent(userId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!response.ok) throw new Error(await responseError(response));
    const data = await response.json();
    const updatedUser = data.user as ManagedUser;
    if (updatedUser?.id) {
      setUsers((current) => current.map((user) => user.id === updatedUser.id ? updatedUser : user));
    }
    await loadAudit().catch(() => {});
    return updatedUser;
  };

  const handleAddUser = async (event: FormEvent) => {
    event.preventDefault();
    setAddingUser(true);
    try {
      const response = await adminFetch("/api/admin/accounts/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: newUsername.trim(),
          nickname: newNickname.trim(),
          password: newPassword,
          role: newRole,
          mustChangePassword: newMustChangePassword,
        }),
      });
      if (!response.ok) throw new Error(await responseError(response));
      const data = await response.json();
      if (data.user?.id) setUsers((current) => [...current, data.user as ManagedUser].sort((left, right) => left.username.localeCompare(right.username)));
      setAddOpen(false);
      setNewUsername("");
      setNewNickname("");
      setNewPassword("");
      setNewRole("player");
      setNewMustChangePassword(true);
      await loadAudit().catch(() => {});
      toast.success(newMustChangePassword ? "User created with a temporary password" : "User created and ready to sign in");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "User could not be created");
    } finally {
      setAddingUser(false);
    }
  };

  const handleResetPassword = async (event: FormEvent) => {
    event.preventDefault();
    if (!resetUser || resetPassword.length < 10) return;
    const affectsSignedInAdmin = resetUser.id === signedInAdmin.id;
    setResettingPassword(true);
    try {
      await patchUser(resetUser.id, { password: resetPassword });
      setResetUser(null);
      setResetPassword("");
      toast.success("Temporary password set; a replacement is required at next sign-in");
      if (affectsSignedInAdmin) await refreshSession();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Password reset failed");
    } finally {
      setResettingPassword(false);
    }
  };

  const handleConfirmedMutation = async () => {
    const pending = pendingMutation;
    if (!pending) return;
    const affectsSignedInAdmin = pending.user.id === signedInAdmin.id;
    setMutationBusy(true);
    try {
      await patchUser(pending.user.id, { [pending.kind]: pending.nextValue });
      setPendingMutation(null);
      toast.success(pending.kind === "role" ? "Role updated" : pending.nextValue === "active" ? "User enabled" : "User disabled");
      if (affectsSignedInAdmin) await refreshSession();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Account change failed");
    } finally {
      setMutationBusy(false);
    }
  };

  const handleDeleteUser = async () => {
    const target = deleteUser;
    if (!target || confirmationUsername !== target.username) return;
    setDeleteBusy(true);
    try {
      const response = await adminFetch(`/api/admin/accounts/users/${encodeURIComponent(target.id)}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmationUsername }),
      });
      if (!response.ok) throw new Error(await responseError(response));
      setUsers((current) => current.filter((user) => user.id !== target.id));
      setDeleteUser(null);
      setConfirmationUsername("");
      await loadAudit().catch(() => {});
      toast.success(`@${target.username} and their private data were deleted`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "User could not be deleted");
    } finally {
      setDeleteBusy(false);
    }
  };

  const mutationAffectsSignedInAdmin = pendingMutation?.user.id === signedInAdmin.id;
  const mutationTitle = pendingMutation?.kind === "role"
    ? `Change @${pendingMutation.user.username} to ${roleLabel(pendingMutation.nextValue)}?`
    : pendingMutation?.nextValue === "disabled"
      ? `Disable @${pendingMutation.user.username}?`
      : pendingMutation
        ? `Enable @${pendingMutation.user.username}?`
        : "Confirm account change";
  const mutationDescription = pendingMutation?.kind === "role"
    ? `This changes management permissions from ${roleLabel(pendingMutation.user.role)} to ${roleLabel(pendingMutation.nextValue)}. Active sessions may be revoked when authority changes.`
    : pendingMutation?.nextValue === "disabled"
      ? "The user will be blocked from signing in and active device sessions will be revoked. Their profile and private data remain stored."
      : "The user can sign in again with their current password. Previously revoked sessions stay revoked.";

  return (
    <section className="overflow-hidden rounded-lg border border-border bg-card">
      <div className="flex flex-col justify-between gap-3 border-b border-border px-3.5 py-2.5 sm:flex-row sm:items-center">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <div className="flex items-center gap-2"><Users className="h-4 w-4 text-primary" /><h3 className="text-sm font-semibold">Accounts</h3></div>
            <span className="text-[11px] text-muted-foreground">{users.length} users</span>
            <span className="text-[11px] text-muted-foreground">{adminCount} administrators</span>
            <span className="text-[11px] text-muted-foreground">{activeCount} active</span>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">Manage EmuHub players and administrators.</p>
        </div>
        <Dialog open={addOpen} onOpenChange={(open) => { if (!addingUser) { setAddOpen(open); if (!open) setNewMustChangePassword(true); } }}>
          <DialogTrigger asChild><Button size="sm" className="h-8 bg-primary text-primary-foreground"><Plus className="mr-1.5 h-3.5 w-3.5" />Add user</Button></DialogTrigger>
          <DialogContent>
            <form onSubmit={handleAddUser}>
              <DialogHeader><DialogTitle>Add EmuHub user</DialogTitle><DialogDescription>Accounts are administrator-created; public registration stays disabled.</DialogDescription></DialogHeader>
              <div className="grid gap-4 py-5 sm:grid-cols-2">
                <div className="flex flex-col gap-2"><Label htmlFor="new-user-username">Username</Label><Input id="new-user-username" value={newUsername} onChange={(event) => setNewUsername(event.target.value)} autoComplete="off" required maxLength={80} /></div>
                <div className="flex flex-col gap-2"><Label htmlFor="new-user-nickname">Nickname</Label><Input id="new-user-nickname" value={newNickname} onChange={(event) => setNewNickname(event.target.value)} autoComplete="nickname" maxLength={80} /></div>
                <div className="flex flex-col gap-2"><Label htmlFor="new-user-password">{newMustChangePassword ? "Temporary password" : "Password"}</Label><Input id="new-user-password" type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} autoComplete="new-password" required minLength={10} /><p className="text-xs text-muted-foreground">At least 10 characters.</p></div>
                <div className="flex flex-col gap-2"><Label htmlFor="new-user-role">Role</Label><Select value={newRole} onValueChange={(value) => setNewRole(value as ManagedUser["role"])}><SelectTrigger id="new-user-role"><SelectValue /></SelectTrigger><SelectContent><SelectGroup><SelectItem value="player">Player</SelectItem><SelectItem value="admin">Administrator</SelectItem></SelectGroup></SelectContent></Select><p className="text-xs text-muted-foreground">Administrators can open every management surface and API.</p></div>
                <div className="flex items-center justify-between gap-4 rounded-md border border-border bg-muted/20 px-3 py-2.5 sm:col-span-2">
                  <div><Label htmlFor="new-user-require-password-change">Require password change at first sign-in</Label><p className="mt-0.5 text-xs text-muted-foreground">Send the user directly to set and confirm a private password.</p></div>
                  <Switch id="new-user-require-password-change" checked={newMustChangePassword} onCheckedChange={setNewMustChangePassword} />
                </div>
              </div>
              <Alert className="mb-5">
                <KeyRound className="h-4 w-4" />
                <AlertTitle>{newMustChangePassword ? "One-time credential" : "Ready-to-use credential"}</AlertTitle>
                <AlertDescription>{newMustChangePassword ? "Share the temporary password securely. The user must replace it before opening the library." : "The user can sign in and open the library immediately. They can still change this password from Profile → Security."}</AlertDescription>
              </Alert>
              <DialogFooter><Button type="button" variant="outline" onClick={() => setAddOpen(false)} disabled={addingUser}>Cancel</Button><Button type="submit" disabled={addingUser || newPassword.length < 10} className="bg-blue-600 text-white hover:bg-blue-500">{addingUser ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Creating…</> : "Create user"}</Button></DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <div className="flex h-9 items-end gap-5 border-b border-border px-3.5">
        <button type="button" onClick={() => setAccountView("users")} className={`h-9 border-b-2 px-0.5 text-xs font-medium transition-colors ${accountView === "users" ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>Users</button>
        <button type="button" onClick={() => setAccountView("activity")} className={`h-9 border-b-2 px-0.5 text-xs font-medium transition-colors ${accountView === "activity" ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>Account activity</button>
      </div>

      {accountView === "users" ? (
        <>
          <div className="grid gap-2 border-b border-border bg-muted/10 p-2.5 md:grid-cols-[minmax(14rem,1fr)_9rem_9rem_10rem]">
            <label className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
              <Input value={userSearch} onChange={(event) => setUserSearch(event.target.value)} placeholder="Search name or username" className="h-8 pl-8 text-xs" aria-label="Search users" />
            </label>
            <Select value={roleFilter} onValueChange={(value) => setRoleFilter(value as typeof roleFilter)}><SelectTrigger className="h-8 text-xs" aria-label="Filter users by role"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All roles</SelectItem><SelectItem value="admin">Administrators</SelectItem><SelectItem value="player">Players</SelectItem></SelectContent></Select>
            <Select value={accessFilter} onValueChange={(value) => setAccessFilter(value as typeof accessFilter)}><SelectTrigger className="h-8 text-xs" aria-label="Filter users by access"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All access</SelectItem><SelectItem value="active">Active</SelectItem><SelectItem value="disabled">Disabled</SelectItem></SelectContent></Select>
            <Select value={passwordFilter} onValueChange={(value) => setPasswordFilter(value as typeof passwordFilter)}><SelectTrigger className="h-8 text-xs" aria-label="Filter users by password state"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All passwords</SelectItem><SelectItem value="ready">Ready</SelectItem><SelectItem value="change-required">Change required</SelectItem></SelectContent></Select>
          </div>

          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow className="h-8"><TableHead className="h-8 text-[10px] uppercase tracking-[0.12em]">User</TableHead><TableHead className="h-8 text-[10px] uppercase tracking-[0.12em]">Role</TableHead><TableHead className="h-8 text-[10px] uppercase tracking-[0.12em]">Access</TableHead><TableHead className="h-8 text-[10px] uppercase tracking-[0.12em]">Last sign-in</TableHead><TableHead className="h-8 text-[10px] uppercase tracking-[0.12em]">Password</TableHead><TableHead className="h-8 text-[10px] uppercase tracking-[0.12em]">Achievements</TableHead><TableHead className="h-8 w-10"><span className="sr-only">Actions</span></TableHead></TableRow></TableHeader>
              <TableBody>
                {usersLoading ? (
                  <TableRow><TableCell colSpan={7}><div className="flex items-center justify-center gap-2 py-7 text-sm text-muted-foreground" role="status"><Loader2 className="h-4 w-4 animate-spin" />Loading users...</div></TableCell></TableRow>
                ) : usersError ? (
                  <TableRow><TableCell colSpan={7}><div className="flex flex-col items-center gap-3 py-7 text-center"><p className="text-sm text-destructive">{usersError}</p><Button size="sm" variant="outline" onClick={() => void loadUsers()}><RefreshCw className="mr-2 h-4 w-4" />Try again</Button></div></TableCell></TableRow>
                ) : visibleUsers.length === 0 ? (
                  <TableRow><TableCell colSpan={7} className="py-10 text-center text-sm text-muted-foreground">No users match these filters.</TableCell></TableRow>
                ) : visibleUsers.map((user) => (
                  <TableRow key={user.id} className="h-11">
                    <TableCell className="py-1.5">
                      <div className="flex min-w-[13rem] items-center gap-2.5">
                        <Avatar className="h-7 w-7"><AvatarFallback className="bg-primary/8 text-[10px] font-semibold text-primary">{(user.nickname || user.username).split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase() || <UserRound className="h-3.5 w-3.5" />}</AvatarFallback></Avatar>
                        <div className="min-w-0"><div className="flex items-center gap-1.5"><p className="truncate text-xs font-semibold">{user.nickname || user.username}</p>{user.id === signedInAdmin.id && <span className="text-[9px] font-semibold uppercase tracking-wide text-primary">You</span>}</div><p className="truncate text-[11px] text-muted-foreground">@{user.username}</p></div>
                      </div>
                    </TableCell>
                    <TableCell className="py-1.5"><Select value={user.role} onValueChange={(role) => { if (role !== user.role) setPendingMutation({ kind: "role", user, nextValue: role as ManagedUser["role"] }); }}><SelectTrigger className="h-7 w-32 border-0 bg-transparent px-0 text-xs shadow-none" aria-label={`Role for ${user.username}`}><SelectValue /></SelectTrigger><SelectContent><SelectGroup><SelectItem value="player">Player</SelectItem><SelectItem value="admin">Administrator</SelectItem></SelectGroup></SelectContent></Select></TableCell>
                    <TableCell className="py-1.5"><div className="flex items-center gap-2"><Switch checked={user.status === "active"} onCheckedChange={(enabled) => setPendingMutation({ kind: "status", user, nextValue: enabled ? "active" : "disabled" })} aria-label={`${user.status === "active" ? "Disable" : "Enable"} ${user.username}`} /><span className={`text-xs capitalize ${user.status === "active" ? "text-emerald-400" : "text-muted-foreground"}`}>{user.status}</span></div></TableCell>
                    <TableCell className="whitespace-nowrap py-1.5 text-xs text-muted-foreground">{dateTimeLabel(user.lastLoginAt)}</TableCell>
                    <TableCell className="whitespace-nowrap py-1.5"><span className={`inline-flex items-center gap-1.5 text-xs ${user.mustChangePassword ? "text-amber-400" : "text-emerald-400"}`}><span className="h-1.5 w-1.5 rounded-full bg-current" />{user.mustChangePassword ? "Change required" : "Ready"}</span></TableCell>
                    <TableCell className="py-1.5"><Button variant="ghost" size="sm" className="h-7 gap-1.5 px-2 text-xs" onClick={() => void openAchievements(user)}><Trophy className="h-3.5 w-3.5" />{user.achievementsLinked ? "View" : "Not linked"}</Button></TableCell>
                    <TableCell className="py-1.5 text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-7 w-7" aria-label={`Actions for ${user.username}`}><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-48"><DropdownMenuItem onClick={() => { setResetPassword(""); setResetUser(user); }}><KeyRound className="mr-2 h-3.5 w-3.5" />Reset password</DropdownMenuItem><DropdownMenuSeparator /><DropdownMenuItem className="text-destructive focus:text-destructive" disabled={user.id === signedInAdmin.id} onClick={() => { setConfirmationUsername(""); setDeleteUser(user); }}><Trash2 className="mr-2 h-3.5 w-3.5" />Delete user</DropdownMenuItem></DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <div className="flex flex-col justify-between gap-2 border-t border-border px-3.5 py-2 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2 text-[11px] text-muted-foreground"><span>{firstVisibleUser}-{lastVisibleUser} of {filteredUsers.length} users</span><Select value={String(pageSize)} onValueChange={(value) => setPageSize(Number(value))}><SelectTrigger className="h-7 w-24 text-[11px]" aria-label="Users per page"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="10">10 rows</SelectItem><SelectItem value="25">25 rows</SelectItem><SelectItem value="50">50 rows</SelectItem><SelectItem value="100">100 rows</SelectItem></SelectContent></Select></div>
            <div className="flex items-center gap-1.5"><Button variant="outline" size="icon" className="h-7 w-7" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}><ChevronLeft className="h-3.5 w-3.5" /><span className="sr-only">Previous page</span></Button><span className="min-w-12 text-center text-[11px] text-muted-foreground">{page} / {totalPages}</span><Button variant="outline" size="icon" className="h-7 w-7" disabled={page >= totalPages} onClick={() => setPage((current) => Math.min(totalPages, current + 1))}><ChevronRight className="h-3.5 w-3.5" /><span className="sr-only">Next page</span></Button></div>
          </div>
        </>
      ) : (
        <div className="bg-muted/5">
          <div className="flex flex-col justify-between gap-2 border-b border-border px-3.5 py-2.5 sm:flex-row sm:items-center">
            <div><div className="flex items-center gap-2"><Activity className="h-3.5 w-3.5 text-primary" /><h4 className="text-sm font-semibold">Account activity</h4><span className="text-[10px] text-muted-foreground">Latest 100</span></div><p className="mt-0.5 text-xs text-muted-foreground">Recent account, password, role, profile, and session changes.</p></div>
            <Button size="sm" variant="outline" className="h-8" onClick={() => void loadAudit()} disabled={auditLoading}><RefreshCw className={auditLoading ? "mr-1.5 h-3.5 w-3.5 animate-spin" : "mr-1.5 h-3.5 w-3.5"} />Refresh</Button>
          </div>
          <div>
            {auditLoading ? (
              <div className="flex items-center justify-center gap-2 px-5 py-10 text-sm text-muted-foreground" role="status"><Loader2 className="h-4 w-4 animate-spin" />Loading account activity...</div>
            ) : auditError ? (
              <div className="p-4"><Alert variant="destructive"><AlertTriangle className="h-4 w-4" /><AlertTitle>Activity unavailable</AlertTitle><AlertDescription className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between"><span>{auditError}</span><Button size="sm" variant="outline" onClick={() => void loadAudit()}>Try again</Button></AlertDescription></Alert></div>
            ) : readableAuditEvents.length === 0 ? (
              <div className="px-5 py-10 text-center"><CheckCircle2 className="mx-auto h-6 w-6 text-muted-foreground" /><p className="mt-2 text-sm font-medium">No account activity recorded yet</p><p className="mt-1 text-xs text-muted-foreground">New account and security changes will appear here.</p></div>
            ) : (
              <ScrollArea className="h-[26rem]">
                <div className="divide-y divide-border">
                  {readableAuditEvents.map((event) => (
                    <div key={event.id} className="flex flex-col justify-between gap-2 px-3.5 py-2.5 [contain-intrinsic-size:auto_52px] [content-visibility:auto] sm:flex-row sm:items-start">
                      <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><Badge variant={auditBadgeVariant(event.action)} className="h-5 text-[10px]">{auditActionLabel(event.action)}</Badge><p className="text-xs"><span className="font-medium">{event.actor}</span> to <span className="font-medium">{event.subject}</span></p></div>{event.detail && <p className="mt-1 text-[11px] text-muted-foreground">{event.detail}</p>}</div>
                      <time dateTime={event.createdAt} className="flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground"><Clock3 className="h-3 w-3" />{dateTimeLabel(event.createdAt)}</time>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            )}
          </div>
        </div>
      )}

      <Dialog open={Boolean(achievementsUser)} onOpenChange={(open) => { if (!open) { achievementsRequestId.current += 1; setAchievementsUser(null); setAchievements(null); } }}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Achievements for {achievementsUser?.nickname || achievementsUser?.username}</DialogTitle>
            <DialogDescription>RetroAchievements progress from this player's linked account.</DialogDescription>
          </DialogHeader>
          {!achievementsUser?.achievementsLinked ? (
            <p className="py-6 text-sm text-muted-foreground">This player has not linked RetroAchievements. They can connect it from their profile.</p>
          ) : achievementsLoading ? (
            <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground" role="status"><Loader2 className="h-4 w-4 animate-spin" />Loading achievements...</p>
          ) : achievementsError ? (
            <Alert variant="destructive"><AlertTriangle className="h-4 w-4" /><AlertTitle>Progress unavailable</AlertTitle><AlertDescription>{achievementsError}</AlertDescription></Alert>
          ) : achievements ? (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-x-5 gap-y-1 rounded-md border border-border bg-muted/15 px-3 py-2 text-xs">
                <span className="font-medium">@{achievements.providerUsername}</span>
                <span>{achievements.games.reduce((total, game) => total + game.achievementsAwarded, 0)} unlocked</span>
                <span>{achievements.points.toLocaleString()} points</span>
              </div>
              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Recent unlocks</h4>
                {achievements.recent.length ? achievements.recent.map((item) => (
                  <div key={`${item.achievementId}-${item.awardedAt}`} className="flex items-start justify-between gap-3 border-t border-border/60 py-2 text-xs">
                    <div><p className="font-medium">{item.title}</p><p className="text-muted-foreground">{item.gameTitle}</p></div>
                    <span className="shrink-0 text-muted-foreground">{item.points} pts</span>
                  </div>
                )) : <p className="text-xs text-muted-foreground">No recent unlocks were returned.</p>}
              </div>
              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Games</h4>
                {achievements.games.length ? achievements.games.map((game) => (
                  <div key={game.gameId} className="flex items-center justify-between gap-3 border-t border-border/60 py-2 text-xs">
                    <div className="min-w-0"><p className="truncate font-medium">{game.title}</p><p className="text-muted-foreground">{game.consoleName}</p></div>
                    <span className="shrink-0 text-muted-foreground">{game.achievementsAwarded}/{game.achievementsTotal}</span>
                  </div>
                )) : <p className="text-xs text-muted-foreground">No game progress was returned.</p>}
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(resetUser)} onOpenChange={(open) => { if (!open && !resettingPassword) { setResetUser(null); setResetPassword(""); } }}>
        <DialogContent>
          <form onSubmit={handleResetPassword}>
            <DialogHeader>
              <DialogTitle>Issue temporary password</DialogTitle>
              <DialogDescription>Set a one-time password for {resetUser?.nickname || resetUser?.username}. Active EmuHub sessions are revoked and the user must replace it at next sign-in.</DialogDescription>
            </DialogHeader>
            {resetUser?.id === signedInAdmin.id && (
              <Alert variant="destructive" className="mt-5"><ShieldAlert className="h-4 w-4" /><AlertTitle>This affects your own administrator account</AlertTitle><AlertDescription>Your current management session may end after the reset. Keep the temporary password available so you can sign in and replace it.</AlertDescription></Alert>
            )}
            <div className="flex flex-col gap-2 py-5">
              <Label htmlFor="reset-user-password">Temporary password</Label>
              <Input id="reset-user-password" type="password" autoComplete="new-password" value={resetPassword} onChange={(event) => setResetPassword(event.target.value)} minLength={10} required autoFocus />
              <p className="text-xs text-muted-foreground">Use at least 10 characters and share it through a secure channel.</p>
            </div>
            <DialogFooter><Button type="button" variant="outline" onClick={() => { setResetUser(null); setResetPassword(""); }} disabled={resettingPassword}>Cancel</Button><Button type="submit" disabled={resettingPassword || resetPassword.length < 10} className="bg-blue-600 text-white hover:bg-blue-500">{resettingPassword ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Setting…</> : "Set temporary password"}</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(pendingMutation)} onOpenChange={(open) => { if (!open && !mutationBusy) setPendingMutation(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>{mutationTitle}</AlertDialogTitle><AlertDialogDescription>{mutationDescription}</AlertDialogDescription></AlertDialogHeader>
          {mutationAffectsSignedInAdmin && (
            <Alert variant="destructive"><ShieldAlert className="h-4 w-4" /><AlertTitle>You are changing your own account</AlertTitle><AlertDescription>This can immediately remove your management access and end this session. Confirm only if another active administrator can recover access.</AlertDescription></Alert>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={mutationBusy}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={mutationBusy} onClick={(event) => { event.preventDefault(); void handleConfirmedMutation(); }} className={(mutationAffectsSignedInAdmin || pendingMutation?.nextValue === "disabled" || pendingMutation?.nextValue === "player") ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : undefined}>
              {mutationBusy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Applying…</> : pendingMutation?.kind === "role" ? "Confirm role change" : pendingMutation?.nextValue === "disabled" ? "Disable user" : "Enable user"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={Boolean(deleteUser)} onOpenChange={(open) => { if (!open && !deleteBusy) { setDeleteUser(null); setConfirmationUsername(""); } }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete user @{deleteUser?.username}?</AlertDialogTitle>
            <AlertDialogDescription>This permanently deletes this user's profile, favorites, saves, preferences, connected accounts, and device sessions. This cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <Alert variant="destructive"><AlertTriangle className="h-4 w-4" /><AlertTitle>Permanent data deletion</AlertTitle><AlertDescription>Disabling the account keeps its data. Continue here only when all of this user's EmuHub data should be removed.</AlertDescription></Alert>
          <div className="grid gap-2">
            <Label htmlFor="delete-user-confirmation">Type <strong>{deleteUser?.username}</strong> to confirm</Label>
            <Input id="delete-user-confirmation" value={confirmationUsername} onChange={(event) => setConfirmationUsername(event.target.value)} autoComplete="off" aria-label="Type username to confirm deletion" />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteBusy}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={deleteBusy || confirmationUsername !== deleteUser?.username} onClick={(event) => { event.preventDefault(); void handleDeleteUser(); }} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {deleteBusy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Deleting…</> : "Delete user and data"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
