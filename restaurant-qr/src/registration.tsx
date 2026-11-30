import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { db, useQuery } from "./data";
import { ErrorNote, Modal, submit, useAction } from "./ui";

type Branch = {
  name: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
};
type Details = {
  type: "restaurant" | "company";
  company_name: string;
  owner_name: string;
  email: string;
  mobile: string;
  gstin: string;
  branches: Branch[];
};
type Saved = {
  id: string;
  details: Details;
  status: string;
  monthly_price: number;
  payment_available: boolean;
};
const blankBranch = (): Branch => ({
  name: "",
  address: "",
  city: "",
  state: "",
  pincode: "",
});
const initial = (): Details => ({
  type: "restaurant",
  company_name: "",
  owner_name: "",
  email: "",
  mobile: "",
  gstin: "",
  branches: [blankBranch()],
});

export function RestaurantRegistration() {
  const [owner, setOwner] = useState("");
  const [details, setDetails] = useState<Details>(initial);
  const [review, setReview] = useState(false);
  const [saved, setSaved] = useState<Saved>();
  const [accountMessage, setAccountMessage] = useState("");
  const [accountMode, setAccountMode] = useState<"signin" | "signup">("signup");
  const action = useAction();
  const account = useAction();
  useEffect(() => {
    const sub = db?.auth.onAuthStateChange((_event, session) =>
      setOwner(session?.user.id ?? ""),
    );
    return () => sub?.data.subscription.unsubscribe();
  }, []);
  const load = useCallback(async () => {
    if (!owner || !db) return null;
    const { data, error } = await db.rpc("dining_registration", {
      action: "get",
      payload: {},
    });
    if (error) throw error;
    return data?.id ? (data as Saved) : null;
  }, [owner]);
  const existing = useQuery(load, undefined, 60000, { realtime: false });
  const record = saved || existing.data;
  const set = <K extends keyof Details>(key: K, value: Details[K]) =>
    setDetails((d) => ({ ...d, [key]: value }));
  const branch = (index: number, key: keyof Branch, value: string) =>
    setDetails((d) => ({
      ...d,
      branches: d.branches.map((b, i) =>
        i === index ? { ...b, [key]: value } : b,
      ),
    }));
  return (
    <main className="shell stack registration">
      <header className="panel">
        <p className="eyebrow">CYBERDINE FOR RESTAURANTS</p>
        <h1>Register your restaurant</h1>
        <p>
          One restaurant or a company with multiple branches. Keep all branch
          details together under your company.
        </p>
        <p>
          <strong>₹499 / month</strong> · Payment is required before activation.
        </p>
        <div className="actions">
          <Link to="/">Home</Link>
          <Link to="/management">Management sign in</Link>
        </div>
      </header>
      {!owner && (
        <section className="panel">
          <h2>
            {accountMode === "signup"
              ? "Create your owner account"
              : "Sign in to your owner account"}
          </h2>
          <p>
            Your account keeps your registration private and lets you return to
            it.
          </p>
          <form
            onSubmit={submit(
              (p) =>
                void account.run(async () => {
                  if (!db)
                    throw new Error("Registration is temporarily unavailable.");
                  const email = String(p.get("email")).trim();
                  const password = String(p.get("password"));
                  if (accountMode === "signup") {
                    const { data, error } = await db.auth.signUp({
                      email,
                      password,
                      options: {
                        emailRedirectTo: location.origin + "/register",
                      },
                    });
                    if (error) throw error;
                    setAccountMessage(
                      data.session
                        ? "Owner account created."
                        : "Check your email to verify your account, then sign in here to save your registration.",
                    );
                  } else {
                    const { error } = await db.auth.signInWithPassword({
                      email,
                      password,
                    });
                    if (error) throw error;
                    setAccountMessage("");
                  }
                }),
            )}
          >
            <label>
              Account email
              <input
                type="email"
                name="email"
                required
                maxLength={254}
                autoComplete="username"
              />
            </label>
            <label>
              Password
              <input
                type="password"
                name="password"
                required
                minLength={10}
                maxLength={128}
                autoComplete={
                  accountMode === "signup" ? "new-password" : "current-password"
                }
              />
            </label>
            <button disabled={account.busy}>
              {accountMode === "signup" ? "Create owner account" : "Sign in"}
            </button>
          </form>
          <button
            className="secondary"
            onClick={() =>
              setAccountMode(accountMode === "signup" ? "signin" : "signup")
            }
          >
            {accountMode === "signup"
              ? "Already have an account? Sign in"
              : "Create an account instead"}
          </button>
          <ErrorNote>{account.error}</ErrorNote>
          {accountMessage && <p role="status">{accountMessage}</p>}
        </section>
      )}
      {owner && (
        <p className="notice">
          Owner account signed in. You can save your registration below.
        </p>
      )}
      {record && (
        <section className="panel">
          <h2>Registration saved</h2>
          <p>Reference: {record.id.slice(0, 8)}</p>
          <p>
            {record.details.company_name || record.details.branches[0].name} ·{" "}
            {record.details.branches.length} branch
            {record.details.branches.length === 1 ? "" : "es"}
          </p>
          <p>
            <strong>Awaiting payment · not activated</strong>
          </p>
          <p>
            Payment is not available yet. Your details are saved and you have
            not been charged.
          </p>
          <button disabled>Monthly payment not available yet</button>
          <button
            className="secondary"
            onClick={() => {
              setDetails(record.details);
              setSaved(undefined);
            }}
          >
            Edit saved details
          </button>
        </section>
      )}
      <form className="stack" onSubmit={submit(() => setReview(true))}>
        <section className="panel">
          <h2>Company and owner</h2>
          <label>
            Register as
            <select
              value={details.type}
              onChange={(e) => {
                const type = e.target.value as Details["type"];
                if (type === "restaurant" && details.branches.length > 1) {
                  if (
                    !window.confirm(
                      "Switch to one restaurant and remove the extra branch details?",
                    )
                  )
                    return;
                  setDetails((d) => ({
                    ...d,
                    type,
                    branches: [d.branches[0]],
                  }));
                } else set("type", type);
              }}
            >
              <option value="restaurant">Single restaurant</option>
              <option value="company">Company with multiple branches</option>
            </select>
          </label>
          <label>
            Company name{" "}
            {details.type === "restaurant" ? "(optional)" : "(required)"}
            <input
              value={details.company_name}
              onChange={(e) => set("company_name", e.target.value)}
              required={details.type === "company"}
              minLength={2}
              maxLength={120}
              autoComplete="organization"
            />
          </label>
          <label>
            Company owner name
            <input
              value={details.owner_name}
              onChange={(e) => set("owner_name", e.target.value)}
              required
              minLength={2}
              maxLength={100}
              autoComplete="name"
            />
          </label>
          <label>
            Business email
            <input
              type="email"
              value={details.email}
              onChange={(e) => set("email", e.target.value)}
              required
              maxLength={254}
              autoComplete="email"
            />
          </label>
          <label>
            Mobile number
            <input
              type="tel"
              value={details.mobile}
              onChange={(e) => set("mobile", e.target.value)}
              required
              pattern="[+0-9 ()-]{8,20}"
              maxLength={20}
              autoComplete="tel"
              placeholder="+91 …"
            />
          </label>
          <label>
            GSTIN (optional)
            <input
              value={details.gstin}
              onChange={(e) => set("gstin", e.target.value.toUpperCase())}
              maxLength={15}
            />
          </label>
        </section>
        {details.branches.map((b, i) => (
          <section className="panel" key={i}>
            <div className="row">
              <h2>
                {details.type === "company"
                  ? `Branch ${i + 1}`
                  : "Restaurant details"}
              </h2>
              {i > 0 && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    if (
                      window.confirm(
                        "Remove this branch from the registration?",
                      )
                    )
                      set(
                        "branches",
                        details.branches.filter((_, j) => j !== i),
                      );
                  }}
                >
                  Remove branch {i + 1}
                </button>
              )}
            </div>
            <label>
              Restaurant name · branch {i + 1}
              <input
                value={b.name}
                onChange={(e) => branch(i, "name", e.target.value)}
                required
                minLength={2}
                maxLength={100}
              />
            </label>
            <label>
              Full address · branch {i + 1}
              <textarea
                value={b.address}
                onChange={(e) => branch(i, "address", e.target.value)}
                required
                minLength={5}
                maxLength={300}
                autoComplete="street-address"
              />
            </label>
            <label>
              City · branch {i + 1}
              <input
                value={b.city}
                onChange={(e) => branch(i, "city", e.target.value)}
                required
                minLength={2}
                maxLength={80}
                autoComplete="address-level2"
              />
            </label>
            <label>
              State · branch {i + 1}
              <input
                value={b.state}
                onChange={(e) => branch(i, "state", e.target.value)}
                required
                minLength={2}
                maxLength={80}
                autoComplete="address-level1"
              />
            </label>
            <label>
              PIN code · branch {i + 1}
              <input
                value={b.pincode}
                onChange={(e) => branch(i, "pincode", e.target.value)}
                required
                pattern="[1-9][0-9]{5}"
                maxLength={6}
                inputMode="numeric"
                autoComplete="postal-code"
              />
            </label>
          </section>
        ))}
        {details.type === "company" && (
          <button
            type="button"
            className="secondary"
            disabled={details.branches.length >= 100}
            onClick={() =>
              set("branches", [...details.branches, blankBranch()])
            }
          >
            Add another branch
          </button>
        )}
        <section className="panel">
          <h2>Review and payment</h2>
          <p>
            Monthly plan: ₹499. Multi-branch billing will be confirmed before
            any payment. Registration does not activate access or create a
            payment mandate.
          </p>
          <label className="check">
            <input type="checkbox" required />I am authorized to register these
            restaurants and the details are correct.
          </label>
          {!owner && <p>Sign in or create an owner account above to save.</p>}
          <button disabled={!owner || action.busy}>Review registration</button>
          <ErrorNote>{existing.error || action.error}</ErrorNote>
        </section>
      </form>
      {review && (
        <Modal
          title="Confirm restaurant registration"
          onClose={() => {
            if (!action.busy) setReview(false);
          }}
        >
          <p>
            <strong>{details.company_name || details.branches[0].name}</strong>{" "}
            · Owner: {details.owner_name}
          </p>
          <p>
            {details.email} · {details.mobile}
          </p>
          <ul>
            {details.branches.map((b, i) => (
              <li key={i}>
                {b.name} — {b.address}, {b.city}, {b.state} {b.pincode}
              </li>
            ))}
          </ul>
          <p>
            ₹499 monthly plan. Your registration stays inactive until verified
            payment. No charge will be made now.
          </p>
          <ErrorNote>{action.error}</ErrorNote>
          <button
            disabled={action.busy}
            onClick={() =>
              void action.run(
                async () => {
                  if (!db) throw new Error("Registration is unavailable.");
                  const { data, error } = await db.rpc("dining_registration", {
                    action: "save",
                    payload: { details },
                  });
                  if (error) throw error;
                  return data as Saved;
                },
                (result) => {
                  setSaved(result);
                  setReview(false);
                  existing.refresh();
                  window.scrollTo({ top: 0, behavior: "smooth" });
                },
              )
            }
          >
            {action.busy ? "Saving…" : "Confirm and save registration"}
          </button>
        </Modal>
      )}
    </main>
  );
}
