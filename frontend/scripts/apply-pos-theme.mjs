import fs from "fs";

const globalsPath = new URL("../src/app/globals.css", import.meta.url);
let s = fs.readFileSync(globalsPath, "utf8").replace(/\r\n/g, "\n");

s = s.replace(
  /:root \{\n  --font-dm-sans: "Plus Jakarta Sans";\n  --font-playfair: "Cormorant Garamond";\n\}\n\n:root \{[\s\S]*?\n\}/,
  `:root {
  --font-sans-family: "Inter";
  --font-display-family: "Outfit";
  --font-dm-sans: var(--font-sans-family), "Inter";
  --font-playfair: var(--font-display-family), "Outfit";
}

:root {
  --bg: #090909;
  --bg-elevated: #141414;
  --bg-card: #1c1c1c;
  --bg-soft: #222222;
  --bg-sidebar: rgba(20, 20, 20, 0.72);
  --border: rgba(198, 160, 74, 0.18);
  --border-strong: rgba(198, 160, 74, 0.35);
  --gold: #c6a04a;
  --gold-bright: #e6c982;
  --gold-dim: #b89550;
  --gold-soft: rgba(198, 160, 74, 0.14);
  --navy: #090909;
  --champagne: #e6c982;
  --text: #f5f0e6;
  --text-muted: #a8a29a;
  --text-dim: #7a746c;
  --danger: #e05a5a;
  --orange: #d4a017;
  --success: #3d9b6e;
  --info: #5b8def;
  --purple: #9b7bd4;
  --overlay: rgba(0, 0, 0, 0.65);
  --shadow: 0 1px 3px rgba(0, 0, 0, 0.45);
  --shadow-lift: 0 8px 28px rgba(0, 0, 0, 0.55);
  --on-gold: #090909;
  --header-h: 4.5rem;
}`
);

s = s.replace(
  "--font-display: var(--font-playfair), ui-serif, Georgia, serif;",
  "--font-display: var(--font-playfair), ui-sans-serif, system-ui, sans-serif;"
);

const start = s.indexOf(".menu-theme {");
const endMarker = "@media (prefers-reduced-motion: reduce) {";
const endStart = s.lastIndexOf(endMarker);
if (start === -1 || endStart === -1) {
  throw new Error(`markers not found start=${start} end=${endStart}`);
}
const transitionIdx = s.indexOf("transition: none !important;", endStart);
const endBrace = s.indexOf("\n}", transitionIdx);
const after = s.slice(endBrace + 2);
const before = s.slice(0, start);
// Preserve utility classes that lived above .menu-theme (access-gate etc. may be inside)
s = `${before}@import "./menu-theme.css";\n${after}`;

// access-gate was inside the removed block — restore a dark-theme version if missing
if (!s.includes(".access-gate")) {
  s += `
.access-gate {
  position: fixed;
  inset: 0;
  z-index: 90;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.25rem;
  background:
    radial-gradient(700px 360px at 50% 8%, rgba(198, 160, 74, 0.18), transparent 70%),
    rgba(9, 9, 9, 0.92);
  backdrop-filter: blur(16px);
  animation: fade-in 0.3s ease-out both;
}

.access-gate-ring {
  animation: pulse-ring 2.4s ease-out infinite;
}

.no-scrollbar {
  scrollbar-width: none;
}

.no-scrollbar::-webkit-scrollbar {
  display: none;
}
`;
}

fs.writeFileSync(globalsPath, s);

const layoutPath = new URL("../src/app/layout.tsx", import.meta.url);
let layout = fs.readFileSync(layoutPath, "utf8");
layout = layout.replace(
  /family=Cormorant\+Garamond:wght@500;600;700&family=Great\+Vibes&family=Plus\+Jakarta\+Sans:wght@400;500;600;700/,
  "family=Inter:wght@400;500;600;700&family=Outfit:wght@500;600;700"
);
fs.writeFileSync(layoutPath, layout);

const adminLayout = new URL("../src/app/admin/(protected)/layout.tsx", import.meta.url);
let admin = fs.readFileSync(adminLayout, "utf8");
admin = admin.replace(/\r\n/g, "\n");
admin = admin.replace(/, Gift/, "");
admin = admin.replace(
  /\n          <Link\n            href="\/admin\/rewards"\n[\s\S]*?\n          <\/Link>/,
  ""
);
fs.writeFileSync(adminLayout, admin);

const pricingPath = new URL("../src/lib/order-pricing.ts", import.meta.url);
let pricing = fs.readFileSync(pricingPath, "utf8");
pricing = pricing.replace(
  /export function orderFlowPaths\(slug: string, table: number\) \{[\s\S]*?\n\}/,
  `export function orderFlowPaths(slug: string, table: number) {
  const base = \`/r/\${encodeURIComponent(slug)}/t/\${table}\`;
  return {
    home: base,
    menu: \`\${base}?view=menu\`,
    cart: \`\${base}?view=cart\`,
    checkout: \`\${base}?view=checkout\`,
    order: (orderId: string, view?: "confirm" | "track" | "live" | "thanks") =>
      \`\${base}/order/\${encodeURIComponent(orderId)}\${view ? \`?view=\${view}\` : ""}\`,
  };
}`
);
fs.writeFileSync(pricingPath, pricing);

for (const rel of [
  "../src/app/r/[slug]/t/[table]/rewards/page.tsx",
  "../src/app/r/[slug]/t/[table]/rewards/join/page.tsx",
  "../src/app/r/[slug]/t/[table]/rewards/history/page.tsx",
]) {
  const target = new URL(rel, import.meta.url);
  fs.mkdirSync(new URL(".", target), { recursive: true });
  fs.writeFileSync(
    target,
    `import { redirect } from "next/navigation";

type Props = { params: Promise<{ slug: string; table: string }> };

export default async function RewardsRedirectPage({ params }: Props) {
  const { slug, table } = await params;
  redirect(\`/r/\${encodeURIComponent(slug)}/t/\${table}\`);
}
`
  );
}

console.log("Digital-Ordering-Menu theme + rewards strip applied");
