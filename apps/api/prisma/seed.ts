import { PrismaClient, user_role, user_tenant_role } from "@prisma/client";
import bcrypt from "bcryptjs";

const db = new PrismaClient();

async function main() {
  // Set trial to expire 30 days from now
  const trialEndsAt = new Date();
  trialEndsAt.setDate(trialEndsAt.getDate() + 30);

  const t = await db.tenants.upsert({
    where: { id: "demo-tenant" },
    update: {
      subscription_tier: "starter",
      subscription_status: "trial",
      trial_ends_at: trialEndsAt,
    },
    create: {
      id: "demo-tenant",
      name: "Demo Tenant",
      subscription_tier: "starter",
      subscription_status: "trial",
      trial_ends_at: trialEndsAt,
    },
  });

  const hashedPassword = await bcrypt.hash("password123", 10);

  const user = await db.users.upsert({
    where: { email: "owner@demo.local" },
    update: {},
    create: {
      id: "usr-demo-owner",
      email: "owner@demo.local",
      password_hash: hashedPassword,
      role: user_role.ADMIN,
      first_name: "Demo",
      last_name: "Owner",
      email_verified: true,
      updated_at: new Date(),
    },
  });

  // Link user to tenant
  await db.user_tenants.upsert({
    where: {
      user_id_tenant_id: {
        user_id: user.id,
        tenant_id: t.id,
      },
    },
    update: {},
    create: {
      id: "ut-demo-owner",
      user_id: user.id,
      tenant_id: t.id,
      role: user_tenant_role.OWNER,
      updated_at: new Date(),
    },
  });

  // Use idempotent upserts keyed by the unique [tenant_id, sku] constraint.
  await Promise.all([
    db.inventory_items.upsert({
      where: { tenant_id_sku: { tenant_id: t.id, sku: "SKU-001" } },
      update: { name: "Organic Apples", price_cents: 299, stock: 50 },
      create: {
        id: "item-sku-001",
        tenant_id: t.id,
        sku: "SKU-001",
        name: "Organic Apples",
        title: "Organic Apples",
        brand: "Fresh Farms",
        price_cents: 299,
        price: 2.99,
        currency: "USD",
        stock: 50,
        availability: "in_stock",
        updated_at: new Date(),
      },
    }),
    db.inventory_items.upsert({
      where: { tenant_id_sku: { tenant_id: t.id, sku: "SKU-002" } },
      update: { name: "Whole Milk 1L", price_cents: 349, stock: 40 },
      create: {
        id: "item-sku-002",
        tenant_id: t.id,
        sku: "SKU-002",
        name: "Whole Milk 1L",
        title: "Whole Milk 1L",
        brand: "Dairy Fresh",
        price_cents: 349,
        price: 3.49,
        currency: "USD",
        stock: 40,
        availability: "in_stock",
        updated_at: new Date(),
      },
    }),
  ]);
}

main().finally(() => db.$disconnect());
