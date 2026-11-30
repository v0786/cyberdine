import { createClient } from "@supabase/supabase-js";
import { useCallback, useEffect, useState } from "react";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const db = url && key ? createClient(url, key) : null;
export type Role = "waiter" | "kitchen" | "manager";
export type Membership = { id: string; name: string; role: Role };
export type Restaurant = {
  id: string;
  name: string;
  tax: number;
  currency: string;
  timezone: string;
  hours: number;
};
export type Category = { id: string; name: string; position: number };
export type Option = { name: string; delta: number };
export type Group = {
  name: string;
  min: number;
  max: number;
  options: Option[];
};
export type Dish = {
  id: string;
  category: string;
  name: string;
  description: string;
  image: string;
  station: string;
  diet: "veg" | "non-veg";
  price: number;
  revision: number;
  available: boolean;
  archived?: boolean;
  variants: Option[];
  groups: Group[];
};
export type Catalog = {
  restaurant: Restaurant;
  categories: Category[];
  menu: Dish[];
};
export type Selection = {
  id: string;
  revision: number;
  tax: number;
  quantity: number;
  notes: string;
  variant: string;
  choices: Record<string, string[]>;
};
export type Line = {
  line: string;
  name: string;
  unit: number;
  tax: number;
  quantity: number;
  station: string;
  notes: string;
  variant?: string;
  modifiers: Option[];
  selection: Selection;
};
export type Status = "new" | "preparing" | "ready" | "served";
export type Ticket = {
  id: string;
  number: number;
  table: string;
  kind: "original" | "addition" | "cancellation";
  created_at: string;
  reason?: string;
  acknowledged: boolean;
  items: Line[];
  states: Record<string, Status>;
};
export type Order = {
  id: string;
  version: number;
  confirmed: number;
  status: "pending" | "approved" | "rejected";
  items: Line[];
  created_at: string;
  reason?: string;
  tickets: Ticket[];
};
export type Totals = {
  subtotal: number;
  tax: number;
  discount: number;
  rounding: number;
  total: number;
};
export type Bill = {
  session_id: string;
  lines: Line[];
  totals: Totals;
  method?: string;
  paid_at?: string;
  finalized_at: string;
};
export type Visit = {
  id: string;
  guests: number;
  waiter: string;
  opened_at: string;
  expires: string;
  status: "active" | "billing";
};
export type Request = { id: string; kind: "waiter" | "bill" };
export type Table = {
  id: string;
  label: string;
  capacity: number;
  assigned?: string;
  session?: Visit;
  orders: Order[];
  requests: Request[];
  bill?: Bill;
  totals: Totals;
};
export type Floor = Catalog & { tables: Table[] };
export type Profile = {
  name?: string;
  mobile?: string;
  contact_email?: string;
  user_id: string;
  email: string;
  role: Role;
  active: boolean;
};
export type AdminData = Catalog & {
  archived?: Dish[];
  tables: (Pick<Table, "id" | "label" | "capacity"> & {
    active: boolean;
    has_qr: boolean;
    waiter?: string;
  })[];
  staff: Profile[];
};
export const money = (n: number, currency = "INR") =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency }).format(
    n / 100,
  );
export const age = (since: string) =>
  Math.max(0, Math.floor((Date.now() - Date.parse(since)) / 60000)) + " min";
