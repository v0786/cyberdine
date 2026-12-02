import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFile, readdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { test } from "node:test";

test("QR to settlement with role and tenant boundaries", async (t) => {
  const db = new PGlite({ extensions: { pgcrypto } });
  t.after(() => db.close());
  await db.exec(`create role anon; create role authenticated; create schema auth;
 create table auth.users(id uuid primary key,email text);
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;`);
  for (const f of (await readdir("supabase/migrations")).sort())
    await db.exec(await readFile("supabase/migrations/" + f, "utf8"));
  await db.exec(await readFile("supabase/seed.sql", "utf8"));
  const r = "11111111-1111-4111-8111-111111111111",
    manager = randomUUID(),
    waiter = randomUUID(),
    kitchen = randomUUID(),
    outsider = randomUUID();
  for (const [id, role] of [
    [manager, "manager"],
    [waiter, "waiter"],
    [kitchen, "kitchen"],
    [outsider, null],
  ]) {
    await db.query("insert into auth.users values($1,$2)", [
      id,
      id + "@example.test",
    ]);
    if (role)
      await db.query("insert into dining.staff values($1,$2,$3)", [
        r,
        id,
        role,
      ]);
  }
  const role = async (id) => {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
      id || "",
    ]);
    await db.exec("set role " + (id ? "authenticated" : "anon"));
  };
  const rpc = async (type, action, data) =>
    (
      await db.query(
        "select public.dining_" + type + "($1,$2::jsonb) as result",
        [action, JSON.stringify(data)],
      )
    ).rows[0].result;
  const staff = (a, p = {}) =>
    rpc("staff", a, {
      restaurant: r,
      ...(["manual", "edit", "amend"].includes(a)
        ? {
            reason_code: "guest_requested",
            consent_mode: a === "edit" ? "guest" : "in_person",
            ...(a === "amend" ? { physical: true } : {}),
          }
        : {}),
      ...p,
    });
  const guest = (a, p = {}) => rpc("customer", a, p);
  await role(outsider);
  await assert.rejects(staff("floor"), /Staff access/);
  await role(manager);
  const admin = await staff("admin"),
    table = admin.tables[0],
    destination = admin.tables[1];
  const { qr } = await staff("qr", { id: table.id });
  const nextQr = (await staff("qr", { id: destination.id })).qr;
  await role(waiter);
  const { pin } = await staff("open", { id: table.id, guests: 2 });
  const session = (await staff("floor")).tables[0].session.id;
  await role(null);
  await assert.rejects(
    db.query("select * from dining.orders"),
    /permission denied/,
  );
  assert.match((await guest("menu", { qr: "invalid" })).error, /invalid/);
  const menu = await guest("menu", { qr });
  assert.equal(menu.table, table.label);
  const dish = menu.menu.find((x) => x.name === "Paneer Tikka");
  const items = [
    { id: dish.id, revision: dish.revision, tax: 500, quantity: 2 },
  ];
  const request = randomUUID();
  assert.match(
    (await guest("join", { qr, pin: pin === "0000" ? "1111" : "0000" })).error,
    /Incorrect/,
  );
  await assert.rejects(
    guest("submit", {
      qr,
      pin,
      request,
      items: [{ ...items[0], revision: 0 }],
    }),
    /Prices/,
  );
  const { token, order } = await guest("submit", { qr, pin, request, items });
  assert.equal(
    (await guest("submit", { qr, pin, request, items, token })).order,
    order,
  );
  await role(kitchen);
  assert.deepEqual(await staff("kds"), []);
  await assert.rejects(staff("floor"), /limited/);
  await role(waiter);
  await staff("edit", { session, id: order, version: 1, items });
  await assert.rejects(
    staff("approve", { session, id: order, version: 2, physical: true }),
    /diner/,
  );
  await role(null);
  await guest("confirm", { token, id: order, version: 2 });
  await role(waiter);
  await assert.rejects(
    staff("approve", { session, id: order, version: 2 }),
    /in person/,
  );
  await Promise.all([
    staff("approve", { session, id: order, version: 2, physical: true }),
    staff("approve", { session, id: order, version: 2, physical: true }),
  ]);
  let tickets = await staff("kds");
  assert.equal(tickets.length, 1);
  const ticket = tickets[0],
    line = ticket.items[0].line;
  await assert.rejects(
    staff("ticket", { id: ticket.id, line, step: "preparing" }),
    /transition/,
  );
  await role(kitchen);
  await staff("ticket", { id: ticket.id, line, step: "preparing" });
  await staff("ticket", { id: ticket.id, line, step: "ready" });
  await assert.rejects(
    staff("ticket", { id: ticket.id, line, step: "served" }),
    /transition/,
  );
  await role(waiter);
  await staff("ticket", { id: ticket.id, line, step: "served" });
  await assert.rejects(
    staff("amend", {
      session,
      id: order,
      version: 2,
      kind: "cancellation",
      line,
      quantity: 1,
      reason: "Pilot test",
    }),
    /Manager/,
  );
  await role(manager);
  await staff("amend", {
    session,
    id: order,
    version: 2,
    kind: "cancellation",
    line,
    quantity: 1,
    reason: "Pilot test",
  });
  await staff("amend", {
    session,
    id: order,
    version: 3,
    kind: "addition",
    items: [{ ...items[0], quantity: 1 }],
    physical: true,
    reason: "One more",
  });
  await staff("manual", {
    session,
    items: [{ ...items[0], quantity: 1 }],
    request: randomUUID(),
    physical: true,
  });
  const transfer = await staff("transfer", { session, id: destination.id });
  assert.equal((await staff("kds"))[0].table, destination.label);
  await role(null);
  assert.equal((await guest("status", { token })).expired, true);
  const later = await guest("submit", {
    qr: nextQr,
    pin: transfer.pin,
    request: randomUUID(),
    items,
  });
  await role(waiter);
  await staff("reject", {
    session,
    id: later.order,
    version: 1,
    reason: "No diner present",
  });
  await staff("finalize", { session });
  const bill = (await staff("floor")).tables[1].bill;
  assert.equal(bill.totals.total, 78435);
  await staff("settle", { session, method: "upi", physical: true });
  await staff("settle", { session, method: "upi", physical: true });
  await role(null);
  assert.equal((await guest("status", { token: later.token })).expired, true);
  await role(manager);
  await staff("revoke_qr", { id: table.id });
  assert.match((await guest("menu", { qr })).error, /revoked/);
  await t.test(
    "merge preserves original visit and invalidates both guest tokens",
    async () => {
      const source = admin.tables[2],
        target = admin.tables[7];
      const sourceQr = (await staff("qr", { id: source.id })).qr,
        targetQr = (await staff("qr", { id: target.id })).qr;
      const sourcePin = (await staff("open", { id: source.id, guests: 2 })).pin;
      const targetPin = (await staff("open", { id: target.id, guests: 2 })).pin;
      const current = (await staff("floor")).tables;
      const sourceSession = current.find((x) => x.id === source.id).session.id;
      const targetSession = current.find((x) => x.id === target.id).session.id;
      await role(null);
      const g1 = await guest("join", { qr: sourceQr, pin: sourcePin }),
        g2 = await guest("join", { qr: targetQr, pin: targetPin });
      await role(manager);
      await staff("manual", {
        session: sourceSession,
        items,
        request: randomUUID(),
        physical: true,
      });
      await staff("merge", {
        session: sourceSession,
        id: target.id,
        reason: "Join same party",
      });
      const merged = (await staff("floor")).tables.find(
        (x) => x.id === target.id,
      );
      assert.equal(merged.session.id, targetSession);
      assert.equal(merged.session.guests, 4);
      assert.equal(merged.orders[0].origin_session, sourceSession);
      assert.equal(merged.totals.total, 52290);
      await role(null);
      assert.equal((await guest("status", { token: g1.token })).expired, true);
      assert.equal((await guest("status", { token: g2.token })).expired, true);
      await role(manager);
    },
  );
  await t.test("wrong PIN attempts persist and PIN expires", async () => {
    const target = admin.tables[4],
      qr2 = (await staff("qr", { id: target.id })).qr;
    const pin2 = (await staff("open", { id: target.id, guests: 1 })).pin;
    const session2 = (await staff("floor")).tables.find(
      (x) => x.id === target.id,
    ).session.id;
    const wrong = pin2 === "0000" ? "1111" : "0000";
    await role(null);
    for (let i = 0; i < 8; i++)
      assert.match(
        (await guest("join", { qr: qr2, pin: wrong })).error,
        /Incorrect/,
      );
    assert.match(
      (await guest("join", { qr: qr2, pin: pin2 })).error,
      /Too many/,
    );
    await db.exec("reset role");
    await db.query(
      "update dining.sessions set expires=now()-interval '1 second' where id=$1",
      [session2],
    );
    await role(null);
    assert.match(
      (await guest("join", { qr: qr2, pin: pin2 })).error,
      /open this table/,
    );
    await role(manager);
  });
  await t.test(
    "tenant membership gates updates and admin actions",
    async () => {
      await db.exec("reset role");
      const other = (
        await db.query(
          "insert into dining.restaurant(name) values('Other kitchen') returning id",
        )
      ).rows[0].id;
      await db.query("insert into dining.staff values($1,$2,'manager')", [
        other,
        outsider,
      ]);
      await role(outsider);
      await assert.rejects(staff("admin"), /Staff access/);
      await assert.rejects(
        staff("revoke_qr", { id: destination.id }),
        /Staff access/,
      );
      assert.deepEqual(
        (await db.query("select restaurant_id from public.dining_updates"))
          .rows,
        [{ restaurant_id: other }],
      );
      await role(manager);
      assert.deepEqual(
        (await db.query("select restaurant_id from public.dining_updates"))
          .rows,
        [{ restaurant_id: r }],
      );
    },
  );
  await t.test(
    "combines modifiers and rounds integer tax after a discount",
    async () => {
      const variant = menu.menu.find((x) => x.name === "Chicken Biryani");
      const d = menu.menu.find((x) => x.name === "Dal Tadka");
      await db.exec("reset role");
      const quote = async (rows) =>
        (
          await db.query("select dining.quote($1,$2::jsonb) as quote", [
            r,
            JSON.stringify(rows),
          ])
        ).rows[0].quote;
      const mixed = [
        {
          id: variant.id,
          revision: 1,
          tax: 500,
          quantity: 1,
          variant: "Large",
        },
        {
          id: d.id,
          revision: 1,
          tax: 500,
          quantity: 1,
          choices: { Sides: ["Jeera rice"] },
        },
      ];
      const lines = await quote(mixed);
      assert.deepEqual(
        lines.map((l) => l.unit),
        [44900, 31800],
      );
      await assert.rejects(
        quote([
          mixed[0],
          { ...mixed[1], choices: { Sides: ["Jeera rice", "Jeera rice"] } },
        ]),
        /Check selections/,
      );
      const totals = (
        await db.query("select dining.totals($1::jsonb,2001) as totals", [
          JSON.stringify(lines),
        ])
      ).rows[0].totals;
      assert.deepEqual(totals, {
        subtotal: 76700,
        discount: 2001,
        tax: 3735,
        total: 78434,
        rounding: 0,
      });
      await role(manager);
    },
  );
  await t.test(
    "assisted orders require a valid reason and real consent path",
    async () => {
      await role(manager);
      const target = admin.tables[9];
      const assistedQr = (await staff("qr", { id: target.id })).qr;
      const assistedPin = (await staff("open", { id: target.id, guests: 2 }))
        .pin;
      const visit = (await staff("floor")).tables.find(
        (x) => x.id === target.id,
      ).session.id;
      const raw = (a, p) =>
        rpc("staff", a, { restaurant: r, session: visit, ...p });
      const proposal = {
        items,
        request: randomUUID(),
        consent_mode: "in_person",
        physical: true,
      };
      await assert.rejects(raw("manual", proposal), /valid assistance reason/);
      await assert.rejects(
        raw("manual", { ...proposal, reason_code: "forged" }),
        /valid assistance reason/,
      );
      await assert.rejects(
        raw("manual", { ...proposal, reason_code: "other", reason: "short" }),
        /at least 10/,
      );
      await assert.rejects(
        raw("manual", {
          ...proposal,
          reason_code: "no_smartphone",
          physical: false,
        }),
        /approval in person/,
      );
      const pending = await raw("manual", {
        ...proposal,
        consent_mode: "guest",
        physical: false,
        reason_code: "needs_help",
      });
      assert.equal(pending.pending, true);
      assert.equal(
        (await staff("kds")).some((x) => x.order_id === pending.order),
        false,
      );
      await assert.rejects(
        raw("approve", { id: pending.order, version: 1, physical: true }),
        /diner/,
      );
      await role(null);
      const access = await guest("join", { qr: assistedQr, pin: assistedPin });
      assert.equal(
        (await guest("status", { token: access.token })).orders.some(
          (x) => x.id === pending.order,
        ),
        true,
      );
      await assert.rejects(
        guest("confirm", {
          token: access.token,
          id: pending.order,
          version: 9,
        }),
        /changed/,
      );
      await guest("confirm", {
        token: access.token,
        id: pending.order,
        version: 1,
      });
      await role(manager);
      await raw("approve", { id: pending.order, version: 1, physical: true });
      assert.equal(
        (await staff("kds")).filter((x) => x.order_id === pending.order).length,
        1,
      );
      // Direct changes are atomic, version checked, and cannot use a reason alone as consent.
      await role(null);
      const original = await guest("submit", {
        qr: assistedQr,
        pin: assistedPin,
        token: access.token,
        request: randomUUID(),
        items,
      });
      await role(manager);
      const edit = {
        id: original.order,
        version: 1,
        items: [{ ...items[0], quantity: 1 }],
        consent_mode: "in_person",
        reason_code: "senior_assistance",
      };
      await assert.rejects(raw("edit", edit), /approval in person/);
      await raw("edit", { ...edit, physical: true });
      await assert.rejects(raw("edit", { ...edit, physical: true }), /changed/);
      const direct = (await staff("kds")).filter(
        (x) => x.order_id === original.order,
      );
      assert.equal(direct.length, 1);
      assert.equal(direct[0].items[0].quantity, 1);
      await assert.rejects(
        raw("amend", {
          id: original.order,
          version: 2,
          kind: "addition",
          items,
          reason_code: "guest_requested",
          consent_mode: "in_person",
        }),
        /approval in person/,
      );
      await raw("amend", {
        id: original.order,
        version: 2,
        kind: "addition",
        items,
        reason_code: "guest_requested",
        consent_mode: "in_person",
        physical: true,
      });
      await db.exec("reset role");
      const audit = (
        await db.query(
          "select details from dining.audit where entity=$1 and action='edit'",
          [original.order],
        )
      ).rows[0].details;
      assert.equal(audit.consent_mode, "in_person");
      assert.equal(audit.guest_approval_attested, true);
      assert.equal(audit.before[0].quantity, 2);
      assert.equal(audit.after[0].quantity, 1);
      await role(kitchen);
      await assert.rejects(
        raw("manual", { ...proposal, reason_code: "no_smartphone" }),
        /limited/,
      );
      await role(manager);
    },
  );
  await t.test(
    "registration is private, idempotent and cannot activate unpaid access",
    async () => {
      const details = {
        type: "company",
        company_name: "Test Hospitality",
        business_type: "sole_proprietor",
        payments: {
          gateway: "not_yet",
          account_email: "",
          settlement_scope: "company",
        },
        consent: {
          authorized: true,
          direct_settlement: true,
          subscription: true,
        },
        owner_name: "Test Owner",
        email: "owner@example.test",
        mobile: "+919876543210",
        branches: [
          {
            name: "Test Branch",
            address: "123 Test Street",
            city: "Mumbai",
            state: "Maharashtra",
            pincode: "400001",
          },
        ],
      };
      await role(null);
      await assert.rejects(
        rpc("registration", "save", { details }),
        /permission denied/,
      );
      await role(manager);
      await assert.rejects(
        rpc("registration", "save", { details: { ...details, branches: [] } }),
        /branches/,
      );
      const saved = await rpc("registration", "save", {
        details,
        status: "active",
        monthly_price: 1,
      });
      assert.equal(saved.status, "pending_payment");
      assert.equal(saved.monthly_price, 49900);
      assert.equal(saved.payment_available, false);
      assert.equal(saved.payment_setup_status, "not_connected");
      await assert.rejects(
        rpc("registration", "save", {
          details: {
            ...details,
            consent: { ...details.consent, direct_settlement: false },
          },
        }),
        /acknowledgements/,
      );
      await assert.rejects(
        rpc("registration", "save", {
          details: {
            ...details,
            payments: { ...details.payments, gateway: "razorpay" },
          },
        }),
        /gateway account email/,
      );
      await assert.rejects(
        rpc("registration", "save", {
          details: {
            ...details,
            branches: [{ ...details.branches[0], fssai: "123" }],
          },
        }),
        /FSSAI/,
      );
      await assert.rejects(
        rpc("registration", "save", {
          details: {
            ...details,
            branches: [{ ...details.branches[0], tables: "1000" }],
          },
        }),
        /table count/,
      );
      const configured = await rpc("registration", "save", {
        details: {
          ...details,
          payments: {
            gateway: "razorpay",
            account_email: "gateway@example.test",
            settlement_scope: "branch",
            verified: true,
            secret_key: "must-not-save",
          },
          bank_number: "must-not-save",
          payment_setup_status: "verified",
        },
        status: "active",
      });
      assert.equal(configured.status, "pending_payment");
      assert.equal(configured.payment_setup_status, "not_connected");
      assert.equal(
        configured.details.payments.account_email,
        "gateway@example.test",
      );
      assert.equal(configured.details.payments.secret_key, undefined);
      assert.equal(configured.details.payments.verified, undefined);
      assert.equal(configured.details.bank_number, undefined);
      assert.ok(configured.details.consent.accepted_at);
      assert.equal(configured.details.consent.version, "2026-12-02");
      assert.equal(
        (await rpc("registration", "save", { details })).id,
        saved.id,
      );
      await role(outsider);
      assert.deepEqual(await rpc("registration", "get", {}), {});
      await assert.rejects(
        db.query("select * from dining.registrations"),
        /permission denied/,
      );
      await role(manager);
      await staff("staff", {
        data: {
          email: waiter + "@example.test",
          name: "Test Waiter",
          mobile: "+919876543210",
          contact_email: "",
          role: "waiter",
          active: true,
        },
      });
      await rpc("staff_directory", "save", {
        restaurant: r,
        user_id: waiter,
        name: "Test Waiter",
        mobile: "+919876543210",
        contact_email: "",
      });
      const directory = await rpc("staff_directory", "list", { restaurant: r });
      assert.equal(
        directory.find((x) => x.user_id === waiter).name,
        "Test Waiter",
      );
      await role(kitchen);
      await assert.rejects(
        rpc("staff_directory", "list", { restaurant: r }),
        /manager access/,
      );
      await role(kitchen);
      await assert.rejects(
        staff("staff", {
          data: {
            email: waiter + "@example.test",
            role: "manager",
            active: true,
          },
        }),
        /limited/,
      );
      await role(manager);
    },
  );
  const report = await staff("history");
  assert.equal(report.sales[0].total, 78435);
});
