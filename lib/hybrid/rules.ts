import { z } from "zod";
const int = z.number().int().positive().max(10000000);
const label = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[^<>\p{Cc}]+$/u);
const color = z.string().regex(/^#[a-f0-9]{6}$/i);
const design = z.object({
  title: label,
  paper: color,
  ink: color,
  accent: color,
  logo: z
    .string()
    .max(600)
    .regex(
      /^(?:|\/brands\/oja\/logo.jpg|https:\/\/[a-zA-Z0-9.-]+\.public\.blob\.vercel-storage\.com\/[\w./-]+)$/,
    ),
});
const reward = z.object({
  name: label,
  enabled: z.boolean(),
  value: int.or(z.literal(0)),
  type: z.enum([
    "gift",
    "package",
    "single",
    "first",
    "friend",
    "session",
    "socks",
  ]),
});
export const rewardTypes = {
  package: "Package discount",
  first: "First package discount",
  single: "Single session discount",
  friend: "Friend’s first session",
  socks: "Grip socks",
  session: "Free session",
  gift: "Other gift",
};
export function discountUnit(type: string) {
  return type === "package"
    ? "EGP"
    : ["single", "first", "friend"].includes(type)
      ? "%"
      : "";
}
export function validDiscounts(r: Rules) {
  return [...r.shop, ...r.milestones].every((x) => {
    const unit = discountUnit(x.type);
    return (
      !x.enabled ||
      !unit ||
      (x.value > 0 &&
        (unit === "EGP" || x.value <= (x.type === "single" ? 99 : 100)))
    );
  });
}
export const rulesSchema = z
  .object({
    standard: design,
    gold: design,
    target: int.max(30),
    cycleDays: int.max(730),
    months: int.max(60),
    rate: int.max(1000),
    pointValue: z.number().positive().max(100),
    firstOnVisit: z.boolean(),
    queueOnVisit: z.boolean(),
    receptionDailyLimit: z.number().int().min(0).max(10000).default(0),
    packageExceptions: z.boolean().default(false),
    freezeMessage: label.default("Package frozen"),
    resumeMessage: label.default("Package resumed"),
    extendMessage: label.default("Package extended"),
    activationMessage: label.default("Package activated"),
    welcomeOnJoin: z.boolean(),
    packages: z
      .array(
        z.object({
          sessions: int.max(1000),
          price: int,
          days: int.max(1095),
          enabled: z.boolean(),
        }),
      )
      .max(80),
    milestones: z.array(reward.extend({ stamp: int })).max(30),
    shop: z.array(reward.extend({ cost: int })).max(100),
    bonuses: z
      .array(
        z.object({
          kind: z.enum([
            "first",
            "renew",
            "upgrade",
            "monthly",
            "friendVisit",
            "friendPackage",
          ]),
          threshold: int,
          amount: int,
          enabled: z.boolean(),
        }),
      )
      .max(30),
    leadDays: int.max(90),
    inactiveDays: int.max(365),
    messages: z.record(
      z.enum([
        "single",
        "purchase",
        "renew",
        "attend",
        "tier",
        "redeem",
        "expiry",
        "bonus",
        "gift",
        "inactive",
      ]),
      label,
    ),
  })
  .refine(
    (r) =>
      r.milestones.every((m) => !m.enabled || m.stamp <= r.target) &&
      new Set(r.milestones.filter(m => m.enabled).map(m => m.stamp)).size === r.milestones.filter(m => m.enabled).length &&
      new Set(
        r.bonuses.map((b) =>
          b.kind === "monthly" ? b.kind + b.threshold : b.kind,
        ),
      ).size === r.bonuses.length,
  );
export type Rules = z.infer<typeof rulesSchema>;
// Validate a new programme without rewriting any historical purchase or cycle.
export function programmeProblem(r: Rules): string | undefined {
  const outside = r.milestones.find(m => m.enabled && m.stamp > r.target);
  if (outside) return 'Move or turn off "' + outside.name + '" at stamp ' + outside.stamp + ' before saving a ' + r.target + '-stamp cycle.';
  const active = r.milestones.filter(m => m.enabled);
  if (new Set(active.map(m => m.stamp)).size !== active.length)
    return "Only one active reward is allowed at each stamp. Move or turn off the duplicate.";
  const packages = r.packages.filter(p => p.enabled);
  if (new Set(packages.map(p => [p.sessions, p.price, p.days].join(":"))).size !== packages.length)
    return "Two active packages have identical sessions, price and validity.";
  if (!validDiscounts(r)) return "Enter a positive discount in EGP or 1–100% (up to 99% for a paid single).";
  const parsed = rulesSchema.safeParse(r);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return issue.path.length ? "Check " + issue.path.join(" · ") + ": " + issue.message : "Check duplicate bonus thresholds and programme values.";
  }
}
const logo = "/brands/oja/logo.jpg";
export const oja: Rules = {
  standard: {
    title: "OJA Standard Club",
    paper: "#FFFFEB",
    ink: "#486A59",
    accent: "#95ADA0",
    logo,
  },
  gold: {
    title: "OJA Gold Club",
    paper: "#EBD5A5",
    ink: "#213F35",
    accent: "#826636",
    logo,
  },
  target: 10,
  cycleDays: 120,
  months: 12,
  rate: 10,
  pointValue: 0.5,
  firstOnVisit: true,
  queueOnVisit: true,
  receptionDailyLimit: 100,
  packageExceptions: true,
  freezeMessage: "Package frozen",
  resumeMessage: "Package resumed",
  extendMessage: "Package extended",
  activationMessage: "Package activated",
  welcomeOnJoin: false,
  packages: [4, 6, 8, 12, 16, 24].map((sessions, i) => ({
    sessions,
    price: [1800, 2600, 3400, 4800, 6000, 8400][i],
    days: sessions < 12 ? 30 : sessions === 12 ? 45 : 60,
    enabled: true,
  })),
  milestones: [
    {
      stamp: 3,
      type: "first",
      name: "10% off your first package",
      value: 10,
      enabled: true,
    },
    {
      stamp: 5,
      type: "socks",
      name: "Free pair of grip socks",
      value: 0,
      enabled: true,
    },
    {
      stamp: 8,
      type: "single",
      name: "50% off next single session",
      value: 50,
      enabled: true,
    },
    {
      stamp: 10,
      type: "session",
      name: "Free Reformer Pilates session",
      value: 0,
      enabled: true,
    },
  ],
  shop: [200, 400, 500, 600, 650, 1000, 1500, 2000, 3000].map((cost, i) => {
    const value = [100, 200, 50, 300, 0, 0, 750, 0, 0][i];
    return {
      cost,
      value,
      enabled: true,
      type:
        cost === 500
          ? "friend"
          : value
            ? "package"
            : cost === 650
              ? "socks"
              : "session",
      name:
        cost === 500
          ? "50% off a friend’s first session"
          : value
            ? "EGP " + value + " off next package"
            : cost === 650
              ? "Free pair of grip socks"
              : cost === 1000
                ? "Free Reformer Pilates session"
                : cost === 2000
                  ? "Reformer session for two"
                  : "Three free Reformer Pilates sessions",
    };
  }),
  bonuses: (
    [
      "first",
      "renew",
      "upgrade",
      "monthly",
      "monthly",
      "friendVisit",
      "friendPackage",
    ] as const
  ).map((kind, i) => ({
    kind,
    threshold: [1, 1, 1, 8, 12, 1, 8][i],
    amount: i === 6 ? 300 : 100,
    enabled: true,
  })),
  leadDays: 7,
  inactiveDays: 30,
  messages: {
    single: "Stamp added",
    purchase: "Package purchased",
    renew: "Package renewed",
    attend: "Session recorded",
    tier: "Membership changed",
    redeem: "Reward redeemed",
    expiry: "Expiring soon",
    bonus: "Bonus earned",
    gift: "Gift unlocked",
    inactive: "We miss you",
  },
};
export const starter: Rules = {
  ...oja,
  receptionDailyLimit: 0,
  packageExceptions: false,
  firstOnVisit: false,
  standard: { ...oja.standard, title: "Standard", logo: "" },
  gold: {
    paper: "#70552D",
    ink: "#FFFFEB",
    accent: "#E4C48C",
    title: "Gold",
    logo: "",
  },
  packages: [],
  shop: [],
  milestones: [],
  bonuses: oja.bonuses.map((b) => ({ ...b, enabled: false })),
};
const id = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[\w:-]+$/);
export const command = z
  .object({
    kind: z.enum([
      "single",
      "purchase",
      "attend",
      "tier",
      "redeem",
      "refer",
      "reverse",
      "join",
      "notice",
      "adjust",
      "award",
      "freeze",
      "resume",
      "extend",
    ]),
    tier: z.enum(["standard", "gold"]).optional(),
    index: z.number().int().min(0).max(99).optional(),
    price: int.optional(),
    discount: z.number().int().nonnegative().max(10000000).default(0),
    gifts: z.array(id).max(25).default([]),
    shop: z.array(z.number().int().min(0).max(99)).max(25).default([]),
    target: id.optional(),
    reason: label.optional(),
    days: int.max(1095).optional(),
    repeat: z.boolean().default(false),
    amount: z.number().int().min(-1000000).max(1000000).optional(),
  })
  .strict();
export type Command = z.infer<typeof command>;