export function unit(dish: Dish, row: Selection) {
  return (
    dish.price +
    (dish.variants.find((x) => x.name === row.variant)?.delta ?? 0) +
    dish.groups.reduce(
      (sum, g) =>
        sum +
        g.options
          .filter((o) => row.choices[g.name]?.includes(o.name))
          .reduce((n, o) => n + o.delta, 0),
      0,
    )
  );
}
export class AccessExpired extends Error {}
class AccessDenied extends Error {}
export async function rpc<T>(
  scope: "customer" | "staff",
  action: string,
  payload: object = {},
): Promise<T> {
  if (!db) throw new Error("Connect a Supabase project to use Restaurant QR.");
  const { data, error } = await db
    .rpc("dining_" + scope, { action, payload })
    .abortSignal(AbortSignal.timeout(15000));
  if (error?.code === "42501") throw new AccessDenied(error.message);
  if (error)
    throw new Error(
      error.code === "22P02" ? "Check the submitted values." : error.message,
    );
  if (data?.expired) throw new AccessExpired(data.error);
  if (data?.error) throw new Error(data.error);
  if (
    scope === "staff" &&
    !["memberships", "floor", "kds", "admin", "history"].includes(action)
  )
    clearQueryCache();
  return data;
}
export const guest = <T>(a: string, p: object) => rpc<T>("customer", a, p);
type QueryOptions = {
  cacheKey?: string;
  staleTime?: number;
  realtime?: boolean;
};
type CachedQuery = { value: unknown; updatedAt: number };
// Memory only: no orders, bills or staff data are persisted in browser storage.
const queryCache = new Map<string, CachedQuery>();
let cacheEpoch = 0;
export function clearQueryCache() {
  cacheEpoch += 1;
  queryCache.clear();
}
export function useQuery<T>(
  load: () => Promise<T>,
  tenant?: string,
  period = 15000,
  options: QueryOptions = {},
) {
  const { cacheKey, staleTime = 10000, realtime = true } = options;
  const identity = `${tenant ?? "guest"}:${cacheKey ?? "uncached"}`;
  const cached = cacheKey ? queryCache.get(identity) : undefined;
  const [snapshot, setSnapshot] = useState<{
    identity: string;
    value?: T;
    updatedAt: number;
  }>(() => ({
    identity,
    value: cached?.value as T | undefined,
    updatedAt: cached?.updatedAt ?? 0,
  }));
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(!cached);
  const [sync, setSync] = useState<"connecting" | "realtime" | "polling">(
    "connecting",
  );
  const [version, reload] = useState(0);
  const refresh = useCallback(() => reload((x) => x + 1), []);
  useEffect(() => {
    let live = false;
    let active = true,
      running = false,
      queued = false;
    let debounce: number | undefined;
    const client = db;
    const entry = cacheKey ? queryCache.get(identity) : undefined;
    let lastSuccess = entry?.updatedAt ?? 0;
    const update = async () => {
      if (!active || !navigator.onLine) return;
      if (running) {
        queued = true;
        return;
      }
      running = true;
      try {
        const epoch = cacheEpoch;
        const value = await load();
        if (!active) return;
        lastSuccess = Date.now();
        if (cacheKey && epoch === cacheEpoch) {
          if (queryCache.size >= 40 && !queryCache.has(identity))
            queryCache.delete(queryCache.keys().next().value!);
          queryCache.set(identity, { value, updatedAt: lastSuccess });
        }
        setSnapshot({ identity, value, updatedAt: lastSuccess });
        setError("");
      } catch (e) {
        if (active) {
          setError(message(e));
          if (e instanceof AccessDenied || e instanceof AccessExpired) {
            queryCache.delete(identity);
            setSnapshot({ identity, updatedAt: 0 });
          }
        }
      } finally {
        running = false;
        if (active) {
          setLoading(false);
          if (queued) {
            queued = false;
            debounce = window.setTimeout(() => void update(), 200);
          }
        }
      }
    };
    const schedule = () => {
      window.clearTimeout(debounce);
      debounce = window.setTimeout(() => void update(), 200);
    };
    const resume = () => {
      if (!document.hidden && Date.now() - lastSuccess >= staleTime) schedule();
    };
    if (version || !entry || Date.now() - entry.updatedAt >= staleTime)
      void update();
    else {
      setSnapshot({
        identity,
        value: entry.value as T,
        updatedAt: entry.updatedAt,
      });
      setLoading(false);
    }
    const timer = window.setInterval(() => {
      if (!document.hidden && (!live || Date.now() - lastSuccess >= 60000))
        void update();
    }, period);
    window.addEventListener("online", schedule);
    window.addEventListener("focus", resume);
    document.addEventListener("visibilitychange", resume);
    const channel =
      tenant && client && realtime
        ? client
            .channel("dining-" + crypto.randomUUID())
            .on(
              "postgres_changes",
              {
                event: "*",
                schema: "public",
                table: "dining_updates",
                filter: "restaurant_id=eq." + tenant,
              },
              schedule,
            )
            .subscribe((status) => {
              if (!active) return;
              live = status === "SUBSCRIBED";
              setSync(live ? "realtime" : "polling");
              if (status === "SUBSCRIBED") resume();
            })
        : null;
    if (!channel) setSync("polling");
    return () => {
      active = false;
      window.clearInterval(timer);
      window.clearTimeout(debounce);
      window.removeEventListener("online", schedule);
      window.removeEventListener("focus", resume);
      document.removeEventListener("visibilitychange", resume);
      if (channel && client) void client.removeChannel(channel);
    };
  }, [load, tenant, period, version, cacheKey, identity, staleTime, realtime]);
  const current = snapshot.identity === identity ? snapshot : undefined;
  return {
    data: current?.value,
    error,
    loading: !current ? true : loading,
    refresh,
    updatedAt: current?.updatedAt ?? 0,
    sync,
  };
}
export const message = (error: unknown) =>
  error instanceof Error ? error.message : "Request failed. Try again.";
