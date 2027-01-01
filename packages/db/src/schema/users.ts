import {
  boolean,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { organizations } from "./organizations.ts";

export const userStatus = pgEnum("user_status", ["invited", "active", "disabled"]);
export const orgMemberRole = pgEnum("org_member_role", ["org_admin", "org_agent"]);

/** Auth.js user. Sign-in is invite-only. */
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey(),
    email: text("email").notNull(),
    name: text("name"),
    status: userStatus("status").notNull().default("invited"),
    /** Read-only sessions can call GET/HEAD routes only; mutations return 403. */
    readOnly: boolean("read_only").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [uniqueIndex("users_email_uq").on(table.email)],
);

export const orgMembers = pgTable(
  "org_members",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id),
    role: orgMemberRole("role").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("org_members_user_org_uq").on(table.userId, table.orgId),
    index("org_members_org_idx").on(table.orgId),
  ],
);
