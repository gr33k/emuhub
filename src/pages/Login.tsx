import { useEffect, useState, type FormEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { RetroParadiseBrand } from "@/components/RetroParadiseBrand";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { useAccount, type AccountUser } from "@/lib/account";
import { accountRouteRequiresSignIn } from "@/lib/account-policy";
import { chooseRetroPhrase } from "@/lib/retroPhrases";
import { WebOsUpdatePanel } from "@/components/WebOsUpdatePanel";

interface LoginLocationState {
  from?: string;
}

export function resolvePostLoginDestination(user: Pick<AccountUser, "mustChangePassword"> | null, destination: string) {
  return user?.mustChangePassword ? "/profile?tab=security" : destination;
}

function pickRetroLoginPhrase() { return chooseRetroPhrase("player"); }

export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const { continueAsGuest, loading, login, policy, user } = useAccount();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [retroPhrase] = useState(pickRetroLoginPhrase);
  const destination = (location.state as LoginLocationState | null)?.from || "/";

  useEffect(() => {
    if (user) navigate(resolvePostLoginDestination(user, destination), { replace: true });
  }, [destination, navigate, user]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const signedInUser = await login({ username: username.trim(), password });
      navigate(resolvePostLoginDestination(signedInUser, destination), { replace: true });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Sign in failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleGuest = () => {
    continueAsGuest();
    navigate(destination, { replace: true });
  };

  const guestAllowed = !accountRouteRequiresSignIn(policy.policy, destination.startsWith("/play/"));

  return (
    <main className="portal-theme portal-login retro-login-scene text-slate-100" data-portal-theme="emuhub">
      <section className="retro-login-hero" aria-label="EmuHub Retro Paradise">
        <RetroParadiseBrand phrase={retroPhrase} />
      </section>

      <section className="retro-login-form-zone">
        <div className="retro-login-form-wrap">
          <Card className="retro-login-form-card portal-surface text-slate-100">
            <CardHeader className="space-y-3 px-0 pb-5 pt-0">
            <CardTitle className="text-2xl text-white">Sign in to EmuHub</CardTitle>
            <CardDescription className="mt-1.5 text-slate-300">
              Load your profile, favorites, saves, and connected services.
            </CardDescription>
          </CardHeader>
            <CardContent className="px-0 py-0">
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="username" className="text-slate-200">Username</Label>
                <div className="relative">
                  <Input
                    id="username"
                    name="username"
                    autoComplete="username"
                    autoCapitalize="none"
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                    placeholder="Enter username"
                    required
                    disabled={submitting || loading}
                    className="h-11 border-white/25 bg-black/35 text-white placeholder:text-slate-300 focus-visible:border-blue-400 focus-visible:ring-blue-400/30"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="password" className="text-slate-200">Password</Label>
                <div className="relative">
                  <Input
                    id="password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="Enter password"
                    required
                    disabled={submitting || loading}
                    className="h-11 border-white/25 bg-black/35 pr-11 text-white placeholder:text-slate-300 focus-visible:border-blue-400 focus-visible:ring-blue-400/30"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((current) => !current)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-500 transition hover:bg-white/5 hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <Alert variant="destructive" className="border-red-400/20 bg-red-500/8 text-red-100">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              <Button
                type="submit"
                disabled={submitting || loading || !username.trim() || !password}
                className="portal-primary h-11 w-full bg-blue-600 font-semibold text-white shadow-[0_10px_30px_rgba(37,99,235,0.24)] hover:bg-blue-500 focus-visible:ring-blue-300 disabled:opacity-70"
              >
                {submitting ? "Signing in…" : "Sign in to EmuHub"}
              </Button>
            </form>

            {guestAllowed && (
              <>
                <div className="my-6 grid grid-cols-[1fr_auto_1fr] items-center gap-4 text-xs font-medium uppercase tracking-[0.18em] text-slate-500">
                  <Separator className="bg-white/10" />
                  <span className="rounded-full border border-white/10 bg-slate-950/80 px-3 py-1 leading-none">or</span>
                  <Separator className="bg-white/10" />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleGuest}
                  className="h-11 w-full border-white/14 bg-transparent text-slate-200 hover:border-blue-400/45 hover:bg-blue-500/8 hover:text-white"
                >
                  Continue without signing in
                </Button>
                <p className="mt-3 text-center text-xs leading-5 text-slate-300">
                  Guest play stays local to this browser. Account saves and connections will not be used.
                </p>
              </>
            )}
            <button
              type="button"
              onClick={() => navigate('/help')}
              className="mt-5 block w-full text-center text-xs text-slate-300 underline-offset-4 transition hover:text-slate-200 hover:underline"
            >
              Help & About
            </button>
            <WebOsUpdatePanel compact />
            </CardContent>
          </Card>
        </div>
      </section>
    </main>
  );
}
