import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { SearchIndexItem } from "@/config/api";
import { SYSTEMS } from "@/config/coremap";
import { useAccount } from "@/lib/account";
import SearchWheel from "@/pages/SearchWheel";

interface Favorite {
  systemId: string;
  gameKey: string;
  title: string;
  systemName?: string;
  addedAt?: string;
}

export default function Favorites() {
  const navigate = useNavigate();
  const { accountFetch, user } = useAccount();
  const [favorites, setFavorites] = useState<Favorite[]>([]);
  const [loading, setLoading] = useState(true);

  const loadFavorites = useCallback(async () => {
    const response = await accountFetch("/api/remote/library/favorites");
    if (!response.ok) throw new Error("Favorites could not be loaded");
    const data = await response.json();
    setFavorites(Array.isArray(data.favorites) ? data.favorites : []);
  }, [accountFetch]);

  useEffect(() => {
    if (!user) {
      navigate("/login", { replace: true, state: { from: "/favorites" } });
      return;
    }
    void loadFavorites()
      .catch((error) => toast.error(error instanceof Error ? error.message : "Favorites could not be loaded"))
      .finally(() => setLoading(false));
  }, [loadFavorites, navigate, user]);

  const wheelEntries = useMemo<SearchIndexItem[]>(() => favorites.map((favorite) => ({
    systemId: favorite.systemId,
    systemName: SYSTEMS[favorite.systemId]?.name || favorite.systemName || favorite.systemId,
    gameKey: favorite.gameKey,
    title: favorite.title || favorite.gameKey,
  })), [favorites]);

  const removeFavorite = useCallback(async (entry: SearchIndexItem) => {
    const favorite = favorites.find((candidate) => (
      candidate.systemId === entry.systemId && candidate.gameKey === entry.gameKey
    ));
    if (!favorite) return;
    const response = await accountFetch("/api/remote/library/favorites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...favorite, enabled: false }),
    });
    if (!response.ok) {
      toast.error("Favorite could not be removed");
      return;
    }
    const data = await response.json();
    setFavorites(Array.isArray(data.favorites) ? data.favorites : []);
    toast.success("Removed from favorites");
  }, [accountFetch, favorites]);

  return (
    <SearchWheel
      mode="favorites"
      entries={wheelEntries}
      externalLoading={loading}
      onRemoveFavorite={removeFavorite}
    />
  );
}
