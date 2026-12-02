import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { db, useQuery } from "./data";
import { ErrorNote, Modal, submit, useAction } from "./ui";

type Branch = {
  name: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  contact_mobile: string;
  tables: string;
  fssai: string;
};
type Details = {
  type: "restaurant" | "company";
  company_name: string;
  owner_name: string;
  email: string;
  mobile: string;
  gstin: string;
  business_type: string;
  branches: Branch[];
  payments: {
    gateway: "not_yet" | "razorpay" | "cashfree" | "other";
    account_email: string;
    settlement_scope: "company" | "branch";
  };
  consent: {
    authorized: boolean;
    direct_settlement: boolean;
    subscription: boolean;
  };
};
type Saved = {
  id: string;
  details: Details;
  status: string;
  monthly_price: number;
  payment_available: boolean;
  payment_setup_status?: string;
  subscription_status?: string;
};
const blankBranch = (): Branch => ({
  name: "",
  address: "",
  city: "",
  state: "",
  pincode: "",
  contact_mobile: "",
  tables: "",
  fssai: "",
});
const initial = (): Details => ({
  type: "restaurant",
  company_name: "",
  owner_name: "",
  email: "",
  mobile: "",
  gstin: "",
  business_type: "sole_proprietor",
  branches: [blankBranch()],
  payments: {
    gateway: "not_yet",
    account_email: "",
    settlement_scope: "company",
  },
  consent: { authorized: false, direct_settlement: false, subscription: false },
});
const steps = ["Business", "Branches", "Payments", "Review"];
function restore(d: Details): Details {
  const defaults = initial();
  return {
    ...defaults,
    ...d,
    branches: d.branches.map((b) => ({ ...blankBranch(), ...b })),
    payments: { ...defaults.payments, ...d.payments },
    consent: defaults.consent,
  };
}

