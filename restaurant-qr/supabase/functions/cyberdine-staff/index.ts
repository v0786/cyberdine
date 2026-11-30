import { createClient } from "npm:@supabase/supabase-js@2.119.2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
const reply = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return reply({ error: "Use POST" }, 405);
  const authorization = req.headers.get("Authorization") ?? "";
  if (!/^Bearer \S+$/.test(authorization))
    return reply({ error: "Sign in as restaurant admin." }, 401);
  const url = Deno.env.get("SUPABASE_URL")!;
  const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: auth, error: authError } = await userClient.auth.getUser(
    authorization.slice(7),
  );
  if (authError || !auth.user)
    return reply({ error: "Your session expired. Please sign in." }, 401);
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return reply({ error: "Check staff details." }, 400);
  }
  const restaurant = String(body.restaurant ?? "");
  if (!/^[a-f0-9-]{36}$/i.test(restaurant))
    return reply({ error: "Choose your restaurant." }, 400);
  // This RPC authorizes against live restaurant membership, not user-editable metadata.
  const { data: workspace, error: permission } = await userClient.rpc(
    "dining_staff",
    { action: "admin", payload: { restaurant } },
  );
  if (permission)
    return reply(
      { error: "Only this restaurant's manager can add staff." },
      403,
    );
  if (body.action === "preflight") return reply({ allowed: true });
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  if (body.action === "reset") {
    const id = String(body.user_id ?? "");
    const member = workspace?.staff?.find(
      (p: { user_id: string }) => p.user_id === id,
    );
    if (!member || id === auth.user.id)
      return reply({ error: "Choose an assigned staff account." }, 403);
    const { data: target } = await admin.auth.admin.getUserById(id);
    if (target?.user?.app_metadata?.provisioned_restaurant !== restaurant)
      return reply({ error: "This account manages its own password." }, 403);
    const password =
      "Cd!" + crypto.randomUUID().replaceAll("-", "").slice(0, 18);
    const { error } = await admin.auth.admin.updateUserById(id, { password });
    if (error) return reply({ error: "Could not reset staff password." }, 400);
    await userClient.rpc("dining_staff_directory", { action: "log_reset", payload: { restaurant, user_id: id } });
    return reply({
      id,
      username: member.email.split("@")[0],
      password,
      name: target.user.user_metadata?.name || member.email,
      role: member.role,
    });
  }
  if (body.action !== undefined && body.action !== "create")
    return reply({ error: "Unknown action." }, 400);
  if ((workspace?.staff?.length ?? 0) >= 200)
    return reply(
      { error: "This restaurant already has 200 staff accounts." },
      400,
    );
  const name = String(body.name ?? "").trim();
  const role = String(body.role ?? "");
  const mobile = String(body.mobile ?? "").trim();
  const contact_email = String(body.contact_email ?? "")
    .trim()
    .toLowerCase();
  const request = String(body.request ?? "");
  if (
    name.length < 2 ||
    name.length > 80 ||
    !["waiter", "kitchen", "manager"].includes(role) ||
    (mobile && !/^\+?[0-9 ()-]{8,20}$/.test(mobile)) ||
    (contact_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact_email)) ||
    !/^[a-f0-9-]{36}$/i.test(request)
  )
    return reply(
      { error: "Enter a name, role and valid optional contact details." },
      400,
    );
  // A stable request ID prevents duplicate accounts after a lost response; passwords are never stored in business tables.
  const username = "cd-" + request.replaceAll("-", "").slice(0, 12);
  const email = username + "@staff.cyberdine.example";
  const password = "Cd!" + crypto.randomUUID().replaceAll("-", "").slice(0, 18);
  const { data: created, error: createError } =
    await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { name },
      app_metadata: { provisioned_restaurant: restaurant },
    });
  if (createError || !created.user)
    return reply(
      {
        error:
          "This request may already have completed. Check the staff list before adding again.",
      },
      409,
    );
  const { error: assignment } = await userClient.rpc("dining_staff", {
    action: "staff",
    payload: {
      restaurant,
      data: { email, role, active: true, name, mobile, contact_email },
    },
  });
  if (assignment) {
    await admin.auth.admin.deleteUser(created.user.id);
    return reply(
      { error: "Staff access could not be assigned. Refresh and try again." },
      403,
    );
  }
  const { error: profileError } = await userClient.rpc("dining_staff_directory", { action: "save", payload: {
    restaurant, user_id: created.user.id, name, mobile, contact_email,
  } });
  return reply({ id: created.user.id, username, password, name, role, ...(profileError ? { warning: "Staff login is ready; contact details could not be saved." } : {}) });
});
