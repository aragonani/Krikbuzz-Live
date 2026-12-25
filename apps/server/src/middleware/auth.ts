import type { RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { isObjectIdOrHexString } from "mongoose";
import type { Role } from "@krikbuzz/shared";
import { publicUser, User } from "../modules/users/user.model";

function getSubject(header: string | undefined, secret: string) {
  const token = header?.match(/^Bearer +([^\s]+)$/i)?.[1];
  if (!token) return;
  try {
    const claims = jwt.verify(token, secret, { algorithms: ["HS256"] });
    if (typeof claims === "object" && claims.exp && isObjectIdOrHexString(claims.sub)) {
      return claims.sub;
    }
  } catch (error) {
    if (!(error instanceof jwt.JsonWebTokenError)) throw error;
  }
}

export function requireUser(secret: string, role?: Role): RequestHandler {
  return async (req, res, next) => {
    const subject = getSubject(req.get("authorization"), secret);
    const user = subject && (await User.findById(subject));
    if (!user) {
      res.set("WWW-Authenticate", "Bearer").status(401).json({ error: "Authentication required" });
      return;
    }
    if (role && user.role !== role) {
      res.status(403).json({ error: "Insufficient permissions" });
      return;
    }
    res.locals.user = publicUser(user);
    next();
  };
}
