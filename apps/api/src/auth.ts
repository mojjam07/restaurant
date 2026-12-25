import { loadAccess } from "./scope.js";
import { Router, type RequestHandler, type Response } from "express";
import { createHash, randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { User, Session, Branch, Restaurant } from "./models.js";
import { sendMail } from "./notify.js";
import type { Role } from "./flow.js";

const SECRET = process.env.JWT_SECRET!;
const ORIGINS = (process.env.WEB_ORIGIN ?? "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim().replace(/\/$/, ""))
  .filter(Boolean);
const ORIGIN = ORIGINS[0];
const prod = process.env.NODE_ENV === "production";
const cookie = {
  httpOnly: true,
  secure: prod,
  sameSite: prod ? ("none" as const) : ("lax" as const),
  path: "/api/auth",
};
const DAYS = 14 * 86_400_000;
const hash = (t: string) => createHash("sha256").update(t).digest("hex");
export const verify = (t: string) =>
  jwt.verify(t, SECRET, { algorithms: ["HS256"] }) as {
    sub: string;
    email: string;
    role: Role;
    branch?: string;
  };
export const auth: RequestHandler = async (req, res, next) => {
  try {
    let user;
    try {
      user = verify(req.headers.authorization?.slice(7) ?? "");
    } catch {
      return void res.status(401).json({ error: "Sign in again" });
    }
    const access = await loadAccess(user.sub);
    if (!access)
      return void res
        .status(401)
        .json({ error: "This account has been turned off" });
    res.locals.user = { ...user, ...access };
    next();
  } catch (e) {
    next(e);
  }
};
export const optionalAuth: RequestHandler = (req, res, next) =>
  req.headers.authorization ? auth(req, res, next) : next();
export const staff: RequestHandler = (_req, res, next) =>
  res.locals.user.role === "customer"
    ? void res.status(403).json({ error: "Not allowed" })
    : next();

async function start(
  res: Response,
  u: {
    _id: unknown;
    name?: string | null;
    email: string;
    role: string;
    branchId?: unknown;
  },
) {
  const branch = u.branchId ? String(u.branchId) : undefined;
  const refresh = randomBytes(32).toString("hex");
  await Session.create({
    tokenHash: hash(refresh),
    userId: String(u._id),
    expiresAt: new Date(Date.now() + DAYS),
  });
  const restaurantName = u.branchId
    ? (
        await Restaurant.findById(
          (await Branch.findById(u.branchId))?.restaurantId,
        )
      )?.name
    : undefined;
  res.cookie("refresh", refresh, { ...cookie, maxAge: DAYS });
  res.json({
    token: jwt.sign(
      { sub: String(u._id), email: u.email, role: u.role, branch },
      SECRET,
      { expiresIn: "15m" },
    ),
    user: {
      name: u.name,
      email: u.email,
      role: u.role,
      branch,
      restaurantName,
    },
  });
}
const wrap =
  (fn: RequestHandler): RequestHandler =>
  (req, res, next) =>
    Promise.resolve(fn(req, res, next)).catch(next);
const sameOrigin: RequestHandler = (req, res, next) => {
  const origin = req.headers.origin?.replace(/\/$/, "");
  return !origin || ORIGINS.includes(origin)
    ? next()
    : void res.status(403).json({ error: "Not allowed" });
};
const old = (header = "") =>
  /(?:^|;\s*)refresh=([a-f\d]{64})/.exec(header)?.[1] ?? "";
const limit = rateLimit({ windowMs: 15 * 60_000, limit: 10 });
const email = z.string().trim().toLowerCase().email();

export const authRouter = Router();
authRouter.post(
  "/register",
  limit,
  wrap(async (req, res) => {
    const b = z
      .object({
        name: z.string().trim().min(2).max(80),
        email,
        password: z.string().min(8).max(72),
      })
      .parse(req.body);
    if (await User.exists({ email: b.email }))
      return void res
        .status(409)
        .json({ error: "That email already has an account" });
    await start(
      res,
      await User.create({
        name: b.name,
        email: b.email,
        role: "customer",
        passwordHash: await bcrypt.hash(b.password, 12),
      }),
    );
  }),
);
authRouter.post(
  "/login",
  limit,
  wrap(async (req, res) => {
    const b = z.object({ email, password: z.string().max(72) }).parse(req.body);
    const u = await User.findOne({ email: b.email });
    if (
      !u ||
      u.active === false ||
      !(await bcrypt.compare(b.password, u.passwordHash))
    )
      return void res.status(401).json({ error: "Wrong email or password" });
    await start(res, u);
  }),
);
authRouter.post(
  "/refresh",
  sameOrigin,
  wrap(async (req, res) => {
    const s = await Session.findOneAndDelete({
      tokenHash: hash(old(req.headers.cookie)),
      expiresAt: { $gt: new Date() },
    });
    const u = s && (await User.findById(s.userId));
    if (!u || u.active === false)
      return void res.status(401).json({ error: "Sign in again" });
    await start(res, u);
  }),
);
authRouter.post(
  "/logout",
  sameOrigin,
  wrap(async (req, res) => {
    await Session.deleteOne({ tokenHash: hash(old(req.headers.cookie)) });
    res.clearCookie("refresh", cookie).json({ ok: true });
  }),
);
authRouter.post(
  "/forgot-password",
  limit,
  wrap(async (req, res) => {
    const u = await User.findOne({ email: email.parse(req.body.email) });
    if (u) {
      const token = randomBytes(32).toString("hex"),
        link = `${ORIGIN}/reset#${token}`;
      await User.updateOne(
        { _id: u._id },
        {
          resetHash: hash(token),
          resetExpires: new Date(Date.now() + 30 * 60_000),
        },
      );
      if (!prod && !process.env.SMTP_URL)
        console.log("Password reset link:", link);
      sendMail(
        u.email,
        "Reset your password",
        `Open this link within 30 minutes: ${link}`,
      ).catch(console.error);
    }
    res.json({ ok: true }); // Same answer whether or not the account exists.
  }),
);
authRouter.post(
  "/reset-password",
  limit,
  wrap(async (req, res) => {
    const b = z
      .object({
        token: z.string().regex(/^[a-f\d]{64}$/),
        password: z.string().min(10).max(72),
      })
      .parse(req.body);
    const u = await User.findOneAndUpdate(
      { resetHash: hash(b.token), resetExpires: { $gt: new Date() } },
      {
        $set: { passwordHash: await bcrypt.hash(b.password, 12) },
        $unset: { resetHash: 1, resetExpires: 1 },
      },
    );
    if (!u)
      return void res
        .status(400)
        .json({ error: "That link has expired. Request a new one." });
    await Session.deleteMany({ userId: u._id });
    res.json({ ok: true });
  }),
);