export function RestaurantRegistration({
  preview = false,
}: {
  preview?: boolean;
}) {
  const [owner, setOwner] = useState(preview ? "preview" : "");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [details, setDetails] = useState<Details>(initial);
  const [step, setStep] = useState(0);
  const [review, setReview] = useState(false);
  const [saved, setSaved] = useState<Saved>();
  const [editing, setEditing] = useState(false);
  const [accountMessage, setAccountMessage] = useState("");
  const [accountMode, setAccountMode] = useState<"signin" | "signup">("signup");
  const heading = useRef<HTMLHeadingElement>(null);
  const identity = useRef("");
  const action = useAction(),
    account = useAction();
  useEffect(() => {
    if (preview) return;
    const sub = db?.auth.onAuthStateChange((_event, session) => {
      const nextOwner = session?.user.id ?? "";
      if (identity.current === nextOwner) return;
      identity.current = nextOwner;
      setOwner(nextOwner);
      setOwnerEmail(session?.user.email ?? "");
      setSaved(undefined);
      setDetails(initial());
      setEditing(false);
      setReview(false);
      setStep(0);
    });
    return () => sub?.data.subscription.unsubscribe();
  }, [preview]);
  const load = useCallback(async () => {
    if (preview || !owner || !db) return null;
    const { data, error } = await db.rpc("dining_registration", {
      action: "get",
      payload: {},
    });
    if (error) throw error;
    return data?.id ? (data as Saved) : null;
  }, [owner, preview]);
  const existing = useQuery(load, owner, 60000, { realtime: false });
  const record = owner ? saved || existing.data : undefined;
  const set = <K extends keyof Details>(key: K, value: Details[K]) =>
    setDetails((d) => ({ ...d, [key]: value }));
  const branch = (index: number, key: keyof Branch, value: string) =>
    setDetails((d) => ({
      ...d,
      branches: d.branches.map((b, i) =>
        i === index ? { ...b, [key]: value } : b,
      ),
    }));
  const move = (next: number) => {
    setStep(next);
    requestAnimationFrame(() => heading.current?.focus());
  };
  const showForm = !record || editing;
  return (
    <main className="shell stack registration">
      <header className="panel onboarding-hero">
        <p className="eyebrow">CYBERDINE FOR RESTAURANTS</p>
        <h1>
          Your restaurant.
          <br />
          Ready for its next chapter.
        </h1>
        <p>
          Set up your business, add your branches and prepare to accept guest
          payments directly.
        </p>
        <div className="onboarding-price">
          <strong>
            ₹499 <span>/ month</span>
          </strong>
          <small>
            Subscription paid to Cyberdine · Food bills paid to your restaurant
          </small>
        </div>
        <ul className="onboarding-benefits">
          <li>One menu for every table</li>
          <li>Orders connected to your kitchen</li>
          <li>Guest payments to your restaurant</li>
        </ul>
        <div className="actions">
          <Link to="/">Home</Link>
          <Link to="/management">Management sign in</Link>
        </div>
      </header>
      <div className="onboarding-content stack">
        {preview && (
          <section className="notice onboarding-preview" role="note">
            <strong>Interactive frontend preview</strong>
            <p>
              Explore every onboarding screen. No account is created, details
              are not saved and no payment is taken.
            </p>
            <Link to="/register">Start real registration →</Link>
          </section>
        )}
        {!owner && (
          <section className="panel stack">
            <div className="row">
              <p className="eyebrow">START HERE · OWNER ACCOUNT</p>
              <span className="onboarding-tag">Restaurant owner</span>
            </div>
            <h2>
              {accountMode === "signup"
                ? "Create your owner account"
                : "Sign in to your owner account"}
            </h2>
            <p>
              Your registration is private. Use your business email so you can
              return and finish setup.
            </p>
            <form
              onSubmit={submit(
                (p) =>
                  void account.run(async () => {
                    if (!db)
                      throw new Error(
                        "Registration is temporarily unavailable.",
                      );
                    const email = String(p.get("email")).trim(),
                      password = String(p.get("password"));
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
                    accountMode === "signup"
                      ? "new-password"
                      : "current-password"
                  }
                />
              </label>
              <button disabled={account.busy}>
                {account.busy
                  ? "Please wait…"
                  : accountMode === "signup"
                    ? "Create owner account"
                    : "Sign in"}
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
            <div className="onboarding-explore">
              <strong>Want to explore first?</strong>
              <p>
                Walk through business, branch and payment setup before creating
                your account.
              </p>
              <Link to="/demo/onboarding">Preview restaurant setup →</Link>
            </div>
          </section>
        )}
        {owner && !preview && (
          <div className="panel row">
            <p>Owner account: {ownerEmail}</p>
            <button
              type="button"
              className="secondary"
              disabled={account.busy || action.busy}
              onClick={() => {
                if (
                  (!record || editing) &&
                  !window.confirm("Sign out and discard unsaved changes?")
                )
                  return;
                void account.run(async () => {
                  const { error } = await db!.auth.signOut();
                  if (error) throw error;
                });
              }}
            >
              Sign out
            </button>
            <ErrorNote>{account.error}</ErrorNote>
          </div>
        )}
        <ErrorNote>{existing.error}</ErrorNote>
        {owner && existing.loading && (
          <p role="status">Loading your registration…</p>
        )}
        {preview && saved && !editing && (
          <section className="panel stack" aria-label="Preview complete">
            <p className="eyebrow">PREVIEW COMPLETE</p>
            <h2>Your setup preview is ready</h2>
            <p>
              {saved.details.company_name || saved.details.branches[0].name} ·{" "}
              {saved.details.branches.length} branch(es)
            </p>
            <p>
              You have explored the full onboarding flow. Nothing has been
              registered or charged.
            </p>
            <div className="actions">
              <Link className="button" to="/register">
                Create owner account
              </Link>
              <button
                className="secondary"
                onClick={() => {
                  setEditing(true);
                  move(0);
                }}
              >
                Edit preview
              </button>
            </div>
          </section>
        )}
        {owner && !preview && !existing.loading && record && !editing && (
          <section className="panel stack" aria-label="Registration progress">
            <p className="eyebrow">YOUR ONBOARDING</p>
            <h2>Registration saved</h2>
            <p>Reference: {record.id.slice(0, 8)}</p>
            <p>
              {record.details.company_name || record.details.branches[0].name} ·{" "}
              {record.details.branches.length} branch
              {record.details.branches.length === 1 ? "" : "es"}
            </p>
            <strong>
              {record.status === "active"
                ? "Restaurant activated"
                : record.status === "cancelled"
                  ? "Registration cancelled"
                  : "Awaiting payment · not activated"}
            </strong>
            <ol className="onboarding-checklist">
              <li>
                <strong>Business and branch details saved</strong>
                <small>
                  Your owner account can return here to review them.
                </small>
              </li>
              <li>
                <strong>
                  Restaurant payments ·{" "}
                  {record.payment_setup_status === "verified"
                    ? "verified"
                    : "setup pending"}
                </strong>
                <small>
                  Guest payments will go directly to your restaurant after
                  gateway connection and verification.
                </small>
              </li>
              <li>
                <strong>
                  Cyberdine subscription ·{" "}
                  {record.subscription_status === "active"
                    ? "active"
                    : "payment pending"}
                </strong>
                <small>
                  ₹499/month. Multi-branch pricing must be confirmed before
                  payment.
                </small>
              </li>
              <li>
                <strong>Launch checklist</strong>
                <small>
                  After activation: add your menu, confirm tables and QR codes,
                  add staff and test an order.
                </small>
              </li>
            </ol>
            {!record.payment_available && (
              <>
                <p>
                  Payment is not available yet. Your details are saved and you
                  have not been charged. We will ask you to connect your gateway
                  and complete verification before accepting guest payments.
                </p>
                <button disabled>Monthly payment not available yet</button>
              </>
            )}
            {record.status === "pending_payment" && (
              <button
                className="secondary"
                onClick={() => {
                  setDetails(restore(record.details));
                  setEditing(true);
                  move(0);
                }}
              >
                Edit saved details
              </button>
            )}
          </section>
        )}
        {owner && !existing.loading && !existing.error && showForm && (
          <>
            <nav aria-label="Registration steps">
              <ol className="onboarding-steps">
                {steps.map((label, i) => (
                  <li
                    key={label}
                    aria-current={step === i ? "step" : undefined}
                  >
                    <span>{i < step ? "✓" : i + 1}</span>
                    {label}
                  </li>
                ))}
              </ol>
            </nav>
            <form
              className="stack"
              onSubmit={submit(() =>
                step < 3 ? move(step + 1) : setReview(true),
              )}
            >
              <section className="panel stack">
                <div className="row">
                  <p className="eyebrow">STEP {step + 1} OF 4</p>
                  <span className="onboarding-tag">
                    {preview ? "Preview" : "Owner setup"}
                  </span>
                </div>
                <progress
                  className="onboarding-progress"
                  max={4}
                  value={step + 1}
                  aria-label="Onboarding progress"
                />
                <h2 tabIndex={-1} ref={heading}>
                  {
                    [
                      "Tell us about your business",
                      "Where do you serve?",
                      "How you will receive payments",
                      "Review your restaurant setup",
                    ][step]
                  }
                </h2>
                {step === 0 && (
                  <>
                    {preview && (
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => {
                          setDetails({
                            ...initial(),
                            owner_name: "Demo Owner",
                            email: "owner@example.test",
                            mobile: "9876543210",
                            branches: [
                              {
                                ...blankBranch(),
                                name: "Olive Table — Demo",
                                address: "24 Example Road",
                                city: "Mumbai",
                                state: "Maharashtra",
                                pincode: "400001",
                                tables: "12",
                              },
                            ],
                          });
                        }}
                      >
                        Use sample restaurant
                      </button>
                    )}
                    <label>
                      Register as
                      <select
                        value={details.type}
                        onChange={(e) => {
                          const type = e.target.value as Details["type"];
                          if (
                            type === "restaurant" &&
                            details.branches.length > 1
                          ) {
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
                              payments: {
                                ...d.payments,
                                settlement_scope: "company",
                              },
                            }));
                          } else set("type", type);
                        }}
                      >
                        <option value="restaurant">Single restaurant</option>
                        <option value="company">
                          Company with multiple branches
                        </option>
                      </select>
                    </label>
                    <label>
                      Company name{" "}
                      {details.type === "restaurant"
                        ? "(optional)"
                        : "(required)"}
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
                      Business structure
                      <select
                        value={details.business_type}
                        onChange={(e) => set("business_type", e.target.value)}
                      >
                        <option value="sole_proprietor">Sole proprietor</option>
                        <option value="partnership">Partnership</option>
                        <option value="llp">
                          Limited liability partnership (LLP)
                        </option>
                        <option value="private_limited">
                          Private limited company
                        </option>
                        <option value="other">Other</option>
                      </select>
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
                        pattern="(\+91[ -]?)?[6-9][0-9]{9}"
                        maxLength={15}
                        autoComplete="tel"
                        placeholder="9876543210 or +919876543210"
                      />
                    </label>
                    <label>
                      GSTIN (optional)
                      <input
                        value={details.gstin}
                        onChange={(e) =>
                          set("gstin", e.target.value.toUpperCase())
                        }
                        pattern="[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]"
                        maxLength={15}
                      />
                    </label>
                  </>
                )}
                {step === 1 && (
                  <>
                    <p>
                      Add a separate entry for every location. Branches stay
                      together under your company.
                    </p>
                    {details.branches.map((b, i) => (
                      <fieldset className="onboarding-branch stack" key={i}>
                        <legend>
                          {details.type === "company"
                            ? `Branch ${i + 1}`
                            : "Restaurant details"}
                        </legend>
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
                            onChange={(e) =>
                              branch(i, "address", e.target.value)
                            }
                            required
                            minLength={5}
                            maxLength={300}
                            autoComplete="street-address"
                          />
                        </label>
                        <div className="onboarding-grid">
                          <label>
                            City · branch {i + 1}
                            <input
                              value={b.city}
                              onChange={(e) =>
                                branch(i, "city", e.target.value)
                              }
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
                              onChange={(e) =>
                                branch(i, "state", e.target.value)
                              }
                              required
                              minLength={2}
                              maxLength={80}
                              autoComplete="address-level1"
                            />
                          </label>
                        </div>
                        <div className="onboarding-grid">
                          <label>
                            PIN code · branch {i + 1}
                            <input
                              value={b.pincode}
                              onChange={(e) =>
                                branch(i, "pincode", e.target.value)
                              }
                              required
                              pattern="[1-9][0-9]{5}"
                              maxLength={6}
                              inputMode="numeric"
                              autoComplete="postal-code"
                            />
                          </label>
                          <label>
                            Restaurant mobile (optional) · branch {i + 1}
                            <input
                              type="tel"
                              value={b.contact_mobile}
                              onChange={(e) =>
                                branch(i, "contact_mobile", e.target.value)
                              }
                              pattern="(\+91[ -]?)?[6-9][0-9]{9}"
                              maxLength={15}
                            />
                          </label>
                        </div>
                        <div className="onboarding-grid">
                          <label>
                            Number of tables (optional) · branch {i + 1}
                            <input
                              type="number"
                              min="1"
                              max="999"
                              step="1"
                              value={b.tables}
                              onChange={(e) =>
                                branch(i, "tables", e.target.value)
                              }
                            />
                          </label>
                          <label>
                            FSSAI number (optional) · branch {i + 1}
                            <input
                              value={b.fssai}
                              onChange={(e) =>
                                branch(i, "fssai", e.target.value)
                              }
                              pattern="[0-9]{14}"
                              maxLength={14}
                              inputMode="numeric"
                            />
                          </label>
                        </div>
                      </fieldset>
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
                  </>
                )}
                {step === 2 && (
                  <>
                    <div className="onboarding-payment">
                      <strong>Guest → Your restaurant</strong>
                      <p>
                        Each food bill will be paid into the restaurant’s
                        connected payment account. Cyberdine does not collect
                        the food bill into its subscription account.
                      </p>
                    </div>
                    <label>
                      Do you have a payment gateway account?
                      <select
                        value={details.payments.gateway}
                        onChange={(e) =>
                          set("payments", {
                            ...details.payments,
                            gateway: e.target
                              .value as Details["payments"]["gateway"],
                            account_email: "",
                          })
                        }
                      >
                        <option value="not_yet">
                          No account yet — set up later
                        </option>
                        <option value="razorpay">Razorpay</option>
                        <option value="cashfree">Cashfree</option>
                        <option value="other">Another gateway</option>
                      </select>
                    </label>
                    {details.payments.gateway !== "not_yet" && (
                      <label>
                        Gateway account email
                        <input
                          type="email"
                          value={details.payments.account_email}
                          required
                          maxLength={254}
                          onChange={(e) =>
                            set("payments", {
                              ...details.payments,
                              account_email: e.target.value,
                            })
                          }
                        />
                        <small>
                          This records your setup details; it does not connect
                          or verify the account.
                        </small>
                      </label>
                    )}
                    {details.type === "company" && (
                      <label>
                        Where should branch payments go?
                        <select
                          value={details.payments.settlement_scope}
                          onChange={(e) =>
                            set("payments", {
                              ...details.payments,
                              settlement_scope: e.target.value as
                                "company" | "branch",
                            })
                          }
                        >
                          <option value="company">
                            One company payment account
                          </option>
                          <option value="branch">
                            A separate payment account for each branch
                          </option>
                        </select>
                      </label>
                    )}
                    <aside className="notice">
                      <strong>
                        Next: connect and verify your payment account
                      </strong>
                      <p>
                        You can save now without a gateway. Once gateway
                        connection is available, complete the provider’s
                        business and bank verification. Payments remain
                        unavailable until verified.
                      </p>
                      <p>
                        Keep your business registration, PAN and bank proof
                        ready for the gateway. Do not enter bank numbers, card
                        details, passwords or secret API keys here.
                      </p>
                    </aside>
                    <div className="onboarding-payment">
                      <strong>Restaurant → Cyberdine · ₹499/month</strong>
                      <p>
                        The subscription is a separate payment. Saving this form
                        does not charge you or enable automatic renewals.
                        Multi-branch pricing will be confirmed before checkout.
                      </p>
                    </div>
                  </>
                )}
                {step === 3 && (
                  <>
                    <div className="onboarding-summary">
                      <h3>
                        {details.company_name || details.branches[0].name}
                      </h3>
                      <p>
                        {details.owner_name} · {details.email} ·{" "}
                        {details.mobile}
                      </p>
                      <p>
                        Business structure:{" "}
                        {details.business_type.replaceAll("_", " ")}
                        {details.gstin ? ` · GSTIN: ${details.gstin}` : ""}
                      </p>
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => move(0)}
                      >
                        Edit business
                      </button>
                    </div>
                    {details.branches.map((b, i) => (
                      <div className="onboarding-summary" key={i}>
                        <h3>{b.name}</h3>
                        <p>
                          {b.address}, {b.city}, {b.state} {b.pincode}
                        </p>
                        <p>
                          {b.contact_mobile && `Mobile: ${b.contact_mobile} · `}
                          {b.tables
                            ? `${b.tables} tables`
                            : "Table count to be set up later"}
                          {b.fssai ? ` · FSSAI: ${b.fssai}` : ""}
                        </p>
                      </div>
                    ))}
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => move(1)}
                    >
                      Edit branches
                    </button>
                    <div className="onboarding-summary">
                      <h3>Payments and subscription</h3>
                      <p>
                        Gateway:{" "}
                        {details.payments.gateway === "not_yet"
                          ? "Set up later"
                          : details.payments.gateway}
                        {details.payments.account_email
                          ? ` · ${details.payments.account_email}`
                          : ""}
                      </p>
                      <p>
                        Food bills go directly to{" "}
                        {details.payments.settlement_scope === "branch"
                          ? "each branch’s payment account"
                          : "your restaurant / company payment account"}{" "}
                        after verification.
                      </p>
                      <p>
                        Cyberdine: ₹499/month.{" "}
                        {details.branches.length > 1
                          ? "Multi-branch pricing pending confirmation."
                          : "Subscription payment pending."}
                      </p>
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => move(2)}
                      >
                        Edit payment setup
                      </button>
                    </div>
                    <label className="check">
                      <input
                        type="checkbox"
                        required
                        checked={details.consent.authorized}
                        onChange={(e) =>
                          set("consent", {
                            ...details.consent,
                            authorized: e.target.checked,
                          })
                        }
                      />
                      I am authorized to register these restaurants and the
                      details are correct.
                    </label>
                    <label className="check">
                      <input
                        type="checkbox"
                        required
                        checked={details.consent.direct_settlement}
                        onChange={(e) =>
                          set("consent", {
                            ...details.consent,
                            direct_settlement: e.target.checked,
                          })
                        }
                      />
                      I understand guest payments go directly to the restaurant
                      after gateway connection and verification.
                    </label>
                    <label className="check">
                      <input
                        type="checkbox"
                        required
                        checked={details.consent.subscription}
                        onChange={(e) =>
                          set("consent", {
                            ...details.consent,
                            subscription: e.target.checked,
                          })
                        }
                      />
                      I understand the ₹499 monthly subscription is separate and
                      no payment or automatic renewal is authorized by this
                      form.
                    </label>
                  </>
                )}
                <ErrorNote>{action.error}</ErrorNote>
                <div className="actions onboarding-navigation">
                  {step > 0 && (
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => move(step - 1)}
                    >
                      Back
                    </button>
                  )}
                  <button disabled={action.busy}>
                    {step === 3 ? "Review registration" : "Continue"}
                  </button>
                </div>
                <small>
                  {preview
                    ? "Preview only. Nothing is saved or charged."
                    : "Details are saved when you confirm the final review."}
                </small>
              </section>
            </form>
          </>
        )}
        {review && (
          <Modal
            title="Confirm restaurant registration"
            onClose={() => {
              if (!action.busy) setReview(false);
            }}
          >
            <p>
              <strong>
                {details.company_name || details.branches[0].name}
              </strong>{" "}
              · {details.branches.length} branch
              {details.branches.length === 1 ? "" : "es"}
            </p>
            <p>
              ₹499 monthly plan. Your registration stays inactive until verified
              subscription payment. Guest payments require a verified restaurant
              gateway account. No charge will be made now.
            </p>
            <ErrorNote>{action.error}</ErrorNote>
            <button
              disabled={action.busy}
              onClick={() =>
                void action.run(
                  async () => {
                    if (preview)
                      return {
                        id: "preview",
                        details,
                        status: "preview",
                        monthly_price: 49900,
                        payment_available: false,
                      } as Saved;
                    if (!db) throw new Error("Registration is unavailable.");
                    const { data, error } = await db.rpc(
                      "dining_registration",
                      {
                        action: "save",
                        payload: { details },
                      },
                    );
                    if (error) throw error;
                    return data as Saved;
                  },
                  (result) => {
                    setSaved(result);
                    setEditing(false);
                    setReview(false);
                    existing.refresh();
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  },
                )
              }
            >
              {action.busy
                ? "Saving…"
                : preview
                  ? "Finish preview"
                  : "Confirm and save registration"}
            </button>
          </Modal>
        )}
      </div>
    </main>
  );
}
