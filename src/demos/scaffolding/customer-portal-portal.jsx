/**
 * FILE SUMMARY: Start screen + benefits portal for the Public Sector Customer Portal demo.
 * INTEGRATION PATTERN: Embedded Orders (order created server-side, order page via TruvBridge).
 *
 * A state-style benefits application (government masthead, stepped wizard, agency footer)
 * with Truv embedded in the income step. The one choice on the start screen is how Truv
 * appears, in plain terms:
 *   display : 'inline' ("Render Truv inline in your app" - order page is the income step,
 *                        position { type: 'inline' }, mounts on arrival)
 *             'dialog' ("Open Truv with a button" - the applicant clicks to open Truv as a
 *                        dialog over the portal; never auto-opens, see IMP-371)
 * The portal layout is always the stepped wizard (few states ship single hero-page apps).
 * Follows the Embedded Orders Field Guide rules (src/guides/embedded-orders).
 *
 * Saved cases live in memory for this visit only: a reload or closing the tab leaves just the
 * canned demo. Resuming re-reads the SAME order
 * (GET /api/orders/:id/info), so the applicant gets the same bridge_token back.
 */

import { useState, useEffect, useRef } from 'preact/hooks';
import { createPortal } from 'preact/compat';
import { API_BASE } from '../../components/index.js';
import '../customer-portal.css';

// --- Config: how Truv appears in the portal (the one choice on the start screen) ---
// Replaces the old layout x display matrix. The portal is always the stepped (wizard)
// layout state benefits apps actually use (few states ship single hero-page apps), so the
// only choice a prospect makes is how Truv's verification shows up in it, in plain terms.
export const VARIANTS = [
  {
    id: 'inline', display: 'inline', theme: 'green',
    agency: { name: 'State Benefits', dept: 'Department of Human Services', official: 'An official State benefits application', title: 'Apply for benefits' },
    name: 'Render Truv inline in your app',
    tag: 'Embedded',
    desc: "Truv's order page renders right inside the application's income step. The applicant never leaves your portal, and the step resizes to fit its content.",
    points: ['Mounts into the step on arrival', 'Feels native to your portal', 'Best for a seamless in-app flow'],
  },
  {
    id: 'button', display: 'dialog', theme: 'blue',
    agency: { name: 'HealthReach', dept: 'State Health Coverage Marketplace', official: 'An official State health coverage application', title: 'Apply for coverage' },
    name: 'Open Truv with a button',
    tag: 'Button-triggered',
    desc: 'A button in your portal opens Truv in a dialog over the page, matching the modals and popups your own UI already uses.',
    points: ['The applicant clicks a button to open Truv', 'Opens as a dialog over your portal', 'Best when your UI is built around buttons and modals'],
  },
];
// Fallback identity so a resumed/legacy app without one still renders.
const DEFAULT_AGENCY = VARIANTS[0].agency;
export const variantFor = (display) => VARIANTS.find(v => v.display === display) || VARIANTS[0];

// --- Remembered choice ---
// The chosen variant is remembered, like the integration-panel toggle, so returning to the
// start screen or reloading keeps it. The portal layout is always 'slide' now; only the
// Truv display (inline vs button) varies. Unknown/unreadable values fall back to inline.
const CHOICES_KEY = 'truv-demo-customer-portal-choices';
// Reading globalThis.localStorage can itself throw when the browser blocks storage, so it is
// resolved inside the try, not in a parameter default.
export function loadChoices(storage) {
  let display = VARIANTS[0].display;
  try {
    const saved = JSON.parse((storage || globalThis.localStorage).getItem(CHOICES_KEY) || '{}');
    if (VARIANTS.some(v => v.display === saved.display)) display = saved.display;
  } catch { /* storage blocked or corrupt: keep the default */ }
  return { layout: 'slide', display };
}
export function saveChoices(choices, storage) {
  try { (storage || globalThis.localStorage).setItem(CHOICES_KEY, JSON.stringify({ display: choices.display })); } catch { /* storage blocked */ }
}

const PROGRAMS = [
  { id: 'snap', name: 'SNAP (food assistance)' },
  { id: 'medicaid', name: 'Medicaid' },
  { id: 'tanf', name: 'TANF (cash assistance)' },
  { id: 'liheap', name: 'LIHEAP (energy assistance)' },
];
// Two questions decide the products, as in the Georgia build: job -> income, account -> assets.
export function routeFor({ job, account }) {
  if (job == null || (job === 'no' && account == null) || (job === 'yes' && account == null)) return null;
  const products = [...(job === 'yes' ? ['income'] : []), ...(account === 'yes' ? ['assets'] : [])];
  if (!products.length) return { products, name: 'Nothing to verify' };
  return { products, name: products.length === 2 ? 'Income, employment and bank accounts' : job === 'yes' ? 'Income and employment' : 'Bank accounts' };
}
// Templates from the Georgia Gateway build (the demo sandbox account). Inline gets its own
// set, sized for an embedded panel. Other accounts don't own these IDs, so the server
// retries without them and that account's default template applies (template_fallback).
const TEMPLATES = {
  dialog: { income: '6f96488cc01645d3bca0050e8c9cff9a', assets: '129e9f00aeed4970a593e544b506975f', both: '506f004d4cd7430082b67b7df78a4dfc' },
  inline: { income: '40527a1226bd4dfe9fefea2a0a1c5473', assets: 'c3e25f5f82734be0bf4c7786f3449e9b', both: '51a236f7bd8a469288fe32691e6910e9' },
};
export function templateFor(products, display) {
  const key = products.length === 2 ? 'both' : products[0];
  return TEMPLATES[display]?.[key] || null;
}
const STEP_TITLES = ['Choose programs', 'About you', 'Verify income', 'Review & submit'];

// Button variant only: a health-coverage marketplace is built around buttons that open
// overlays (help, live chat, a plan browser, a cost estimator). Giving the HealthReach portal
// a few real ones makes it read as a button-and-modal UI, so Truv's dialog is just one more
// overlay the applicant opens the same way (IMP-371). The inline State Benefits app stays
// form-first, so the two variants look genuinely different. No figures are invented here.
const SHEETS = {
  help: {
    title: 'Help',
    body: (
      <>
        <p>Questions about your application? Call <strong>1-800-555-0133</strong> (TTY 711), Monday to Friday.</p>
        <ul><li>How do I prove my income?</li><li>Can I save and come back later?</li><li>When will I hear about my coverage?</li></ul>
      </>
    ),
  },
  language: {
    title: 'Language / Idioma',
    body: (
      <>
        <p>This demo runs in English. A real marketplace lets applicants switch languages right here.</p>
        <div class="cpp-sheet-chips"><span>English</span><span>Español</span><span>中文</span><span>Tiếng Việt</span><span>Tagalog</span></div>
      </>
    ),
  },
  chat: {
    title: 'Live chat',
    body: <p>A trained agent would join here to help you in real time. This is a demo, so no agent is connected.</p>,
  },
  plans: {
    title: 'Compare plans',
    body: (
      <>
        <p>Coverage comes in tiers. Higher tiers cost more each month and less when you get care.</p>
        <ul><li><strong>Bronze</strong> - lowest monthly cost, highest out-of-pocket</li><li><strong>Silver</strong> - balanced, where cost-sharing savings apply</li><li><strong>Gold</strong> - higher monthly cost, lower out-of-pocket</li></ul>
        <p class="cpp-muted">A real marketplace opens a full plan browser here.</p>
      </>
    ),
  },
  estimator: {
    title: 'Cost estimator',
    body: <p>Estimate what you would pay based on household size and income. Verifying your income is what makes the estimate accurate, which is why this step matters.</p>,
  },
  docs: {
    title: 'Documents checklist',
    body: (
      <>
        <p>Have these ready. Connecting your income with Truv replaces the pay documents.</p>
        <ul><li>Photo ID</li><li>Proof of income (pay stub or W-2)</li><li>Proof of residence</li><li>Social Security number</li></ul>
      </>
    ),
  },
  navigator: {
    title: 'Find a navigator',
    body: <p>Trained navigators help you apply in person or by phone, at no cost. A real marketplace finds one near your ZIP code here.</p>,
  },
  'why-income': {
    title: 'Why we verify income',
    body: <p>Your income decides which plans and savings you qualify for. Connecting with Truv confirms it in minutes, read-only. Truv never sees your password, and you can disconnect anytime.</p>,
  },
};

