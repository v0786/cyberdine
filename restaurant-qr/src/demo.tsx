import { useState } from "react";
import { Link, NavLink, Navigate, Route, Routes } from "react-router-dom";
import "./demo.css";

type Dish = {
  id: number;
  name: string;
  category: string;
  price: number;
  description: string;
  symbol: string;
  available: boolean;
};
type Order = {
  id: string;
  table: number;
  created: string;
  status: "New" | "Preparing" | "Ready" | "Served";
  items: { name: string; price: number; quantity: number }[];
  notes: string;
};
type State = { version: 1; dishes: Dish[]; orders: Order[] };
const initial: State = {
  version: 1,
  orders: [],
  dishes: [
    {
      id: 1,
      name: "Smoky Paneer Tikka",
      category: "Starters",
      price: 280,
      description: "Tandoor roasted paneer, peppers & mint chutney",
      symbol: "🍢",
      available: true,
    },
    {
      id: 2,
      name: "Crispy Corn",
      category: "Starters",
      price: 190,
      description: "Golden corn, fresh herbs & a little heat",
      symbol: "🌽",
      available: true,
    },
    {
      id: 3,
      name: "Butter Chicken",
      category: "Mains",
      price: 360,
      description: "Slow cooked tomato gravy & tender chicken",
      symbol: "🍛",
      available: true,
    },
    {
      id: 4,
      name: "Dal Makhani",
      category: "Mains",
      price: 240,
      description: "Black lentils simmered overnight, finished with cream",
      symbol: "🥘",
      available: true,
    },
    {
      id: 5,
      name: "Garlic Naan",
      category: "Breads",
      price: 70,
      description: "Fresh from the tandoor with garlic butter",
      symbol: "🫓",
      available: true,
    },
    {
      id: 6,
      name: "Mango Lassi",
      category: "Drinks",
      price: 140,
      description: "Alphonso mango, yogurt & cardamom",
      symbol: "🥭",
      available: true,
    },
  ],
};
const key = "cyberdine-demo-v1";
const currency = (n: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(n);
const total = (o: Order) =>
  o.items.reduce((n, x) => n + x.price * x.quantity, 0);
function read(): State {
  try {
    const value = JSON.parse(
      sessionStorage.getItem(key) || "null",
    ) as State | null;
    if (
      value?.version === 1 &&
      Array.isArray(value.dishes) &&
      Array.isArray(value.orders)
    )
      return value;
  } catch {
    /* Storage is optional for the demo. */
  }
  return initial;
}
export function DemoApp() {
  const [state, setState] = useState(read);
  const [notice, setNotice] = useState("");
  function save(next: State) {
    setState(next);
    try {
      sessionStorage.setItem(key, JSON.stringify(next));
    } catch {
      setNotice(
        "Browser storage is unavailable. This demo will reset on refresh.",
      );
    }
  }
  const active = state.orders.filter((o) => o.status !== "Served").length;
  return (
    <div className="dine-app">
      <aside className="dine-sidebar">
        <Link to="/demo/menu" className="dine-logo">
          <span>◈</span> cyberdine<small>RESTAURANT WORKSPACE</small>
        </Link>
        <p className="dine-overline">YOUR RESTAURANT</p>
        <nav aria-label="App screens">
          <NavLink to="/demo/menu">
            <span>▦</span> Menu
          </NavLink>
          <NavLink to="/demo/kds">
            <span>▤</span> KDS <b>{active}</b>
          </NavLink>
          <NavLink to="/demo/management">
            <span>◫</span> Management
          </NavLink>
        </nav>
        <div className="dine-sidebar-bottom">
          <strong>The Courtyard</strong>
          <small>Mumbai · Demo restaurant</small>
          <Link to="/login">Staff sign in ↗</Link>
          <Link to="/">Back to welcome</Link>
        </div>
      </aside>
      <div className="dine-body">
        <header className="dine-topbar">
          <span>
            <i /> Restaurant workspace
          </span>
          <span className="dine-demo-label">Interactive demo</span>
        </header>
        <main className="dine-content">
          <p className="dine-demo-note">
            Demo data stays in this browser tab. Live staff operations use the
            separate authenticated workspace.
          </p>
          <p role="status">{notice}</p>
          <Routes>
            <Route
              path="menu"
              element={
                <Menu
                  dishes={state.dishes}
                  onOrder={(order) => {
                    save({ ...state, orders: [order, ...state.orders] });
                    setNotice(
                      "Order sent to KDS. Open KDS to start preparing it.",
                    );
                  }}
                />
              }
            />
            <Route
              path="kds"
              element={
                <Kitchen
                  orders={state.orders}
                  update={(id, status) =>
                    save({
                      ...state,
                      orders: state.orders.map((o) =>
                        o.id === id ? { ...o, status } : o,
                      ),
                    })
                  }
                />
              }
            />
            <Route
              path="management"
              element={
                <Management
                  state={state}
                  toggle={(id) =>
                    save({
                      ...state,
                      dishes: state.dishes.map((d) =>
                        d.id === id ? { ...d, available: !d.available } : d,
                      ),
                    })
                  }
                  reset={() => {
                    if (
                      window.confirm(
                        "Reset all demo orders and menu availability?",
                      )
                    ) {
                      save(initial);
                      setNotice("Demo reset.");
                    }
                  }}
                />
              }
            />
            <Route path="*" element={<Navigate to="/demo/menu" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}
function Menu({
  dishes,
  onOrder,
}: {
  dishes: Dish[];
  onOrder: (o: Order) => void;
}) {
  const [category, setCategory] = useState("All dishes");
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<Record<number, number>>({});
  const [table, setTable] = useState(1);
  const [notes, setNotes] = useState("");
  const lines = dishes.filter((d) => cart[d.id]);
  const subtotal = lines.reduce((n, d) => n + d.price * cart[d.id], 0);
  const unavailable = lines.some((d) => !d.available);
  function quantity(id: number, change: number) {
    setCart((c) => ({
      ...c,
      [id]: Math.max(0, Math.min(20, (c[id] || 0) + change)),
    }));
  }
  return (
    <>
      <div className="dine-title">
        <div>
          <p className="dine-overline">FRESHLY MADE, THOUGHTFULLY SERVED</p>
          <h1>Something for every craving.</h1>
          <p>Explore the menu. Find your favourite.</p>
        </div>
        <span className="dine-pill">
          Dine in · Table {table.toString().padStart(2, "0")}
        </span>
      </div>
      <div className="dine-menu-layout">
        <section>
          <label className="dine-search">
            Search the menu
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Try paneer, naan, lassi…"
            />
          </label>
          <div className="dine-categories" aria-label="Dish categories">
            {["All dishes", "Starters", "Mains", "Breads", "Drinks"].map(
              (c) => (
                <button
                  key={c}
                  aria-pressed={category === c}
                  onClick={() => setCategory(c)}
                >
                  {c}
                </button>
              ),
            )}
          </div>
          <div className="dine-dishes">
            {dishes
              .filter(
                (d) =>
                  (category === "All dishes" || d.category === category) &&
                  (d.name + d.description)
                    .toLowerCase()
                    .includes(search.toLowerCase()),
              )
              .map((d) => (
                <article key={d.id} className="dine-dish">
                  <div
                    className={`dine-food dine-food-${d.id}`}
                    aria-hidden="true"
                  >
                    {d.symbol}
                    <span>{d.category}</span>
                  </div>
                  <div className="dine-dish-copy">
                    <small>
                      {d.id === 3 ? "● NON-VEGETARIAN" : "● VEGETARIAN"}
                    </small>
                    <h2>{d.name}</h2>
                    <p>{d.description}</p>
                    <div className="dine-row">
                      <strong>{currency(d.price)}</strong>
                      <button
                        disabled={!d.available || cart[d.id] >= 20}
                        onClick={() => quantity(d.id, 1)}
                        aria-label={`Add ${d.name}`}
                      >
                        {d.available ? "+ Add" : "Sold out"}
                      </button>
                    </div>
                  </div>
                </article>
              ))}
          </div>
          {!dishes.some(
            (d) =>
              (category === "All dishes" || d.category === category) &&
              (d.name + d.description)
                .toLowerCase()
                .includes(search.toLowerCase()),
          ) && <p className="dine-empty">No dishes match your search.</p>}
        </section>
        <aside className="dine-cart">
          <p className="dine-overline">GOOD FOOD AWAITS</p>
          <h2>Your order</h2>
          <label>
            Table
            <select
              value={table}
              onChange={(e) => setTable(Number(e.target.value))}
            >
              {Array.from({ length: 10 }, (_, i) => (
                <option key={i} value={i + 1}>
                  Table {String(i + 1).padStart(2, "0")}
                </option>
              ))}
            </select>
          </label>
          {lines.length ? (
            lines.map((d) => (
              <div className="dine-cart-line" key={d.id}>
                <strong>{d.name}</strong>
                <div className="dine-row">
                  <div className="dine-counter">
                    <button
                      aria-label={`Remove one ${d.name}`}
                      onClick={() => quantity(d.id, -1)}
                    >
                      −
                    </button>
                    <span>{cart[d.id]}</span>
                    <button
                      aria-label={`Add one ${d.name}`}
                      disabled={!d.available || cart[d.id] >= 20}
                      onClick={() => quantity(d.id, 1)}
                    >
                      +
                    </button>
                  </div>
                  <span>{currency(d.price * cart[d.id])}</span>
                </div>
              </div>
            ))
          ) : (
            <p className="dine-empty">
              Your table's next favourite is a tap away. Add a dish to begin.
            </p>
          )}
          <label>
            Kitchen notes
            <textarea
              maxLength={200}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Allergies or cooking preferences"
            />
          </label>
          <div className="dine-row dine-total">
            <span>Subtotal</span>
            <strong>{currency(subtotal)}</strong>
          </div>
          <small>Demo prices. Taxes and payment are not collected.</small>
          {unavailable && (
            <p role="alert">Remove sold-out dishes before ordering.</p>
          )}
          <button
            className="dine-primary"
            disabled={!lines.length || unavailable}
            onClick={() => {
              onOrder({
                id: crypto.randomUUID(),
                table,
                created: new Date().toISOString(),
                status: "New",
                items: lines.map((d) => ({
                  name: d.name,
                  price: d.price,
                  quantity: cart[d.id],
                })),
                notes,
              });
              setCart({});
              setNotes("");
            }}
          >
            Send order to kitchen →
          </button>
        </aside>
      </div>
    </>
  );
}
function Kitchen({
  orders,
  update,
}: {
  orders: Order[];
  update: (id: string, status: Order["status"]) => void;
}) {
  const [table, setTable] = useState("All tables");
  const filtered = orders.filter(
    (o) => table === "All tables" || o.table === Number(table),
  );
  return (
    <>
      <div className="dine-title">
        <div>
          <p className="dine-overline">KITCHEN DISPLAY SYSTEM</p>
          <h1>Every ticket. In sync.</h1>
          <p>Move each order from the first flame to the final plate.</p>
        </div>
        <label>
          Filter by table
          <select value={table} onChange={(e) => setTable(e.target.value)}>
            <option>All tables</option>
            {Array.from({ length: 10 }, (_, i) => (
              <option key={i} value={i + 1}>
                Table {i + 1}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="dine-board">
        {(["New", "Preparing", "Ready"] as const).map((status, i) => (
          <section key={status} className="dine-column">
            <h2>
              <span className={`dine-dot dot-${i}`} />
              {status}
              <b>{filtered.filter((o) => o.status === status).length}</b>
            </h2>
            {filtered
              .filter((o) => o.status === status)
              .map((o) => (
                <article className="dine-ticket" key={o.id}>
                  <div className="dine-row">
                    <strong>Table {String(o.table).padStart(2, "0")}</strong>
                    <small>#{o.id.slice(0, 6)}</small>
                  </div>
                  <small>
                    Received{" "}
                    {new Date(o.created).toLocaleTimeString("en-IN", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </small>
                  <ul>
                    {o.items.map((x, n) => (
                      <li key={n}>
                        <b>{x.quantity}×</b> {x.name}
                      </li>
                    ))}
                  </ul>
                  {o.notes && <p className="dine-notes">{o.notes}</p>}
                  <button
                    className="dine-primary"
                    onClick={() =>
                      update(
                        o.id,
                        (["Preparing", "Ready", "Served"] as const)[i],
                      )
                    }
                  >
                    {["Start preparing", "Mark ready", "Mark served"][i]} →
                  </button>
                </article>
              ))}
            {!filtered.some((o) => o.status === status) && (
              <p className="dine-empty">No {status.toLowerCase()} tickets.</p>
            )}
          </section>
        ))}
      </div>
    </>
  );
}
function Management({
  state,
  toggle,
  reset,
}: {
  state: State;
  toggle: (id: number) => void;
  reset: () => void;
}) {
  const served = state.orders.filter((o) => o.status === "Served");
  return (
    <>
      <div className="dine-title">
        <div>
          <p className="dine-overline">RESTAURANT MANAGEMENT</p>
          <h1>The bigger picture.</h1>
          <p>Your service, orders and menu in one place.</p>
        </div>
        <button onClick={reset}>Reset demo</button>
      </div>
      <div className="dine-metrics">
        {[
          [
            "Total ordered value",
            currency(state.orders.reduce((n, o) => n + total(o), 0)),
          ],
          ["Active orders", state.orders.length - served.length],
          ["Served orders", served.length],
          [
            "Available dishes",
            `${state.dishes.filter((d) => d.available).length} / ${state.dishes.length}`,
          ],
        ].map(([label, value]) => (
          <article key={label} className="dine-metric">
            <p>{label}</p>
            <strong>{value}</strong>
          </article>
        ))}
      </div>
      <p className="dine-demo-note">
        Order value is not collected revenue or profit. Payments and operating
        costs are not tracked in this demo.
      </p>
      <section className="dine-panel">
        <h2>Recent orders</h2>
        {state.orders.length ? (
          <div className="dine-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Table</th>
                  <th>Items</th>
                  <th>Value</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {state.orders.map((o) => (
                  <tr key={o.id}>
                    <td>#{o.id.slice(0, 6)}</td>
                    <td>Table {o.table}</td>
                    <td>
                      {o.items
                        .map((x) => `${x.quantity}× ${x.name}`)
                        .join(", ")}
                    </td>
                    <td>{currency(total(o))}</td>
                    <td>
                      <span className="dine-pill">{o.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="dine-empty">
            No orders yet. Place your first order from Menu.
          </p>
        )}
      </section>
      <section className="dine-panel">
        <h2>Menu availability</h2>
        <p>Sold-out dishes are disabled immediately in the demo menu.</p>
        <div className="dine-availability">
          {state.dishes.map((d) => (
            <div key={d.id} className="dine-row">
              <div>
                <strong>{d.name}</strong>
                <small>
                  {currency(d.price)} · {d.category}
                </small>
              </div>
              <button
                role="switch"
                aria-checked={d.available}
                aria-label={`${d.name} availability`}
                onClick={() => toggle(d.id)}
              >
                {d.available ? "Available ✓" : "Sold out"}
              </button>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
