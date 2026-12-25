import { Router, type Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import {
  loginSchema,
  signupSchema,
  sessionSeconds,
  type AuthResponse,
  type PublicUser,
} from "@krikbuzz/shared";
import { User, publicUser } from "../users/user.model";
import { requireUser } from "../../middleware/auth";

export function authRouter(secret: string) {
  const router = Router();

  function sendSession(res: Response<AuthResponse>, user: PublicUser) {
    const token = jwt.sign({}, secret, {
      subject: user.id,
      algorithm: "HS256",
      expiresIn: sessionSeconds,
    });
    res.set("Cache-Control", "no-store").json({ token, user });
  }

  router.post("/signup", async (req, res) => {
    const result = signupSchema.safeParse(req.body);
    if (!result.success) {
      res.status(400).json({
        error: "Enter a name, valid email and password of at least 8 characters (max 72 bytes).",
      });
      return;
    }
    const { email, name, password } = result.data;
    const passwordHash = await bcrypt.hash(password, 12);
    try {
      const user = await User.create({ email, name, passwordHash });
      sendSession(res.status(201), publicUser(user));
    } catch (error) {
      // Only the unique index can arbitrate two signups arriving together.
      if (!(error instanceof Error && "code" in error && error.code === 11000)) throw error;
      res.status(409).json({ error: "Email already registered" });
    }
  });

  router.post("/login", async (req, res) => {
    const result = loginSchema.safeParse(req.body);
    if (!result.success) {
      res.status(400).json({ error: "Enter a valid email and password." });
      return;
    }
    const { email, password } = result.data;
    const user = await User.findOne({ email }).select("+passwordHash");
    // Perform one bcrypt operation even when the address is unknown.
    const valid = user
      ? await bcrypt.compare(password, user.passwordHash)
      : await bcrypt.hash(password, 12).then(() => false);
    if (!user || !valid) {
      res.status(401).json({ error: "Invalid email or password" });
      return;
    }
    sendSession(res, publicUser(user));
  });

  router.get("/me", requireUser(secret), (_req, res) => {
    res.set("Cache-Control", "no-store").json({ user: res.locals.user });
  });
  return router;
}