// --- Hand-off to the applicant's phone ---
// Truv sends the order link by email or SMS only when an order is CREATED with that
// contact and notifications on; no documented call sends it for an existing order. So a
// hand-off creates a phone order, and never discards data already connected here.
const DONE_STATES = ['completed', 'done'];
// Products whose connection on this order already finished (employers = income,
// financial_accounts = assets).
export function doneProducts(raw = {}) {
  const ok = list => (list || []).some(x => DONE_STATES.includes(x.status) || DONE_STATES.includes(x.last_task_status));
  return [...(ok(raw.employers) ? ['income'] : []), ...(ok(raw.financial_accounts) ? ['assets'] : [])];
}
// What pressing "Email or text me this link" does, given the order's products, what is
// already connected on it, and whether a SUCCESS from the connection widget was seen.
//   restart  : nothing connected - cancel this order, send a new one for every product
//   remaining: something connected - keep this order, send one for the rest only
//   wait     : a connection succeeded but the order doesn't show it yet - don't cancel
//   complete : everything is connected here - nothing to hand off
export function planHandoff(products, done, connectedSeen) {
  const rest = products.filter(p => !done.includes(p));
  if (!rest.length) return { action: 'complete', phoneProducts: [], cancelDesk: false };
  if (!done.length) return connectedSeen
    ? { action: 'wait', phoneProducts: [], cancelDesk: false }
    : { action: 'restart', phoneProducts: products, cancelDesk: true };
  return { action: 'remaining', phoneProducts: rest, cancelDesk: false };
}

// --- Saved cases (this visit only) ---
// Kept in memory so test data never piles up between visits. Earlier builds wrote them to
// localStorage under this key; remove that on load.
const STORE_KEY = 'cp-portal-cases';
try { localStorage.removeItem(STORE_KEY); } catch {}
let memCases = [];
export function loadCases() {
  return memCases;
}
function writeCases(list) { memCases = list; }
export function saveCase(app) {
  writeCases([{ ...app, savedAt: new Date().toISOString() }, ...loadCases().filter(c => c.caseNumber !== app.caseNumber)]);
}
export function discardCase(caseNumber) { writeCases(loadCases().filter(c => c.caseNumber !== caseNumber)); }
export function clearCases() { writeCases([]); }
function ago(iso) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
}

export function newApplication({ display }) {
  const v = variantFor(display);
  return {
    caseNumber: String(Math.floor(10000000 + Math.random() * 89999999)),
    clientId: 'CL' + Math.floor(100000000 + Math.random() * 899999999),
    // The portal is always the stepped layout now; only the Truv display varies.
    // Each variant also carries a distinct client identity (name, palette) so the two
    // read as different agencies' portals.
    layout: 'slide', display, theme: v.theme, agency: v.agency,
    answers: { job: null, account: null },
    programs: [],
    // Sandbox example values, not a real person.
    form: { first_name: 'Jordan', last_name: 'Example', email: 'jordan@example.com', phone: '4155554193' },
    step: 0, orderId: null, verified: false,
  };
}

// Small illustrative thumbnail per variant: a portal card with Truv shown inline, or a
// portal card with a button that pops a Truv dialog.
function VariantThumb({ id }) {
  const inline = id === 'inline';
  return (
    <svg class="cpp-vthumb" viewBox="0 0 120 76" aria-hidden="true">
      <rect x="1" y="1" width="118" height="74" rx="6" class="cpp-vt-page" />
      <rect x="10" y="10" width="40" height="5" rx="2.5" class="cpp-vt-line" />
      <rect x="10" y="20" width="64" height="4" rx="2" class="cpp-vt-faint" />
      {inline ? (
        <rect x="10" y="30" width="100" height="36" rx="4" class="cpp-vt-truv" />
      ) : (
        <>
          <rect x="10" y="32" width="46" height="12" rx="3" class="cpp-vt-btn" />
          <rect x="34" y="18" width="78" height="50" rx="5" class="cpp-vt-dialog" />
          <rect x="42" y="26" width="40" height="5" rx="2.5" class="cpp-vt-truvline" />
          <rect x="42" y="36" width="62" height="24" rx="3" class="cpp-vt-truv" />
        </>
      )}
    </svg>
  );
}

// A generic (hand-drawn, not any real state's) benefits-agency seal, so the portal reads
// as a government application without shipping a copyrighted asset.
function StateSeal() {
  return (
    <svg class="cpp-seal" viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="24" r="23" class="cpp-seal-ring" />
      <circle cx="24" cy="24" r="18" class="cpp-seal-inner" />
      <path d="M14 30h20v2H14zM16 20l8-5 8 5v1.5H16zM17.5 22h2v7h-2zM23 22h2v7h-2zM28.5 22h2v7h-2z" class="cpp-seal-fig" />
      <path d="M24 7l1.3 2.7 3 .4-2.2 2.1.5 3-2.6-1.4-2.6 1.4.5-3L18.7 10l3-.4z" class="cpp-seal-star" />
    </svg>
  );
}

