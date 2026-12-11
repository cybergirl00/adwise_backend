import { createClerkClient, verifyToken } from "@clerk/backend";
import { ADMIN_CLERK_IDS, CLERK_SECRET_KEY } from "../config/env.js";

const clerk = CLERK_SECRET_KEY ? createClerkClient({ secretKey: CLERK_SECRET_KEY }) : null;
const allowList = new Set((ADMIN_CLERK_IDS || "").split(",").map((id) => id.trim()).filter(Boolean));

/** Admin status per user, cached briefly so every request doesn't call Clerk. */
const cache = new Map();
const CACHE_MS = 60 * 1000;

async function isAdmin(clerkId) {
  if (allowList.has(clerkId)) return true;
  const hit = cache.get(clerkId);
  if (hit && hit.until > Date.now()) return hit.admin;
  const user = await clerk.users.getUser(clerkId);
  // Set in the Clerk Dashboard: Users → user → Metadata → Public: { "admin": true }
  const admin = user.publicMetadata?.admin === true;
  cache.set(clerkId, { admin, until: Date.now() + CACHE_MS });
  return admin;
}

/**
 * Lets the request through only for a signed-in Adwise admin.
 * The dashboard sends the user's Clerk session token as "Authorization: Bearer <token>".
 */
export const requireAdmin = async (req, res, next) => {
  try {
    if (!CLERK_SECRET_KEY) {
      return res.status(500).json({ message: "CLERK_SECRET_KEY is not set on the server" });
    }
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;
    if (!token) return res.status(401).json({ message: "Sign in required" });

    let payload;
    try {
      payload = await verifyToken(token, { secretKey: CLERK_SECRET_KEY });
    } catch {
      return res.status(401).json({ message: "Your session has expired. Sign in again." });
    }

    if (!(await isAdmin(payload.sub))) {
      return res.status(403).json({ message: "Admins only" });
    }
    req.adminId = payload.sub;
    next();
  } catch (error) {
    console.error("Admin check failed:", error);
    return res.status(500).json({ message: "Couldn't check admin access" });
  }
};
