import React, { useState } from "react";

export const acuities = [
  "Unconfirmed",
  "Immediate",
  "Emergent",
  "Urgent",
  "Less urgent",
  "Non-urgent",
];
export const levels = [
  "bg-slate-100 text-slate-700",
  "bg-rose-100 text-rose-800",
  "bg-orange-100 text-orange-900",
  "bg-amber-100 text-amber-900",
  "bg-emerald-100 text-emerald-900",
  "bg-sky-100 text-sky-900",
];
export const dots = [
  "bg-slate-500",
  "bg-rose-600",
  "bg-orange-600",
  "bg-amber-600",
  "bg-emerald-600",
  "bg-sky-600",
];
export const field =
  "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 placeholder:text-slate-500";
export const action =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border px-3.5 text-sm font-semibold";
export const primary = `${action} border-blue-700 bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-60`;
export const secondary = `${action} border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-60`;
export const panel = "rounded-xl border border-slate-200 bg-white";
export const fieldLabel = "grid gap-1.5 text-sm font-semibold text-slate-700";
export const time = (n) =>
  n == null
    ? "—"
    : new Date(n).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
export const ageInMin = (now, n) => Math.max(0, Math.floor((now - n) / 60000));
export const human = (value) =>
  String(value || "")
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/^./, (c) => c.toUpperCase());
export const nav = [
  {
    title: "CLINICAL",
    items: [
      ["Priority queue", "queue"],
      ["Reassessment", "clock"],
      ["Alerts inbox", "bell"],
      ["Ambulance pre-alerts", "truck"],
    ],
  },
  {
    title: "OPERATIONS",
    items: [
      ["Bed board", "bed"],
      ["Staff roster", "users"],
      ["Capacity dashboard", "chart"],
    ],
  },
  {
    title: "SHIFT & GOVERNANCE",
    items: [
      ["Shift handover", "hand"],
      ["Audit history", "shield"],
    ],
  },
];
const paths = {
  pulse: "M2 12h5l3-8 4 16 3-8h5",
  queue: "M8 5h13M8 12h13M8 19h13M3 5h.01M3 12h.01M3 19h.01",
  clock: "M12 8v4l3 2M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z",
  bell: "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0",
  truck:
    "M2 5h13v12H2zM15 9h4l3 4v4h-7M7 17a2 2 0 1 1-4 0m18 0a2 2 0 1 1-4 0M6 10h5m-2.5-2.5v5",
  bed: "M3 6v14m18-8v8M3 17h18M3 9h5v5H3m5-5h8a5 5 0 0 1 5 5H8",
  users:
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm13 10v-2a4 4 0 0 0-3-4m-2-12a4 4 0 0 1 0 8",
  chart: "M3 3v18h18M8 16v-4m5 4V8m5 8V5",
  hand: "M8 4H5v16h14V4h-3M8 2h8v5H8zM8 12h8m-8 4h6",
  shield: "M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Zm-3-10 2 2 4-4",
  pin: "M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Zm-5 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  right: "m9 6 6 6-6 6",
  plus: "M12 5v14M5 12h14",
  search: "M21 21l-4-4m2-6a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z",
  warn: "M12 9v4m0 4h.01M10 4 2 18a1 1 0 0 0 1 2h18a1 1 0 0 0 1-2L14 4a2 2 0 0 0-4 0Z",
  info: "M12 11v5m0-8h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z",
  log: "M10 4H4v16h6m-1-8h12m-4-4 4 4-4 4",
  menu: "M4 6h16M4 12h16M4 18h16",
  back: "m12 5-7 7 7 7M5 12h15",
  check: "m4 12 5 5L20 6",
};
export function Icon({ name, size = 20 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      <path d={paths[name] || paths.pulse} />
    </svg>
  );
}
export function Badge({ children, tone = "bg-slate-100 text-slate-700" }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold whitespace-nowrap ${tone}`}
    >
      {children}
    </span>
  );
}
export function Acuity({ level = 0 }) {
  return (
    <Badge tone={levels[level || 0]}>
      <span className={`size-1.5 rounded-full ${dots[level || 0]}`} />
      {level ? `${level} · ${acuities[level]}` : acuities[0]}
    </Badge>
  );
}
export function Status({ value }) {
  const label = human(value);
  const tone = [
    "Available",
    "Acknowledged",
    "Confirmed",
    "Completed",
    "On duty",
  ].includes(label)
    ? "bg-emerald-100 text-emerald-900"
    : ["In treatment", "Reserved", "Triaged", "Occupied"].includes(label)
      ? "bg-blue-100 text-blue-900"
      : ["Blocked", "Critical", "Awaiting triage", "Due", "High"].includes(
            label,
          )
        ? "bg-rose-100 text-rose-900"
        : ["Cleaning", "Waiting", "Provisional", "Pending"].includes(label)
          ? "bg-amber-100 text-amber-900"
          : undefined;
  return <Badge tone={tone}>{label}</Badge>;
}
export function Table({ headers, children }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-sm">
        <thead className="border-y border-slate-200 bg-slate-50 text-slate-700">
          <tr>
            {headers.map((h) => (
              <th
                className="px-4 py-3 font-semibold whitespace-nowrap"
                key={h}
                scope="col"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}
export function Cell({ children }) {
  return <td className="px-4 py-2.5 align-middle">{children}</td>;
}
export function Empty({ children }) {
  return (
    <div className="flex min-h-40 flex-col items-center justify-center gap-3 p-6 text-center text-sm text-slate-600">
      <span className="rounded-full bg-slate-100 p-3 text-slate-600">
        <Icon name="info" />
      </span>
      {children}
    </div>
  );
}
export function Summary({ label, value, icon, tone, caption }) {
  return (
    <div className={`${panel} flex flex-col gap-3 p-4`}>
      <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-700">
        <span
          className={`grid size-9 shrink-0 place-items-center rounded-lg ${tone}`}
        >
          <Icon name={icon} size={18} />
        </span>
        {label}
      </div>
      <div>
        <div className="text-[28px] leading-8 font-bold tracking-tight text-slate-950">
          {value}
        </div>
        <p className="mt-1 text-sm text-slate-600">{caption}</p>
      </div>
    </div>
  );
}
export function Section({ title, children, aside }) {
  return (
    <section className={`${panel} min-w-0 overflow-hidden`}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
        <h2 className="text-lg font-bold tracking-tight">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}
export function FormGrid({ children, submit, label, error, busy = false }) {
  return (
    <form
      className={`${panel} grid gap-5 p-5 sm:p-6`}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!busy) await submit(new FormData(e.currentTarget));
      }}
    >
      <fieldset disabled={busy} className="grid min-w-0 gap-4 sm:grid-cols-2">
        {children}
      </fieldset>
      {error && (
        <p
          role="alert"
          className="rounded-lg bg-rose-50 p-3 text-sm text-rose-900"
        >
          {error}
        </p>
      )}
      <div>
        <button className={primary} disabled={busy} type="submit">
          {busy ? "Saving…" : label}
        </button>
      </div>
    </form>
  );
}
export function Input({
  label,
  name,
  type = "text",
  value,
  required = true,
  ...props
}) {
  return (
    <label className={fieldLabel}>
      {label}
      <input
        className={field}
        name={name}
        type={type}
        defaultValue={value}
        required={required}
        {...props}
      />
    </label>
  );
}
export function Select({ label, name, options, value, ...props }) {
  return (
    <label className={fieldLabel}>
      {label}
      <select
        aria-label={label}
        className={field}
        name={name}
        defaultValue={value}
        {...props}
      >
        {options.map((o) => (
          <option key={o.value ?? o} value={o.value ?? o}>
            {o.label ?? o}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Note({ label, name, required = false, ...props }) {
  return (
    <label className={`${fieldLabel} sm:col-span-2`}>
      {label}
      <textarea
        className={`${field} py-2`}
        rows={2}
        name={name}
        required={required}
        {...props}
      />
    </label>
  );
}
export function ClinicalNote() {
  return (
    <div className="flex items-start gap-2.5 rounded-lg border border-blue-200 bg-blue-50 p-3.5 text-sm text-blue-950">
      <Icon name="info" size={18} />
      <span>
        <strong>Clinical decision support only.</strong> Scores, alerts and
        reassessment prompts never change confirmed acuity. A nurse must confirm
        any change.
      </span>
    </div>
  );
}
export function SignIn({ submit, loadOptions, error, busy, module, otherHref }) {
  const [signup, setSignup] = useState(false);
  const [options, setOptions] = useState(null);
  const [optionError, setOptionError] = useState("");
  const [loading, setLoading] = useState(false);
  async function toggle() {
    if (signup) { setSignup(false); setOptionError(""); return; }
    setSignup(true);
    setLoading(true);
    setOptionError("");
    try { setOptions(await loadOptions()); }
    catch (e) { setOptionError(e.message); }
    finally { setLoading(false); }
  }
  return (
    <main className="grid min-h-screen place-items-center bg-[#f5f7fb] p-5">
      <div className={`${panel} w-full max-w-md p-7 shadow-sm`}>
        <div className="mb-5 flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-lg bg-blue-700 text-white">
            <Icon name="pulse" />
          </span>
          <div className="font-bold">
            ED Command
            <div className="text-sm font-normal text-slate-600">
              Emergency Department
            </div>
          </div>
        </div>
        <h1 className="text-2xl font-bold">{signup ? "Create staff account" : "Staff sign in"}</h1>
        <p className="mt-2 mb-5 text-sm text-slate-600">
          {module} · {signup ? "Choose your role when creating your account." : "Sign in with your email and password. Your saved role determines your interface."}
        </p>
        <FormGrid key={signup ? "signup" : "login"} submit={(f) => submit(f, signup)} label={signup ? "Sign up" : "Sign in"} error={optionError || error} busy={busy || loading || (signup && !options)}>
          {signup && <Input label="Full name" name="full_name" autoComplete="name" maxLength={150} />}
          <Input
            label="Email"
            name="email"
            type="email"
            autoComplete="username"
            maxLength={255}
          />
          <Input
            label="Password"
            name="password"
            type="password"
            autoComplete={signup ? "new-password" : "current-password"}
            minLength={signup ? 8 : undefined}
          />
          {signup && options && <>
            <Select label="Role" name="role" required value="" options={[{value:"",label:"Choose your role"}, ...options.roles.map(role => ({value:role,label:human(role)}))]} />
            <Select label="Zone" name="zone_id" required value="" options={[{value:"",label:"Choose your zone"}, ...options.zones.map(zone => ({value:zone.id,label:zone.name}))]} />
            <p className="text-sm text-slate-600 sm:col-span-2">Use at least 8 characters for your password. {module === "Clinical triage" ? "For administrator or coordinator accounts, use resource flow registration below." : ""}</p>
          </>}
        </FormGrid>
        <button type="button" className="mt-4 text-sm font-semibold text-blue-800" disabled={busy || loading} onClick={toggle}>
          {signup ? "Already registered? Sign in" : "New user? Sign up"}
        </button>
        <p className="mt-4 text-sm text-slate-600">
          Simulation only · Use synthetic patients.
        </p>
        <a
          className="mt-3 block text-sm font-semibold text-blue-800"
          href={otherHref}
        >
          Open{" "}
          {module === "Clinical triage" ? "resource flow" : "clinical triage"}{" "}
          sign-in →
        </a>
      </div>
    </main>
  );
}
export const subtitles = {
  "Priority queue":
    "Monitor and prioritize active emergency department visits.",
  Reassessment: "Review due patients. Prompts never change confirmed acuity.",
  "Alerts inbox":
    "Review escalations and document why an alert was acknowledged.",
  "Ambulance pre-alerts":
    "Review incoming arrivals and their provisional details.",
  "Bed board": "Track bed readiness and confirm patient assignments.",
  "Staff roster": "See on-shift staff, skills and zone coverage.",
  "Capacity dashboard":
    "Monitor current demand, staffing and bed availability.",
  "Shift handover":
    "Review active patients, open tasks and latest observations.",
  "Audit history": "Review actions, actors, timestamps and reasons.",
  "New arrival": "Register a visit and check for duplicate active visits.",
  "Patient details":
    "Review the visit summary, confirmed acuity and latest observations.",
  "Triage assessment":
    "Record observations and explicitly confirm an acuity level.",
  "Vitals trend": "Compare recorded observations for this visit.",
  "Disposition / transfer": "Document the outcome and confirm the destination.",
  "Acknowledge alert": "Document why the alert is being acknowledged.",
  "Confirm bed assignment": "Review the patient and bed before confirming.",
};
export function Shell({
  page,
  go,
  user,
  zone,
  allowed,
  links = {},
  alerts = 0,
  notice,
  online = true,
  logout,
  back,
  action: headingAction,
  children,
  onInput,
}) {
  const [menu, setMenu] = useState(false);
  const name = user.full_name || `Staff ${user.id}`;
  const role = human(user.role);
  const initials = name
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("");
  return (
    <div className="min-h-screen bg-[#f5f7fb] text-slate-900">
      <aside
        className={`${menu ? "flex" : "hidden"} fixed inset-y-0 left-0 z-30 w-60 flex-col bg-[#111e33] text-white sm:flex`}
      >
        <div className="flex h-[73px] shrink-0 items-center gap-3 border-b border-[#30405a] px-5">
          <span className="grid size-10 place-items-center rounded-xl bg-blue-600 text-white">
            <Icon name="pulse" size={23} />
          </span>
          <div>
            <div className="text-[17px] font-bold tracking-tight">
              ED Command
            </div>
            <div className="text-sm text-[#bfcee5]">Emergency Department</div>
          </div>
          <button
            className="ml-auto grid size-11 place-items-center sm:hidden"
            aria-label="Close navigation"
            onClick={() => setMenu(false)}
          >
            ×
          </button>
        </div>
        <nav
          aria-label="Main navigation"
          className="flex-1 overflow-y-auto px-3 py-5"
        >
          {nav.map((g) => {
            const items = g.items.filter(
              ([label]) => allowed.includes(label) || links[label],
            );
            return (
              items.length > 0 && (
                <div className="mb-5" key={g.title}>
                  <div className="mb-1.5 px-2.5 text-xs font-bold tracking-[0.12em] text-[#b0c1da]">
                    {g.title}
                  </div>
                  {items.map(([label, icon]) => {
                    const current =
                      page === label ||
                      (label === "Priority queue" &&
                        [
                          "Patient details",
                          "Triage assessment",
                          "Vitals trend",
                          "New arrival",
                          "Disposition / transfer",
                        ].includes(page));
                    const cls = `my-0.5 flex min-h-11 w-full items-center gap-3 rounded-lg px-2.5 text-left text-sm font-semibold ${current ? "bg-[#294d89] text-white" : "text-[#d5e0ef] hover:bg-[#223653]"}`;
                    const body = (
                      <>
                        <Icon name={icon} size={18} />
                        <span className="flex-1">{label}</span>
                        {label === "Alerts inbox" && alerts > 0 && (
                          <span className="rounded-md bg-[#fce6e9] px-1.5 py-0.5 text-xs text-rose-900">
                            {alerts}
                          </span>
                        )}
                      </>
                    );
                    return links[label] ? (
                      <a className={cls} key={label} href={links[label]}>
                        {body}
                      </a>
                    ) : (
                      <button
                        type="button"
                        key={label}
                        onClick={() => {
                          go(label);
                          setMenu(false);
                        }}
                        aria-current={current ? "page" : undefined}
                        className={cls}
                      >
                        {body}
                      </button>
                    );
                  })}
                </div>
              )
            );
          })}
        </nav>
        <div className="border-t border-[#30405a] px-3 py-3">
          <div className="flex items-center gap-2.5 px-2">
            <div className="grid size-9 shrink-0 place-items-center rounded-full bg-[#2c4469] text-xs font-bold">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold">{name}</div>
              <div className="text-sm text-[#bfcee5]">{role}</div>
            </div>
            <button
              onClick={logout}
              aria-label="Sign out"
              title="Sign out"
              className="grid size-11 shrink-0 place-items-center rounded-lg text-[#d5e0ef] hover:bg-[#263b59]"
            >
              <Icon name="log" size={18} />
            </button>
          </div>
        </div>
      </aside>
      {menu && (
        <button
          className="fixed inset-0 z-20 bg-slate-950/40 sm:hidden"
          aria-label="Close navigation overlay"
          onClick={() => setMenu(false)}
        />
      )}
      <div className="sm:ml-60">
        <header className="flex min-h-[73px] flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2 lg:px-7">
          <div className="flex items-center gap-2.5">
            <button
              className="grid size-11 place-items-center rounded-lg hover:bg-slate-100 sm:hidden"
              aria-label="Open navigation"
              aria-expanded={menu}
              onClick={() => setMenu(true)}
            >
              <Icon name="menu" />
            </button>
            <span className="hidden text-sm font-medium text-slate-600 md:inline">
              Emergency Department
            </span>
            <span className="hidden text-slate-500 md:inline">
              <Icon name="right" size={14} />
            </span>
            <span className="text-sm font-bold">{page}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={`${secondary} font-semibold`}
              title="Assigned zone"
            >
              <Icon name="pin" size={16} />
              {zone}
            </span>
            <span className={secondary} title="Authenticated role">
              {role}
            </span>
            <span
              className={`hidden items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-semibold xl:inline-flex ${online ? "bg-emerald-50 text-emerald-900" : "bg-amber-100 text-amber-950"}`}
            >
              <span
                className={`size-2 rounded-full ${online ? "bg-emerald-600" : "bg-amber-700"}`}
              />
              {online ? "Connected" : "Disconnected"}
            </span>
          </div>
        </header>
        <main
          onInput={onInput}
          className="mx-auto grid max-w-[1550px] content-start gap-4 px-4 py-5 lg:gap-5 lg:px-7 lg:py-6"
        >
          {(!online || notice) && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-lg bg-amber-100 p-3 text-sm text-amber-950"
            >
              <Icon name="info" size={18} />
              {notice ||
                "Connection lost. Unsaved input is retained; reconnect before saving."}
            </div>
          )}
          {back && (
            <div>
              <button className={secondary} onClick={back}>
                <Icon name="back" size={16} /> Back
              </button>
            </div>
          )}
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="mb-1.5 flex items-center gap-2 text-xs font-bold tracking-[0.13em] text-blue-800 uppercase">
                <span className="size-1.5 rounded-full bg-blue-700" />
                ED operations workspace
              </div>
              <h1 className="text-[32px] leading-tight font-bold tracking-[-0.035em] text-[#122039]">
                {page}
              </h1>
              <p className="mt-1 text-sm text-slate-600">{subtitles[page]}</p>
            </div>
            {headingAction}
          </div>
          {children}
        </main>
      </div>
    </div>
  );
}