// --- Component: CPStartScreen. One choice: how Truv appears in the portal. ---
export function CPStartScreen({ onStart, onResume, showDetails, setShowDetails, notice }) {
  // No preselection: the applicant must choose how Truv appears before starting. We do not seed
  // from loadChoices, so neither card is selected on load and the Start button is gated below.
  const [display, setDisplay] = useState(null);
  const [hint, setHint] = useState(false);
  useEffect(() => { if (display) saveChoices({ display }); }, [display]);
  const [cases, setCases] = useState(loadCases);
  const [msg, setMsg] = useState(notice || '');

  return (
    <div class="cpp-start">
      <div class="cpp-card">
        <p class="cpp-eyebrow">Public Sector · Customer Portal</p>
        <h1>Income verification, built into a benefits application</h1>
        <p class="cpp-lede">A state-style benefits application with Truv embedded in the income step. Choose how Truv shows up, then run the applicant flow. Their answers decide what gets verified.</p>

        <h2 class="cpp-sect">Choose how Truv appears in your portal</h2>
        <div class={`cpp-vgrid${hint && !display ? ' needs-pick' : ''}`}>
          {VARIANTS.map(v => (
            <button type="button" key={v.id} data-theme={v.theme} class={`cpp-variant${display === v.display ? ' is-on' : ''}`} onClick={() => { setDisplay(v.display); setHint(false); }} aria-pressed={display === v.display}>
              <VariantThumb id={v.id} />
              <span class="cpp-vtag">{v.tag}</span>
              <span class="cpp-vname">{v.name}</span>
              <span class="cpp-vagency">Styled as <strong>{v.agency.name}</strong> · {v.agency.dept}</span>
              <span class="cpp-vdesc">{v.desc}</span>
              <ul>{v.points.map(p => <li key={p}>{p}</li>)}</ul>
            </button>
          ))}
        </div>

        {cases.length > 0 && (
          <div class="cpp-saved">
            <h2 class="cpp-sect">Saved applications</h2>
            <p class="cpp-muted">Pick one up where it stopped. An order already started is handed back, not created again. They clear when you reload or close the tab.</p>
            <ul>
              {cases.map(c => (
                <li key={c.caseNumber}>
                  <button type="button" class="cpp-link" onClick={() => onResume(c)}>
                    Case {c.caseNumber} · {c.form.first_name} {c.form.last_name}
                  </button>
                  <span class="cpp-muted">stopped at {STEP_TITLES[c.step]} · {variantFor(c.display).agency.name} · {c.orderId && !c.verified ? 'verification waiting' : c.verified ? 'verified' : 'no order yet'} · {ago(c.savedAt)}</span>
                  <button type="button" class="cpp-link cpp-danger" onClick={() => { discardCase(c.caseNumber); setCases(loadCases()); setMsg(`Discarded case ${c.caseNumber}.`); }}>Discard</button>
                </li>
              ))}
            </ul>
            <button type="button" class="cpp-link cpp-danger" onClick={() => { clearCases(); setCases([]); setMsg('Cleared all saved applications.'); }}>Clear all saved applications</button>
          </div>
        )}
        {msg && <p class="cpp-ok" role="status">{msg}</p>}

        <div class="cpp-foot">
          <label class="cpp-check">
            <input type="checkbox" checked={showDetails} onChange={e => setShowDetails(e.currentTarget.checked)} />
            <span>Show integration details panel</span>
          </label>
          <div class="cpp-foot-start">
            {hint && !display && <span class="cpp-pick-hint" role="alert">Choose how Truv appears above to start.</span>}
            <button type="button" class={`cpp-btn${display ? '' : ' is-muted'}`} aria-disabled={!display}
              onClick={() => { if (!display) { setHint(true); return; } onStart({ display }); }}>Start the application</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Load the iframe-resizer parent once; the Truv order page ships the child.
let resizerPromise;
function loadScript(win, src) {
  return new Promise((res, rej) => {
    const s = win.document.createElement('script');
    s.src = src; s.onload = res; s.onerror = rej;
    win.document.head.appendChild(s);
  });
}
function loadResizer(win) {
  return win.iFrameResize ? Promise.resolve() : loadScript(win, 'https://cdnjs.cloudflare.com/ajax/libs/iframe-resizer/4.3.9/iframeResizer.min.js');
}

// --- Component: PortalFrame. Renders the portal inside a same-origin iframe, with
// TruvBridge loaded in that iframe. The SDK attaches its dialog to the document it
// runs in, so the order page opens inside the device frame (phone or browser), not
// over the whole demo page. Styles are copied from the host page.
export function PortalFrame({ children }) {
  const ref = useRef(null);
  const [win, setWin] = useState(null);
  useEffect(() => {
    const w = ref.current.contentWindow;
    const d = w.document;
    d.open(); d.write('<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0"></body></html>'); d.close();
    document.querySelectorAll('style, link[rel="stylesheet"]').forEach(n => d.head.appendChild(n.cloneNode(true)));
    d.body.className = 'ck-theme';
    loadScript(w, 'https://cdn.truv.com/bridge.js').finally(() => setWin(w));
  }, []);
  return (
    <>
      <iframe ref={ref} title="Benefits portal" class="w-full h-full block border-0 bg-white" />
      {win && createPortal(children(win), win.document.body)}
    </>
  );
}

// The SDK builds its iframe asynchronously; wait for it, then let it size the panel.
// The order page sets overflow:hidden on itself, so a fixed box would clip tall screens.
function sizeToContent(win, container, log) {
  let tries = 0;
  loadResizer(win).catch(() => {});
  const timer = setInterval(() => {
    const frame = container.querySelector('iframe');
    if (frame && typeof win.iFrameResize === 'function') {
      clearInterval(timer);
      try {
        win.iFrameResize({ checkOrigin: false, heightCalculationMethod: 'bodyOffset', minHeight: 420, scrolling: false, log: false }, frame);
        container.dataset.sized = 'auto';
        log('inline panel sized to content (iframe-resizer attached)');
      } catch (err) { container.dataset.sized = 'fallback'; log(`iframe-resizer failed: ${err.message}`); }
    } else if (++tries > 40) {
      clearInterval(timer);
      container.dataset.sized = 'fallback';
      log('iframe-resizer unavailable, using scrollable fallback');
    }
  }, 250);
}

// --- Component: CPPortal. The applicant's portal in either layout. ---
export function CPPortal({ initial, onEvent, onOrder, onExit, win = window }) {
  const [app, setApp] = useState(initial);
  const [away, setAway] = useState(false);
  const [busy, setBusy] = useState(false);
  const [bridgeOpen, setBridgeOpen] = useState(false);
  // Rule 5: a connection succeeded (SUCCESS from the connection widget), so manual entry goes away.
  const [connected, setConnected] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  // A sign-in is open in the connection widget (modal): hand-off must wait for it.
  const [signingIn, setSigningIn] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  // Button variant: which in-portal overlay (help, chat, plans, ...) is open, if any.
  const [sheet, setSheet] = useState(null);
  // Dialog variant: the "finish on another device" popup (shown after backing out of the bridge).
  const [handoffModal, setHandoffModal] = useState(false);
  // An explicit retry trigger: bumping it re-runs the mount effect even when no other dependency
  // changed, so "Reopen verification" / "Connect instead" retry a launch that failed to open.
  const [relaunch, setRelaunch] = useState(0);
  const [sendVia, setSendVia] = useState('email');
  const [sendTo, setSendTo] = useState('');
  const [handoffStatus, setHandoffStatus] = useState(null);
  const [stepMsg, setStepMsg] = useState('');
  const bridgeRef = useRef(null);
  const inlineRef = useRef(null);
  const backCleanupRef = useRef(null);
  const scrollYRef = useRef(0);
  const modalRef = useRef(null);
  const mounting = useRef(false);
  const inline = app.display === 'inline';
  // The button variant renders as a hero landing page with one long scrolling application
  // (like a health-coverage marketplace); the inline variant keeps the stepped slide wizard
  // (like a state benefits app). This is the biggest thing that makes the two look different.
  const scroll = !inline;
  const ans = app.answers || { job: null, account: null };
  const route = routeFor(ans);
  const nothing = route && !route.products.length;
  const patch = (p) => setApp(a => ({ ...a, ...p }));

  // Step completion and the reason a step is still locked. The income step has three
  // states (Rule 4): blocked, deferred (link sent or manual entry), verified (COMPLETED).
  const f = app.form;
  const handoff = app.handoff || null;
  const wantsIncome = route?.products.includes('income');
  const wantsAssets = route?.products.includes('assets');
  // Manual entry counts as "done" for this step when the applicant supplied the field their
  // route asks for (pay amount for income, balance or bank for assets) or attached a document.
  const manualFilled = (mm) => wantsIncome
    ? (!!String(mm.amount || '').trim() || !!mm.doc)
    : (!!String(mm.balance || '').trim() || !!String(mm.bankName || '').trim() || !!mm.doc);
  const deferred = !app.verified && (!!handoff || manualFilled(app.manual || {}));
  // Manual entry (not a phone hand-off) is accepted and shown as a read-only summary; the live
  // embed must not remount over it, so it is tracked separately and excluded from shouldMount.
  const manualDeferred = !app.verified && !handoff && manualFilled(app.manual || {});
  const done = [
    app.programs.length > 0,
    !!(f.first_name.trim() && f.last_name.trim() && /\S+@\S+/.test(f.email)),
    app.verified || !!nothing || deferred,
    false,
  ];
  const lockReason = (i) => {
    for (let j = 0; j < i; j++) if (!done[j]) return `Finish "${STEP_TITLES[j]}" first`;
    return null;
  };
  const why = ['Choose at least one program', 'Enter first name, last name and a valid email', 'Answer both questions, then finish verifying or use an option below it', null];

  // The income step is "here" when it is the current step in the stepped portal.
  // Slide layout: the income step is "here" only when it is the current slide. Scroll layout:
  // every section is on the page, so income is "here" as soon as the earlier sections are done
  // (the order still waits on route/dialogOpened below, so nothing mounts before its answers).
  const atIncome = !lockReason(2) && (scroll || app.step === 2);
  // Inline launches as soon as the answers settle the products: the order page IS the step,
  // no button in front of it. Dialog waits for the applicant to click "Verify my income"
  // (app.dialogOpened), so Truv matches a host UI whose own buttons open things (IMP-371).
  // While the verification is handed to the phone the embed is swapped for the waiting
  // screen; "Do it here instead" mounts the phone order here.
  const shouldMount = !away && !manualOpen && !manualDeferred && atIncome && route && !nothing && !app.verified
    && (!handoff || handoff.here) && (inline || app.dialogOpened);

  // Close any open widget when the portal unmounts.
  useEffect(() => () => { try { bridgeRef.current?.close(); } catch {} }, []);

  // When the dialog closes, the browser restores scroll to where the modal opened (the top) and
  // moves focus, both of which jump the page. Put the applicant back on the income step after the
  // close re-render commits, across a few frames so it beats the browser's own restoration.
  useEffect(() => {
    if (inline || bridgeOpen) return;
    const y = scrollYRef.current;
    if (!y) return;
    const restore = () => { try { win.scrollTo(0, y); } catch { /* ignore */ } };
    const ts = [0, 60, 150, 320].map(ms => win.setTimeout?.(restore, ms)).filter(Boolean);
    restore();
    return () => ts.forEach(t => win.clearTimeout?.(t));
  }, [bridgeOpen, inline]);

  // Accessibility: trap focus inside the open modal (the sheets and the handoff popup), close it on
  // Escape, and return focus to the trigger on close. Only one modal is open at a time.
  useEffect(() => {
    const modal = modalRef.current;
    if (!modal) return undefined;
    const close = handoffModal ? closeHandoffModal : () => setSheet(null);
    const doc = win.document;
    const prev = doc.activeElement;
    const focusables = () => [...modal.querySelectorAll('button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])')].filter(el => !el.disabled && el.offsetParent !== null);
    (focusables()[0] || modal).focus?.();
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      if (e.key !== 'Tab') return;
      const f = focusables(); if (!f.length) return;
      const a = f[0], b = f[f.length - 1];
      if (e.shiftKey && doc.activeElement === a) { e.preventDefault(); b.focus(); }
      else if (!e.shiftKey && doc.activeElement === b) { e.preventDefault(); a.focus(); }
    };
    modal.addEventListener('keydown', onKey);
    return () => { modal.removeEventListener('keydown', onKey); try { prev?.focus?.(); } catch { /* ignore */ } };
  }, [sheet, handoffModal]);

  // Rule 1: render the order page when the step loads, not behind a button. Inline mounts
  // into the step; the dialog fallback opens over the portal on arrival.
  useEffect(() => {
    if (shouldMount && !bridgeOpen && !mounting.current && !app.dialogClosed) mount();
    if (!shouldMount && bridgeOpen) closeBridge();
  }, [shouldMount, app.orderId, app.dialogClosed, handoff?.here, relaunch]);
  // shouldMount includes !away: saving leaves the screen (and the inline container), so
  // coming back is a false -> true change that remounts the saved order.

  // Waiting screen: no event reaches this page from the phone, so read the phone order.
  // It is finished when completed_at is set (the order read's own completion field).
  useEffect(() => {
    if (!handoff || handoff.here || app.verified) return;
    let stop = false;
    const tick = async () => {
      try {
        const r = await fetch(`${API_BASE}/api/orders/${encodeURIComponent(handoff.orderId)}`);
        const data = await r.json();
        if (stop || !r.ok) return;
        const raw = data.raw_response || {};
        setHandoffStatus({ done: doneProducts(raw), completed: !!raw.completed_at });
        if (raw.completed_at) patch({ verified: true, manual: null });
      } catch {}
    };
    tick();
    const t = setInterval(tick, 5000);
    return () => { stop = true; clearInterval(t); };
  }, [handoff?.orderId, handoff?.here, app.verified]);

  // Get a bridge_token: re-read the open order (same token, Rule: reinitialize) or create one.
  async function mount() {
    mounting.current = true;
    setBusy(true); setStepMsg('');
    try {
      let data;
      if (handoff?.here) {
        // "Do it here instead": the phone order's own bridge_token, no third order.
        const r = await fetch(`${API_BASE}/api/orders/${encodeURIComponent(handoff.orderId)}/info`);
        if (!r.ok) throw new Error('We could not reopen your verification. Try again.');
        data = await r.json();
      } else if (app.orderId) {
        const r = await fetch(`${API_BASE}/api/orders/${encodeURIComponent(app.orderId)}/info`);
        if (!r.ok) throw new Error('We could not reopen your verification. Try again.');
        data = await r.json();
      } else {
        // Notifications stay suppressed while the applicant is here (Rule 4). A hand-off
        // sends the link by creating a phone order (see planHandoff).
        const r = await fetch(`${API_BASE}/api/orders`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...f, products: route.products, template_id: templateFor(route.products, app.display),
            external_user_id: app.clientId, order_number: app.caseNumber,
            notification_settings: { suppress_user_notifications: true }, demo_id: 'customer-portal' }),
        });
        data = await r.json();
        if (!r.ok) throw new Error('We could not start your verification. Try again.');
        // Keep the order's share_url: it is the real Truv hosted page that resumes THIS
        // order, so the close-and-resume flow can hand the applicant a working link.
        patch({ orderId: data.order_id, shareUrl: data.share_url || null });
      }
      onOrder(data, handoff?.here ? handoff.products : route.products);
      openBridge(data.bridge_token);
    } catch (e) { setStepMsg(e.message); }
    setBusy(false);
    mounting.current = false;
  }

  function openBridge(bridgeToken) {
    if (!win.TruvBridge) { setStepMsg('Truv Bridge script did not load.'); return; }
    const container = inline ? inlineRef.current : null;
    if (inline && !container) return;
    if (container) container.innerHTML = '';
    setBridgeOpen(true);
    const b = win.TruvBridge.init({
      bridgeToken, isOrder: true,
      position: inline ? { type: 'inline', container } : { type: 'dialog' },
      // Every SDK callback goes to the Bridge tab exactly as received.
      onLoad: () => onEvent('onLoad()'),
      onEvent: (type, payload, source) => {
        onEvent(`onEvent("${type}", ${payload ? 'payload' : 'undefined'}, "${source}")`, payload);
        // Rule 5: hide manual entry the moment a connection succeeds; bring it back on an error.
        if (type === 'SUCCESS' && source === 'bridge') { setConnected(true); setManualOpen(false); }
        if (type === 'ERROR' && source === 'bridge') setConnected(false);
        // Track an open sign-in so the hand-off can't start under it.
        if (source === 'bridge') {
          if (['OPEN', 'SCREEN_VIEW', 'EMPLOYER_SELECTED', 'PROVIDER_SELECTED', 'LOGIN_COMPLETE'].includes(type)) setSigningIn(true);
          if (['CLOSE', 'SUCCESS', 'ERROR'].includes(type)) setSigningIn(false);
        }
        // Rule 8: only COMPLETED with source "order" means the order reached its final state
        // (after self-certification where it is on). The templates hide the close button, so
        // close the order page ourselves.
        if (type === 'COMPLETED' && source === 'order') {
          patch({ verified: true, manual: null });
          setTimeout(() => closeBridge(), 1500);
        }
      },
      onSuccess: (publicToken, meta) => onEvent('onSuccess(public_token, meta)', meta ? { public_token: publicToken, meta } : null),
      // onClose is the order-page close (source "order"). A close from the connection
      // widget arrives as onEvent('CLOSE', …, 'bridge') and leaves the order page live.
      onClose: () => {
        onEvent('onClose()');
        bridgeRef.current = null;
        setBridgeOpen(false);
        setSigningIn(false);
        if (!inline) patch({ dialogClosed: true });
        if (container) container.innerHTML = '';
        backCleanupRef.current?.(); backCleanupRef.current = null;
      },
    });
    bridgeRef.current = b;
    if (inline) {
      b.open();
      if (container) sizeToContent(win, container, (m) => console.debug('[customer-portal]', m));
    } else {
      // Dialog mode: the SDK scrolls the page to the top when it opens its modal, and closing it
      // later jumps back there too. Remember where the applicant was and put it back on both.
      const y = win.scrollY || win.document?.documentElement?.scrollTop || 0;
      scrollYRef.current = y;
      b.open();
      const restore = () => { try { win.scrollTo(0, y); } catch { /* ignore */ } };
      restore();
      win.requestAnimationFrame?.(restore);
      win.setTimeout?.(restore, 80);
      // Truv's own close is hidden by the template, so add a "Finish later" control over the
      // dialog, like renewals-refresh (appended INTO the top-layer <dialog> so it is clickable).
      backCleanupRef.current?.(); backCleanupRef.current = null;
      attachBack();
    }
  }

  // Put a clickable "Finish later" control over Truv's modal dialog. The dialog is in the browser
  // top layer, so a control is only clickable over it when it is appended INTO the dialog element
  // (the renewals-refresh pattern). It sits in the free space above the Truv card; clicking it
  // closes the widget and hands the rest to the applicant's phone (email/text), same order.
  function attachBack(tries = 0) {
    const d = win.document;
    const dialog = d.querySelector('dialog.truv-dialog-root-element');
    if (!dialog) {
      if (tries >= 25) return;
      const t = win.setTimeout(() => attachBack(tries + 1), 60);
      backCleanupRef.current = () => win.clearTimeout(t);
      return;
    }
    const back = d.createElement('button');
    back.type = 'button';
    back.textContent = '← Finish later';
    back.setAttribute('data-bridge-back', '');
    back.style.cssText = 'position:fixed;z-index:2;border:0;border-radius:999px;background:#fff;color:#0b3b6f;'
      + 'font-family:inherit;font-weight:600;line-height:1.2;white-space:nowrap;cursor:pointer;box-shadow:0 2px 10px rgba(7,20,40,.3)';
    back.addEventListener('click', finishLater);
    dialog.appendChild(back);
    const place = () => {
      const frame = dialog.querySelector('iframe');
      if (!frame) return;
      const card = frame.getBoundingClientRect();
      const look = (compact) => { back.style.padding = compact ? '4px 12px' : '7px 16px'; back.style.fontSize = compact ? '12px' : '13px'; return back.getBoundingClientRect(); };
      const gap = 12;
      let { width, height } = look(false);
      if (card.top >= height + 2 * gap) { back.style.top = `${(card.top - height) / 2}px`; back.style.left = `${card.left + (card.width - width) / 2}px`; }
      else if (card.left >= width + 2 * gap) { back.style.top = `${gap}px`; back.style.left = `${gap}px`; }
      else { ({ width } = look(true)); back.style.top = '6px'; back.style.left = `${card.left + (card.width - width) / 2}px`; }
    };
    place();
    const frame = dialog.querySelector('iframe');
    const watcher = frame && typeof win.ResizeObserver !== 'undefined' ? new win.ResizeObserver(place) : null;
    watcher?.observe(frame);
    win.addEventListener('resize', place);
    backCleanupRef.current = () => { try { watcher?.disconnect(); } catch { /* ignore */ } win.removeEventListener('resize', place); back.remove(); };
  }

  function closeBridge() {
    const b = bridgeRef.current;
    bridgeRef.current = null;
    backCleanupRef.current?.(); backCleanupRef.current = null;
    try { b?.close(); } catch {}
    setBridgeOpen(false);
    if (inlineRef.current) inlineRef.current.innerHTML = '';
    // onClose only fires when Truv closes the dialog itself, not on a programmatic close like this
    // one, so mark it closed here. That keeps the dialog variant's state consistent: toggling
    // dialogClosed back to false (Reopen verification, Connect instead) then remounts the order.
    if (!inline) patch({ dialogClosed: true });
    // Scroll is put back by the effect on bridgeOpen (below), after the close re-render commits.
  }

  // Rule 4, send-link: hand the verification to the applicant's phone.
  function openSend() {
    if (handoff) { patch({ handoff: { ...handoff, here: false } }); closeBridge(); return; }
    setSendOpen(true); setStepMsg('');
    setSendVia(f.email ? 'email' : 'phone');
    setSendTo(f.email || f.phone || '');
  }
  // The "finish on another device" popup (dialog variant): a modal, styled like the bridge, that
  // offers the email/text handoff. Separate from the inline variant's in-step send panel.
  function openHandoffModal() { setSendOpen(false); setManualOpen(false); setStepMsg(''); setSendVia(f.email ? 'email' : 'phone'); setSendTo(f.email || f.phone || ''); setHandoffModal(true); }
  function closeHandoffModal() { setHandoffModal(false); setStepMsg(''); }
  // "Finish later" from inside the open dialog: close the widget and open the handoff popup.
  function finishLater() { closeBridge(); openHandoffModal(); }
  async function readOrder(id) {
    const r = await fetch(`${API_BASE}/api/orders/${encodeURIComponent(id)}`);
    const data = await r.json();
    if (!r.ok) throw new Error('We could not read your verification. Try again.');
    return data.raw_response || {};
  }
  async function sendToPhone() {
    const to = sendTo.trim();
    if (!to || busy || handoff) return;
    if (signingIn) { setStepMsg('Finish or close the sign-in first.'); return; }
    setBusy(true); setStepMsg('');
    try {
      // What is already connected here decides cancel-and-resend vs send-the-rest.
      let done = doneProducts(await readOrder(app.orderId));
      if (!done.length && connected) {
        await new Promise(r => setTimeout(r, 2000));
        done = doneProducts(await readOrder(app.orderId));
      }
      const plan = planHandoff(route.products, done, connected);
      if (plan.action === 'wait') throw new Error('Your connection is still saving. Try again in a moment.');
      if (plan.action === 'complete') throw new Error('Everything is connected already. Finish here.');
      closeBridge();
      if (plan.cancelDesk) {
        await fetch(`${API_BASE}/api/orders/${encodeURIComponent(app.orderId)}/cancel`, { method: 'POST' });
      }
      // A new order with the contact and notifications on: Truv sends the link.
      const contact = sendVia === 'email' ? { email: to } : { phone: to.replace(/\D/g, '') };
      const r = await fetch(`${API_BASE}/api/orders`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ first_name: f.first_name, last_name: f.last_name, ...contact, products: plan.phoneProducts,
          template_id: templateFor(plan.phoneProducts, app.display), external_user_id: app.clientId,
          order_number: app.caseNumber, demo_id: 'customer-portal' }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error('We could not send the link. Try again.');
      onOrder(data, plan.phoneProducts);
      setSendOpen(false); setHandoffModal(false); setHandoffStatus(null);
      patch({
        orderId: plan.cancelDesk ? null : app.orderId,
        handoff: { orderId: data.order_id, products: plan.phoneProducts, doneHere: done, to, via: sendVia, here: false, shareUrl: data.share_url || null },
        dialogClosed: false,
      });
    } catch (e) { setStepMsg(e.message); }
    setBusy(false);
  }
  function cancelOrder(id) {
    if (id) fetch(`${API_BASE}/api/orders/${encodeURIComponent(id)}/cancel`, { method: 'POST' }).catch(() => {});
  }

  // An answer that changes the products replaces the order: cancel the old one
  // (POST /v1/orders/{id}/cancel/) so orders don't stack, then the mount effect creates
  // one for the new product set. An answer that keeps the products changes nothing.
  async function answer(k, v) {
    const next = { ...ans, [k]: v };
    const before = route?.products.join(',') ?? null;
    const after = routeFor(next)?.products.join(',') ?? null;
    if ((app.orderId || handoff) && before !== after) {
      cancelOrder(app.orderId); cancelOrder(handoff?.orderId);
      closeBridge(); setConnected(false); setManualOpen(false); setSendOpen(false); setStepMsg('');
      patch({ answers: next, orderId: null, handoff: null, verified: false, manual: null, dialogClosed: false, dialogOpened: false });
      return;
    }
    patch({ answers: next });
  }

  // Rule 9 edit affordance: a finished order is not reopened; start a new one for the same person.
  function editIncome() { closeBridge(); setConnected(false); setHandoffStatus(null); patch({ verified: false, orderId: null, handoff: null, manual: null, dialogClosed: false, dialogOpened: false }); }

  // Rule 4, manual fallback: close the live widget and show the manual-entry form (fields
  // follow the applicant's job/bank answers). manualOpen is in shouldMount, so opening the
  // form tears the embed down and closing it mounts again.
  function openManual() { setSendOpen(false); setSigningIn(false); setStepMsg(''); setManualOpen(true); }
  // "Connect my accounts instead" from the manual form: reinitialize THE SAME order (same
  // bridge_token, no new order) by closing the form and letting the mount effect reopen it.
  // Connecting replaces manual entry: clear the typed values so the embed/dialog reopens (it is
  // gated out while a manual entry stands) and reinitializes the same order.
  function connectInstead() {
    setManualOpen(false);
    setRelaunch(n => n + 1);
    // From a phone hand-off, bring the order back here so the embed can reconnect it (handoff.here
    // gates shouldMount); otherwise just reopen the original order. Either way, drop the manual entry.
    patch(handoff
      ? { manual: null, handoff: { ...handoff, here: true }, dialogOpened: true, dialogClosed: false }
      : { manual: null, dialogOpened: true, dialogClosed: false });
  }
  // Keep what was typed and move on; a filled pay amount or an attached document counts as
  // "deferred" (done for this step), the same as handing off to the phone.
  function useManual() {
    const m = app.manual || {};
    if (!manualFilled(m)) {
      setStepMsg(wantsIncome
        ? 'Enter your pay amount, attach a document, or connect your accounts instead.'
        : 'Enter your balance, attach a document, or connect your accounts instead.');
      return;
    }
    setManualOpen(false); setStepMsg('');
  }

  function goto(step) { if (app.step === 2 && step !== 2) closeBridge(); patch({ step, dialogClosed: false }); }
  // Scroll layout: smooth-scroll to a section (by id) instead of swapping slides. The portal
  // lives in an iframe, so resolve the document from the clicked button, not the host window.
  const scrollToSection = (j, el) => { try { el.ownerDocument.getElementById('cp-sec-' + j)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch { /* ignore */ } };
  // One save path: keep the draft, then say so and offer both ways back.
  function save() { if (busy) return; closeBridge(); saveCase(app); setAway(true); }
  function backToStart() { onExit(`Saved case ${app.caseNumber}. Pick it up from the saved applications below.`); }
  function comeBack() {
    const rec = loadCases().find(c => c.caseNumber === app.caseNumber);
    if (rec) setApp({ ...rec, dialogClosed: false, step: rec.orderId && !rec.verified ? 2 : rec.step });
    setAway(false);
  }
  function startOver() { closeBridge(); discardCase(app.caseNumber); onExit(`Discarded case ${app.caseNumber}.`); }

  if (away) {
    return (
      <div class="cpp-portal" data-theme={app.theme}><div class="cpp-away">
        <h2>Application saved</h2>
        <p>Case <strong>{app.caseNumber}</strong> is saved as a draft. You stopped at <strong>{STEP_TITLES[app.step]}</strong>{app.orderId && !app.verified ? ', with one verification still waiting' : ''}.</p>
        <button type="button" class="cpp-btn" onClick={comeBack}>Continue my application</button>
        <button type="button" class="cpp-btn-ghost" onClick={backToStart}>Back to the start screen</button>
        <button type="button" class="cpp-link cpp-danger" onClick={startOver}>Discard this draft</button>
      </div></div>
    );
  }

  // --- Step bodies, shared by both layouts ---
  const toggleProgram = (id) => patch({ programs: app.programs.includes(id) ? app.programs.filter(p => p !== id) : [...app.programs, id] });
  const field = (k, label, type = 'text') => (
    <label class="cpp-field"><span>{label}</span>
      <input type={type} value={f[k]} onInput={e => patch({ form: { ...f, [k]: e.currentTarget.value } })} disabled={!!app.orderId} />
    </label>
  );
  // Rule 3: these two declarations drive eligibility (which products are verified), so they
  // stay, on "About you", and Continue goes straight to the order page. Locked once an order
  // exists, since changing them would change its products.
  const question = (k, text) => (
    <fieldset class="cpp-q"><legend>{text}</legend>
      {['yes', 'no'].map(v => (
        <label key={v} class="cpp-check"><input type="radio" name={`q-${k}`} checked={ans[k] === v} disabled={busy}
          onChange={() => answer(k, v)} /><span>{v === 'yes' ? 'Yes' : 'No'}</span></label>
      ))}
    </fieldset>
  );
  const setManual = (k) => (e) => patch({ manual: { ...(app.manual || {}), [k]: e.currentTarget.value } });
  const m = app.manual || {};
  // Route-accurate manual-entry label: the bank-account-only route collects no income.
  const manualLabel = wantsIncome ? 'Enter income manually' : 'Enter bank details manually';

  const bodies = [
    <div class="cpp-programs">
      {!inline && (
        // Button variant: marketplace tools, each opening an overlay. This is what makes the
        // HealthReach portal read as button-driven next to the form-first inline app.
        <div class="cpp-quickbar" role="group" aria-label="Marketplace tools">
          <button type="button" class="cpp-tile" onClick={() => setSheet('plans')}><span class="cpp-tile-ic" aria-hidden="true">▦</span>Compare plans</button>
          <button type="button" class="cpp-tile" onClick={() => setSheet('estimator')}><span class="cpp-tile-ic" aria-hidden="true">$</span>Cost estimator</button>
          <button type="button" class="cpp-tile" onClick={() => setSheet('docs')}><span class="cpp-tile-ic" aria-hidden="true">☑</span>Documents checklist</button>
          <button type="button" class="cpp-tile" onClick={() => setSheet('navigator')}><span class="cpp-tile-ic" aria-hidden="true">☎</span>Find a navigator</button>
        </div>
      )}
      <p>Which programs are you applying for?</p>
      {PROGRAMS.map(p => (
        <label key={p.id} class="cpp-check"><input type="checkbox" checked={app.programs.includes(p.id)} onChange={() => toggleProgram(p.id)} /><span>{p.name}</span></label>
      ))}
    </div>,
    <div>
      <div class="cpp-fields">
        {field('first_name', 'First name')}{field('last_name', 'Last name')}
        {field('email', 'Email *', 'email')}{field('phone', 'Phone', 'tel')}
        <p class="cpp-note">* Required. We use it to send your secure link.</p>
      </div>
      {app.orderId && <p class="cpp-muted">Locked: a verification order already uses these details.</p>}
    </div>,
    // Rule 1/2: the order page is the step's content; nothing of ours above it.
    <div class="cpp-income">
      {/* Rule 3: these declarations decide the products, so they stay, and settling them
          mounts the order page directly. */}
      <div class="cpp-declare">
        {question('job', 'Do you have a job or earn income?')}
        {ans.job != null && question('account', 'Do you have a bank account?')}
      </div>
      {nothing && <p class="cpp-muted">No job and no bank account: nothing needs verifying.</p>}
      {app.verified && (
        // Rule 9: the verified result, read-only, with an edit affordance.
        <div class="cpp-result">
          <span class="cpp-verified">✓ Verified</span>
          <span>{route?.name}</span>
          <button type="button" class="cpp-link" onClick={editIncome}>Edit</button>
        </div>
      )}
      {route && !nothing && !app.verified && (<>
        {manualOpen ? (
          // Manual fallback: the embed is torn down; enter income by hand, attach a document,
          // or jump back to connecting (which reopens the same order).
          <div class="cpp-manual">
            <div class="cpp-manual-head">
              <h3>{wantsIncome ? 'Enter your income manually' : 'Enter your bank details manually'}</h3>
              <p class="cpp-muted">Based on your answers. A caseworker reviews what you enter if you don't connect.</p>
            </div>
            {wantsIncome && (
              <div class="cpp-manual-sect">
                <h4>Employment &amp; income</h4>
                <div class="cpp-fields">
                  <label class="cpp-field"><span>Employer</span><input value={m.employer || ''} onInput={setManual('employer')} placeholder="e.g. Home Depot" /></label>
                  <label class="cpp-field"><span>Job title</span><input value={m.title || ''} onInput={setManual('title')} placeholder="e.g. Sales Associate" /></label>
                  <label class="cpp-field"><span>Employment status</span>
                    <select value={m.status || ''} onChange={setManual('status')}>
                      <option value="">Select…</option><option>Full-time</option><option>Part-time</option><option>Self-employed</option><option>Seasonal</option>
                    </select></label>
                  <label class="cpp-field"><span>Pay frequency</span>
                    <select value={m.frequency || ''} onChange={setManual('frequency')}>
                      <option value="">Select…</option><option>Weekly</option><option>Every two weeks</option><option>Twice a month</option><option>Monthly</option>
                    </select></label>
                  <label class="cpp-field"><span>Gross monthly pay</span><input inputmode="decimal" value={m.amount || ''} onInput={setManual('amount')} placeholder="$ per month" /></label>
                  <label class="cpp-field"><span>Started</span><input type="month" value={m.startDate || ''} onInput={setManual('startDate')} /></label>
                </div>
              </div>
            )}
            {wantsAssets && (
              <div class="cpp-manual-sect">
                <h4>Bank account</h4>
                <div class="cpp-fields">
                  <label class="cpp-field"><span>Bank name</span><input value={m.bankName || ''} onInput={setManual('bankName')} placeholder="e.g. Chase" /></label>
                  <label class="cpp-field"><span>Current balance</span><input inputmode="decimal" value={m.balance || ''} onInput={setManual('balance')} placeholder="$" /></label>
                </div>
              </div>
            )}
            <label class="cpp-doc-drop">
              <input type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={e => { const n = e.currentTarget.files?.[0]?.name; if (n) patch({ manual: { ...(app.manual || {}), doc: n } }); }} />
              <span>{m.doc ? `✓ Attached: ${m.doc}` : 'Or upload a pay stub, W-2, or bank statement (PDF or image)'}</span>
            </label>
            <div class="cpp-manual-foot">
              <button type="button" class="cpp-btn" onClick={connectInstead}>Connect my accounts instead</button>
              <button type="button" class="cpp-btn-ghost" onClick={useManual}>Use this information</button>
            </div>
            <p class="cpp-muted">Connecting is quick and read-only. Truv never sees your password, and you can disconnect anytime.</p>
          </div>
        ) : manualDeferred ? (
          // Manual entry accepted: a read-only summary (mirrors the verified card) so the live
          // widget does not remount over what the applicant typed. Edit reopens the form; connect
          // discards it and reinitializes the order.
          <div class="cpp-result">
            <span class="cpp-verified">✓ Entered manually</span>
            <span>{[m.amount ? `$${m.amount}/month` : null, (m.bankName || m.balance) ? 'bank details' : null, m.doc ? 'document attached' : null].filter(Boolean).join(' · ') || 'Details entered by hand'} · a caseworker will review it</span>
            <button type="button" class="cpp-link" onClick={openManual}>Edit</button>
            <button type="button" class="cpp-link" onClick={connectInstead}>Connect my accounts instead</button>
          </div>
        ) : handoff && !handoff.here ? (
          // Waiting screen: the verification is on the applicant's phone.
          <div class="cpp-phone">
            <h3>Check your phone</h3>
            <p>We sent a link {handoff.via === 'email' ? 'by email' : 'by text'} to <strong>{handoff.to}</strong>. Open it to finish. This page updates when you're done.</p>
            <ul class="cpp-parts">
              {route.products.map(p => {
                const here = handoff.doneHere.includes(p);
                const there = handoffStatus?.done.includes(p);
                return <li key={p}><span>{p === 'income' ? 'Income and employment' : 'Bank accounts'}</span>
                  <span class={here || there ? 'cpp-ok' : 'cpp-muted'}>{here ? '✓ Connected here' : there ? '✓ Connected on your phone' : 'Waiting for your phone'}</span></li>;
              })}
            </ul>
            {handoff.shareUrl && (
              <p class="cpp-sharelink">Your secure link: <a href={handoff.shareUrl} target="_blank" rel="noreferrer">{handoff.shareUrl}</a> <span class="cpp-muted">(real Truv page, resumes this order)</span></p>
            )}
            <div class="cpp-escapes">
              <button type="button" class="cpp-link" onClick={() => patch({ handoff: { ...handoff, here: true }, dialogClosed: false })}>Do it here instead</button>
              <button type="button" class="cpp-link" onClick={openManual}>{manualLabel}</button>
            </div>
          </div>
        ) : inline ? (
          <>
            <div class="cpp-inline-wrap">
              <div ref={inlineRef} class="cpp-inline-body" data-loading={busy && !bridgeOpen ? 'true' : undefined} />
              {busy && !bridgeOpen && <p class="cpp-inline-loading" role="status">Opening your verification…</p>}
            </div>
            {app.orderId && (
              <div class="cpp-escapes">
                {!connected && <button type="button" class="cpp-link" onClick={openManual}>{manualLabel}</button>}
                <button type="button" class="cpp-btn-ghost" onClick={openSend} disabled={busy || signingIn || sendOpen}
                  title={signingIn ? 'Finish or close the sign-in first' : undefined}>Email or text me this link</button>
              </div>
            )}
          </>
        ) : !bridgeOpen && (
          // Dialog display: button-triggered, with a proactive chooser once it has been closed.
          <div class="cpp-dialog-closed">
            {busy ? (
              <p class="cpp-muted">Opening your verification…</p>
            ) : !app.dialogOpened ? (
              <>
                <p>Verify your income with Truv. It opens in a secure window over this page, the way the rest of this portal opens things.</p>
                <div class="cpp-chooser">
                  <button type="button" class="cpp-btn" onClick={() => patch({ dialogOpened: true, dialogClosed: false })}>Verify my income</button>
                  <button type="button" class="cpp-link" onClick={openManual}>{manualLabel}</button>
                  <button type="button" class="cpp-link" onClick={() => setSheet('why-income')}>Why we ask</button>
                </div>
              </>
            ) : (
              <>
                <p><strong>You closed Truv before finishing.</strong> Pick up where you left off:</p>
                <div class="cpp-chooser">
                  <button type="button" class="cpp-btn" onClick={() => { setRelaunch(n => n + 1); patch({ dialogClosed: false }); }}>Reopen verification</button>
                  <button type="button" class="cpp-btn-ghost" onClick={openHandoffModal} disabled={busy || signingIn}>Finish on another device</button>
                  <button type="button" class="cpp-link" onClick={openManual}>{manualLabel}</button>
                </div>
              </>
            )}
          </div>
        )}
        {signingIn && !manualOpen && <p class="cpp-muted">Finish or close the sign-in first to send the link to your phone.</p>}
        {sendOpen && !handoff && (
          <div class="cpp-send">
            <fieldset class="cpp-send-via"><legend>Where should we send the link?</legend>
              <div class="cpp-send-opts">
                {[['email', 'Email'], ['phone', 'Text']].map(([v, l]) => (
                  <label key={v} class="cpp-check"><input type="radio" name="send-via" checked={sendVia === v}
                    onChange={() => { setSendVia(v); setSendTo(v === 'email' ? f.email : f.phone); }} /><span>{l}</span></label>
                ))}
              </div>
            </fieldset>
            <div class="cpp-row">
              <input class="cpp-send-to" type={sendVia === 'email' ? 'email' : 'tel'} value={sendTo} onInput={e => setSendTo(e.currentTarget.value)}
                placeholder={sendVia === 'email' ? 'name@domain.com' : '4155554193'} aria-label={sendVia === 'email' ? 'Email address' : 'Mobile number'} />
              <button type="button" class="cpp-btn" onClick={sendToPhone} disabled={busy || !sendTo.trim()}>{busy ? 'Sending…' : 'Send link'}</button>
              <button type="button" class="cpp-link" onClick={() => setSendOpen(false)}>Cancel</button>
            </div>
          </div>
        )}
        {stepMsg && <p class="cpp-muted" role="alert">{stepMsg}</p>}
      </>)}
    </div>,
    <div class="cpp-review">
      <dl>
        <dt>Programs</dt><dd>{app.programs.map(id => PROGRAMS.find(p => p.id === id)?.name).join(', ') || 'None'}</dd>
        <dt>Applicant</dt><dd>{f.first_name} {f.last_name} · {f.email}</dd>
        <dt>Verification</dt><dd>{nothing ? 'Nothing to verify'
          : app.verified ? `${route.name}: verified`
          : m.amount ? `Entered manually: $${m.amount}/month`
          : m.doc ? 'Document attached, pending review'
          : (m.balance || m.bankName) ? 'Entered manually, pending review'
          : handoff ? 'Sent to your phone, not yet verified'
          : 'Not yet verified'}</dd>
      </dl>
      {app.submitted ? (
        // Terminal state: one clean way out, no walking back into a submitted application.
        <>
          <p class="cpp-ok" role="status">Application submitted. Case number {app.caseNumber}.</p>
          <div class="cpp-row"><button type="button" class="cpp-btn" onClick={backToStart}>Back to the start screen</button></div>
        </>
      ) : (
        <div class="cpp-row">
          {/* Demo stops here: submitting is a placeholder, nothing is sent anywhere. */}
          <button type="button" class="cpp-btn" disabled={!!lockReason(3)} onClick={() => { discardCase(app.caseNumber); patch({ submitted: true }); }}>Submit application</button>
          <button type="button" class="cpp-btn-ghost" onClick={startOver}>Start over</button>
        </div>
      )}
    </div>,
  ];

  const status = (i) => lockReason(i) ? 'locked' : done[i] ? 'done' : 'open';
  const controls = (
    <div class="cpp-controls">
      <button type="button" class="cpp-link" onClick={save} disabled={busy}>Save and finish later</button>
      <button type="button" class="cpp-link cpp-danger" onClick={startOver}>Start over</button>
    </div>
  );
  const agency = app.agency || DEFAULT_AGENCY;
  const header = (
    <header class="cpp-masthead">
      <div class="cpp-govbar"><div class="cpp-wrap">{agency.official} · <span class="cpp-lock">Secure &amp; private</span></div></div>
      <div class="cpp-agency"><div class="cpp-wrap cpp-agency-row">
        <div class="cpp-brand">
          <StateSeal />
          <span class="cpp-brand-txt"><strong>{agency.name}</strong><small>{agency.dept}</small></span>
        </div>
        <nav class="cpp-util" aria-label="Utility">
          {inline ? (
            <><span>Español</span><span>Help</span></>
          ) : (
            // Button variant: utility items are buttons that open overlays, like a real marketplace.
            <>
              <button type="button" class="cpp-util-btn" onClick={() => setSheet('language')}>Español</button>
              <button type="button" class="cpp-util-btn" onClick={() => setSheet('help')}>Help</button>
              <button type="button" class="cpp-util-btn cpp-util-chat" onClick={() => setSheet('chat')}>Live chat</button>
            </>
          )}
          <span class="cpp-signed">Signed in as {app.form.first_name}</span>
        </nav>
      </div></div>
    </header>
  );
  const titleBar = (
    <div class="cpp-titlebar"><div class="cpp-wrap">
      <h1>{agency.title}</h1>
      <div class="cpp-case"><span>Case number</span><strong>{app.caseNumber}</strong><small>Keep this number. You need it to come back to your application.</small></div>
    </div></div>
  );
  const footer = (
    <footer class="cpp-portal-foot"><div class="cpp-wrap cpp-foot-grid">
      <div class="cpp-foot-brand"><strong>{agency.name}</strong><p>{agency.dept}. Demo environment, not affiliated with any state agency.</p></div>
      <nav class="cpp-foot-links" aria-label="Footer"><span>Privacy &amp; Security</span><span>Accessibility</span><span>Nondiscrimination</span><span>Contact us</span></nav>
      <div class="cpp-foot-stamp">Income verification by Truv · Environment: DEMO · Build CP-R1.0-DEMO</div>
    </div></footer>
  );
  // Side summary for the slide layout: where the applicant is and what is left.
  const aside = (
    <aside class="cpp-aside">
      <h3>Your application</h3>
      <ul class="cpp-checklist">
        {STEP_TITLES.map((t, j) => <li key={t} class={`is-${status(j)}${j === app.step ? ' is-here' : ''}`} aria-current={j === app.step ? 'step' : undefined}><span class="cpp-dot" aria-hidden="true">{status(j) === 'done' ? '✓' : j + 1}</span>{t}<span class="cpp-sr-only">{status(j) === 'done' ? ' (completed)' : status(j) === 'locked' ? ' (locked, finish earlier steps first)' : j === app.step ? ' (current step)' : ''}</span></li>)}
      </ul>
      {controls}
    </aside>
  );

  // Button variant: the in-portal overlay these buttons open. It sits over the page the same
  // way Truv's dialog does, so Truv matches a portal that already opens things with buttons.
  const sheetData = sheet ? SHEETS[sheet] : null;
  const sheetEl = sheetData && (
    <div class="cpp-sheet-backdrop" onClick={() => setSheet(null)}>
      <div class="cpp-sheet" role="dialog" aria-modal="true" aria-label={sheetData.title} tabIndex={-1} ref={modalRef} onClick={e => e.stopPropagation()}>
        <div class="cpp-sheet-head"><h3>{sheetData.title}</h3><button type="button" class="cpp-sheet-close" aria-label="Close" onClick={() => setSheet(null)}>✕</button></div>
        <div class="cpp-sheet-body">{sheetData.body}</div>
      </div>
    </div>
  );

  // Hero + scrolling single-page layout (button variant). Every section is on the page; later
  // ones show a locked placeholder until the earlier ones are done, so data integrity holds.
  if (scroll) {
    const sec = (j) => {
      const sLocked = !!lockReason(j);
      return (
        <section key={j} id={`cp-sec-${j}`} class={`cpp-scard${sLocked ? ' is-locked' : ''}${done[j] ? ' is-done' : ''}`}>
          <div class="cpp-scard-head">
            <span class="cpp-scard-num" aria-hidden="true">{done[j] ? '✓' : j + 1}</span>
            <h2>{STEP_TITLES[j]}</h2>
          </div>
          {sLocked ? (
            <p class="cpp-locked-msg"><span class="cpp-lock-ic" aria-hidden="true">🔒</span>{lockReason(j)}.</p>
          ) : (<>
            {bodies[j]}
            {j < 3 && (
              <div class="cpp-scard-foot">
                <button type="button" class="cpp-btn" disabled={!done[j]}
                  onClick={(e) => { scrollToSection(j + 1, e.currentTarget); patch({ step: Math.max(app.step, j + 1) }); }}>
                  {j === 2 && deferred ? 'Continue without verifying here' : 'Continue'}
                </button>
                {j === 0 && <button type="button" class="cpp-link" onClick={() => setSheet('estimator')}>Estimate my cost</button>}
                {j === 1 && <button type="button" class="cpp-link" onClick={() => setSheet('docs')}>What documents do I need?</button>}
              </div>
            )}
          </>)}
        </section>
      );
    };
    return (
      <div class="cpp-portal cpp-scroll" data-theme={app.theme}>
        {header}
        <section class="cpp-hero">
          <div class="cpp-wrap cpp-hero-inner">
            <div class="cpp-hero-copy">
              <span class="cpp-hero-badge">Open enrollment is on</span>
              <h1>{agency.title}</h1>
              <p class="cpp-hero-sub">Find a plan that fits your budget, see if you qualify for savings, and verify your income in minutes. Nothing to mail in.</p>
              <div class="cpp-hero-cta">
                <button type="button" class="cpp-btn cpp-btn-lg" onClick={(e) => scrollToSection(0, e.currentTarget)}>Start my application</button>
                <button type="button" class="cpp-btn-ghost cpp-btn-lg" onClick={() => setSheet('plans')}>Browse plans</button>
                <button type="button" class="cpp-btn-ghost cpp-btn-lg" onClick={() => setSheet('estimator')}>Estimate my cost</button>
              </div>
              <div class="cpp-hero-trust"><span>Secure &amp; private</span><span>Free to apply</span><span>Help in your language</span></div>
            </div>
            <aside class="cpp-hero-card">
              <h3>Check your eligibility</h3>
              <p>Answer a few questions to see which programs and savings you may qualify for.</p>
              <button type="button" class="cpp-btn" onClick={(e) => scrollToSection(0, e.currentTarget)}>Check if I qualify</button>
              <button type="button" class="cpp-link" onClick={() => setSheet('navigator')}>Or talk to a navigator</button>
              <p class="cpp-hero-case">Case number <strong>{app.caseNumber}</strong></p>
            </aside>
          </div>
        </section>
        <section class="cpp-hiw"><div class="cpp-wrap">
          <h2>How it works</h2>
          <div class="cpp-hiw-grid">
            <div class="cpp-hiw-step"><span class="cpp-hiw-ic" aria-hidden="true">1</span><h4>Tell us about you</h4><p>Your household and the programs you want to apply for.</p></div>
            <div class="cpp-hiw-step"><span class="cpp-hiw-ic" aria-hidden="true">2</span><h4>Verify your income</h4><p>Connect with Truv in minutes, or enter it by hand.</p><button type="button" class="cpp-link" onClick={() => setSheet('why-income')}>Why we ask</button></div>
            <div class="cpp-hiw-step"><span class="cpp-hiw-ic" aria-hidden="true">3</span><h4>Pick your coverage</h4><p>Compare plans and enroll in the one that fits.</p><button type="button" class="cpp-link" onClick={() => setSheet('plans')}>Compare plans</button></div>
          </div>
        </div></section>
        <main class="cpp-scrollpage cpp-wrap">
          <h2 class="cpp-scroll-title">Your application</h2>
          {[0, 1, 2, 3].map(sec)}
        </main>
        <div class="cpp-sticky-actions"><div class="cpp-wrap cpp-sticky-inner">
          <span class="cpp-muted">Case {app.caseNumber}</span>
          <div class="cpp-sticky-btns">
            <button type="button" class="cpp-link" onClick={() => setSheet('help')}>Need help?</button>
            <button type="button" class="cpp-link" onClick={save} disabled={busy}>Save and finish later</button>
            <button type="button" class="cpp-link cpp-danger" onClick={startOver}>Start over</button>
          </div>
        </div></div>
        {footer}
        {sheetEl}
        {handoffModal && (
          // Backed out of the bridge: a popup (styled like the bridge) offering the email/text
          // handoff. Closing it (✕ or the backdrop) reveals the chooser underneath (reopen the
          // bridge, enter manually, or send a link again).
          <div class="cpp-sheet-backdrop" onClick={closeHandoffModal}>
            <div class="cpp-sheet cpp-handoff" role="dialog" aria-modal="true" aria-label="Finish on another device" tabIndex={-1} ref={modalRef} onClick={e => e.stopPropagation()}>
              <div class="cpp-sheet-head">
                <h3>Finish on another device</h3>
                <button type="button" class="cpp-sheet-close" aria-label="Close" onClick={closeHandoffModal}>✕</button>
              </div>
              <div class="cpp-sheet-body">
                <p>Short on time? We'll send a secure link so you can finish verifying your income on your phone or another device. It picks up right where you left off.</p>
                <fieldset class="cpp-send-via"><legend>How should we send the link?</legend>
                  <div class="cpp-send-opts">
                    {[['email', 'Email'], ['phone', 'Text']].map(([v, l]) => (
                      <label key={v} class="cpp-check"><input type="radio" name="handoff-via" checked={sendVia === v}
                        onChange={() => { setSendVia(v); setSendTo(v === 'email' ? f.email : f.phone); }} /><span>{l}</span></label>
                    ))}
                  </div>
                </fieldset>
                <label class="cpp-field cpp-handoff-field"><span>{sendVia === 'email' ? 'Email address' : 'Mobile number'}</span>
                  <input class="cpp-send-to" type={sendVia === 'email' ? 'email' : 'tel'} value={sendTo} onInput={e => setSendTo(e.currentTarget.value)}
                    placeholder={sendVia === 'email' ? 'name@domain.com' : '4155554193'} /></label>
                <button type="button" class="cpp-btn cpp-handoff-send" onClick={sendToPhone} disabled={busy || !sendTo.trim()}>{busy ? 'Sending…' : 'Send link'}</button>
                {stepMsg && <p class="cpp-handoff-msg" role="alert">{stepMsg}</p>}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Stepped (wizard) layout - the one state benefits apps actually ship.
  const i = app.step;
  const blocked = i < 3 && !done[i] ? why[i] : null;
  return (
    <div class="cpp-portal" data-theme={app.theme}>{header}{titleBar}
      <ol class="cpp-stepbar cpp-wrap">{STEP_TITLES.map((t, j) => <li key={t} class={j === i ? 'is-current' : status(j) === 'done' ? 'is-done' : ''} aria-current={j === i ? 'step' : undefined}><span>Step {j + 1}</span>{t}<span class="cpp-sr-only">{status(j) === 'done' ? ' (completed)' : status(j) === 'locked' ? ' (locked)' : j === i ? ' (current)' : ''}</span></li>)}</ol>
      <div class="cpp-slide-grid cpp-wrap">
      <main class="cpp-section cpp-slide">
        <h2>{i + 1}. {STEP_TITLES[i]}</h2>
        {bodies[i]}
        {i < 3 && (
          <div class="cpp-row cpp-slide-nav">
            <button type="button" class={`cpp-btn-ghost${i === 0 ? ' is-hidden' : ''}`} disabled={i === 0} onClick={() => goto(i - 1)}>Back</button>
            <span class="cpp-muted">{blocked}</span>
            <button type="button" class="cpp-btn" disabled={!!blocked} onClick={() => goto(i + 1)}>{i === 2 && deferred ? 'Continue without verifying here' : 'Continue'}</button>
          </div>
        )}
        {i === 3 && !app.submitted && (
          <div class="cpp-row cpp-slide-nav">
            <button type="button" class="cpp-btn-ghost" onClick={() => goto(2)}>Back</button>
          </div>
        )}
      </main>
      {aside}
      </div>
      {footer}
      {sheetEl}
    </div>
  );
}
