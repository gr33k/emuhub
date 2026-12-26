import { LogIn, UserRound } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useAccount } from "@/lib/account";

export function AccountButton() {
  const navigate = useNavigate();
  const { policy, user } = useAccount();

  if (!policy.authConfigured && !user) return null;

  if (!user) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => navigate("/login")}
        className="h-10 border-white/15 bg-slate-950/80 text-slate-100 shadow-lg backdrop-blur hover:border-blue-400/50 hover:bg-slate-900 hover:text-white"
      >
        <LogIn className="mr-2 h-4 w-4 text-blue-300" />
        Sign in
      </Button>
    );
  }

  const label = user.nickname || user.username;
  return (
    <Button
      type="button"
      variant="outline"
      onClick={() => navigate("/profile")}
      className="h-11 border-blue-400/30 bg-slate-950/85 px-2.5 text-slate-100 shadow-lg backdrop-blur hover:border-blue-300/60 hover:bg-slate-900 hover:text-white"
    >
      <Avatar className="mr-2 h-7 w-7 border border-blue-300/25">
        <AvatarImage src={user.avatarUrl} alt="" />
        <AvatarFallback className="bg-blue-500/15 text-blue-100">
          <UserRound className="h-4 w-4" />
        </AvatarFallback>
      </Avatar>
      <span className="max-w-32 truncate">{label}</span>
    </Button>
  );
}
