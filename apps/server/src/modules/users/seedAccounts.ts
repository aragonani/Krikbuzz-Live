import { roles, signupSchema } from "@krikbuzz/shared";
import bcrypt from "bcryptjs";
import { User } from "./user.model";

export async function seedAccounts(fanPassword?: string, adminPassword?: string) {
  if (fanPassword === adminPassword) throw new Error("Use separate test passwords");
  const accounts = roles.map((role) => ({
    role,
    ...signupSchema.parse({
      name: role === "fan" ? "Demo Fan" : "Demo Admin",
      email: role + "@krikbuzz.test",
      password: role === "fan" ? fanPassword : adminPassword,
    }),
  }));
  for (const { email, name, password, role } of accounts) {
    // Including the role in the filter makes a conflicting account fail the unique email index.
    await User.updateOne(
      { email, role },
      {
        $setOnInsert: { name, passwordHash: await bcrypt.hash(password, 12) },
      },
      { upsert: true },
    );
  }
}
