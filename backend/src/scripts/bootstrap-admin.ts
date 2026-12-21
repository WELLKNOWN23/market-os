
import "dotenv/config";
import bcrypt from "bcryptjs";
import { prisma } from "../config/prisma";

async function bootstrapAdmin() {
  const fullName = process.env.BOOTSTRAP_ADMIN_NAME?.trim();
  const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;

  if (!fullName || !email || !password) {
    throw new Error(
      "Set BOOTSTRAP_ADMIN_NAME, BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD in your .env file."
    );
  }

  if (password.length < 12) {
    throw new Error("Admin password must contain at least 12 characters.");
  }

  const existingAdmin = await prisma.user.findFirst({
    where: { role: "DEVELOPER_ADMIN" },
  });

  if (existingAdmin) {
    throw new Error(
      "A Developer Admin already exists. Bootstrap is disabled."
    );
  }

  const existingUser = await prisma.user.findUnique({
    where: { email },
  });

  if (existingUser) {
    throw new Error(
      "This email already belongs to an account. Use another email."
    );
  }

  const passwordHash = await bcrypt.hash(password, 12);

  const admin = await prisma.user.create({
    data: {
      fullName,
      email,
      passwordHash,
      role: "DEVELOPER_ADMIN",
      isActive: true,
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      role: true,
    },
  });

  console.log("\nDeveloper Admin created successfully.");
  console.log("Name:", admin.fullName);
  console.log("Email:", admin.email);
  console.log("Role:", admin.role);
  console.log("\nRemove the temporary bootstrap variables from .env now.");
}

bootstrapAdmin()
  .catch((error) => {
    console.error("\nAdmin bootstrap failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
