import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Connectivity } from "./connectivity";

export function Portal() {
  return (
    <main className="shell portal">
      <p className="eyebrow">CYBERDINE · RESTAURANT QR</p>
      <h1>
        One restaurant.
        <br />
        Three connected spaces.
      </h1>
      <p>Choose the right space for your service.</p>
      <div className="portal-grid">
        <Link className="panel portal-card" to="/guest">
          <span aria-hidden="true">01</span>
          <h2>Guest website</h2>
          <p>Scan a table QR, explore the menu, order and follow your food.</p>
          <strong>Open guest website →</strong>
        </Link>
        <Link className="panel portal-card" to="/management">
          <span aria-hidden="true">02</span>
          <h2>Management app</h2>
          <p>
            Manage tables, confirm orders, record bills and update the menu.
          </p>
          <strong>Open management →</strong>
        </Link>
        <Link className="panel portal-card" to="/kds">
          <span aria-hidden="true">03</span>
          <h2>Kitchen display</h2>
          <p>
            A focused kitchen workspace for preparing orders and marking food
            ready.
          </p>
          <strong>Open KDS →</strong>
        </Link>
      </div>
      <p className="notice">
        Guest ordering needs your table QR and PIN. Management and kitchen staff
        sign in with their assigned accounts.
      </p>
      <div className="actions">
        <Link to="/register">Register your restaurant · ₹499/month</Link>
        <Link to="/demo/onboarding">Preview restaurant setup</Link>
        <Link to="/demo/menu">Try the browser-only demo</Link>
        <Link to="/">Restaurant welcome</Link>
      </div>
    </main>
  );
}
export function GuestEntry() {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const navigate = useNavigate();
  return (
    <>
      <Connectivity />
      <main className="shell center">
        <section className="panel login">
          <p className="eyebrow">WELCOME TO YOUR TABLE</p>
          <h1>Your menu awaits.</h1>
          <p>
            Scan the QR code on your table with your phone camera. It opens your
            table’s menu directly.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              let token = value.trim();
              try {
                token =
                  new URL(token).pathname.split("/").filter(Boolean).pop() ||
                  "";
              } catch {
                /* A raw table code is also accepted. */
              }
              if (!/^[a-f0-9]{48}$/i.test(token)) {
                setError(
                  "Enter the complete table menu link or 48-character table code.",
                );
                return;
              }
              navigate("/menu/" + token);
            }}
          >
            <label>
              Table menu link or code
              <input
                value={value}
                onChange={(e) => setValue(e.target.value)}
                required
                autoComplete="off"
                placeholder="Paste your table menu link"
              />
            </label>
            <button>Open my menu</button>
            {error && (
              <p className="notice error" role="alert">
                {error}
              </p>
            )}
          </form>
          <small>
            No guest account needed. Ask your waiter for the table PIN when
            ordering.
          </small>
        </section>
      </main>
    </>
  );
}
