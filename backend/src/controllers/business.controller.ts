
import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";

async function getBusinessId(userId: string) {
  const membership = await prisma.businessMember.findFirst({
    where: { userId },
    select: { businessId: true },
  });

  return membership?.businessId ?? null;
}

function getUserId(req: Request, res: Response) {
  const userId = req.auth?.userId;

  if (!userId) {
    res.status(401).json({
      success: false,
      message: "Authentication required.",
    });
    return null;
  }

  if (req.auth?.role !== "USER") {
    res.status(403).json({
      success: false,
      message: "Business access only.",
    });
    return null;
  }

  return userId;
}

async function requireBusiness(req: Request, res: Response) {
  const userId = getUserId(req, res);
  if (!userId) return null;

  const businessId = await getBusinessId(userId);

  if (!businessId) {
    res.status(403).json({
      success: false,
      message: "No business membership found.",
    });
    return null;
  }

  return businessId;
}

// SALES VALIDATION

const saleSchema = z.object({
  items: z.array(
    z.object({
      productId: z.string().uuid(),
      quantity: z.number().int().positive().max(1000000),
    })
  ).min(1).max(100),

  customer: z.string().trim().max(200).optional(),
});

// OTHER VALIDATION

const productSchema = z.object({
  name: z.string().trim().min(1).max(200),
  category: z.string().trim().min(1).max(100),
  price: z.number().finite().min(0),
  stock: z.number().int().min(0),
});

const customerSchema = z.object({
  name: z.string().trim().min(1).max(200),
  phone: z.string().trim().min(1).max(40),
  debt: z.number().finite().min(0).default(0),
});

const expenseSchema = z.object({
  description: z.string().trim().min(1).max(300),
  category: z.string().trim().min(1).max(100).default("Other"),
  amount: z.number().finite().positive(),
});

// CUSTOM SALE ERRORS

class SaleError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "SaleError";
    this.status = status;
  }
}

// LIST SALES

export async function listSales(req: Request, res: Response) {
  try {
    const businessId = await requireBusiness(req, res);
    if (!businessId) return;

    const sales = await prisma.sale.findMany({
      where: { businessId },
      include: {
        items: true,
      },
      orderBy: { createdAt: "desc" },
    });

    return res.json({
      success: true,
      sales,
    });
  } catch (error) {
    console.error("List sales error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to load sales.",
    });
  }
}

// CREATE MULTI-ITEM SALE

export async function createSale(req: Request, res: Response) {
  try {
    const businessId = await requireBusiness(req, res);
    if (!businessId) return;

    const parsed = saleSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid sale details. Select at least one valid product and quantity.",
      });
    }

    const customer = parsed.data.customer || "Walk-in customer";

    // Combine duplicate products into one quantity.
    const quantityMap = new Map<string, number>();

    for (const item of parsed.data.items) {
      const currentQuantity = quantityMap.get(item.productId) ?? 0;
      const newQuantity = currentQuantity + item.quantity;

      if (!Number.isSafeInteger(newQuantity)) {
        return res.status(400).json({
          success: false,
          message: "Product quantity is too large.",
        });
      }

      quantityMap.set(item.productId, newQuantity);
    }

    const requestedItems = Array.from(
      quantityMap.entries()
    ).map(([productId, quantity]) => ({
      productId,
      quantity,
    }));

    // All inventory updates and sale creation happen
    // inside one transaction.
    const sale = await prisma.$transaction(async (tx) => {
      const productIds = requestedItems.map(
        (item) => item.productId
      );

      const products = await tx.product.findMany({
        where: {
          businessId,
          id: {
            in: productIds,
          },
        },
      });

      if (products.length !== productIds.length) {
        throw new SaleError(
          "One or more selected products could not be found in your inventory.",
          404
        );
      }

      const productMap = new Map(
        products.map((product) => [product.id, product])
      );

      const saleItems = requestedItems.map((item) => {
        const product = productMap.get(item.productId);

        if (!product) {
          throw new SaleError(
            "A selected product could not be found.",
            404
          );
        }

        // Convert prices into integer kobo to avoid
        // floating-point calculation errors.
        const unitPriceKobo = Math.round(
          Number(product.price) * 100
        );

        const lineTotalKobo =
          unitPriceKobo * item.quantity;

        if (
          !Number.isSafeInteger(unitPriceKobo) ||
          !Number.isSafeInteger(lineTotalKobo)
        ) {
          throw new SaleError(
            "The sale amount is too large.",
            400
          );
        }

        return {
          productId: product.id,
          productName: product.name,
          quantity: item.quantity,
          unitPriceKobo,
          lineTotalKobo,
        };
      });

      const totalKobo = saleItems.reduce(
        (total, item) => total + item.lineTotalKobo,
        0
      );

      if (!Number.isSafeInteger(totalKobo)) {
        throw new SaleError(
          "The total sale amount is too large.",
          400
        );
      }

      // Deduct stock only when sufficient stock exists.
      // updateMany makes the stock check and deduction
      // one atomic database operation.
      for (const item of saleItems) {
        const stockUpdate = await tx.product.updateMany({
          where: {
            id: item.productId,
            businessId,
            stock: {
              gte: item.quantity,
            },
          },
          data: {
            stock: {
              decrement: item.quantity,
            },
          },
        });

        if (stockUpdate.count !== 1) {
          throw new SaleError(
            `Insufficient stock for ${item.productName}. Please check your inventory.`,
            409
          );
        }
      }

      // Create the sale and all its item records together.
      return tx.sale.create({
        data: {
          businessId,
          customer,

          // Preserve the old product field for compatibility.
          product: saleItems
            .map(
              (item) =>
                `${item.productName} x ${item.quantity}`
            )
            .join(", "),

          amount: totalKobo / 100,

          items: {
            create: saleItems.map((item) => ({
              productId: item.productId,
              productName: item.productName,
              quantity: item.quantity,
              unitPrice: item.unitPriceKobo / 100,
              lineTotal: item.lineTotalKobo / 100,
            })),
          },
        },
        include: {
          items: true,
        },
      });
    });

    return res.status(201).json({
      success: true,
      message: "Sale completed successfully. Inventory updated.",
      sale,
    });
  } catch (error) {
    if (error instanceof SaleError) {
      return res.status(error.status).json({
        success: false,
        message: error.message,
      });
    }

    console.error("Create sale error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to save sale. No inventory changes were committed.",
    });
  }
}

// LIST PRODUCTS

export async function listProducts(req: Request, res: Response) {
  try {
    const businessId = await requireBusiness(req, res);
    if (!businessId) return;

    const products = await prisma.product.findMany({
      where: { businessId },
      orderBy: { createdAt: "desc" },
    });

    return res.json({
      success: true,
      products,
    });
  } catch (error) {
    console.error("List products error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to load products.",
    });
  }
}

// CREATE PRODUCT

export async function createProduct(req: Request, res: Response) {
  try {
    const businessId = await requireBusiness(req, res);
    if (!businessId) return;

    const parsed = productSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid product details.",
      });
    }

    const product = await prisma.product.create({
      data: {
        ...parsed.data,
        businessId,
      },
    });

    return res.status(201).json({
      success: true,
      product,
    });
  } catch (error) {
    console.error("Create product error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to save product.",
    });
  }
}

// LIST CUSTOMERS

export async function listCustomers(req: Request, res: Response) {
  try {
    const businessId = await requireBusiness(req, res);
    if (!businessId) return;

    const customers = await prisma.customer.findMany({
      where: { businessId },
      orderBy: { createdAt: "desc" },
    });

    return res.json({
      success: true,
      customers,
    });
  } catch (error) {
    console.error("List customers error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to load customers.",
    });
  }
}

// CREATE CUSTOMER

export async function createCustomer(req: Request, res: Response) {
  try {
    const businessId = await requireBusiness(req, res);
    if (!businessId) return;

    const parsed = customerSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid customer details.",
      });
    }

    const customer = await prisma.customer.create({
      data: {
        ...parsed.data,
        businessId,
      },
    });

    return res.status(201).json({
      success: true,
      customer,
    });
  } catch (error) {
    console.error("Create customer error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to save customer.",
    });
  }
}

// LIST EXPENSES

export async function listExpenses(req: Request, res: Response) {
  try {
    const businessId = await requireBusiness(req, res);
    if (!businessId) return;

    const expenses = await prisma.expense.findMany({
      where: { businessId },
      orderBy: { createdAt: "desc" },
    });

    return res.json({
      success: true,
      expenses,
    });
  } catch (error) {
    console.error("List expenses error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to load expenses.",
    });
  }
}

// CREATE EXPENSE

export async function createExpense(req: Request, res: Response) {
  try {
    const businessId = await requireBusiness(req, res);
    if (!businessId) return;

    const parsed = expenseSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid expense details.",
      });
    }

    const expense = await prisma.expense.create({
      data: {
        ...parsed.data,
        businessId,
      },
    });

    return res.status(201).json({
      success: true,
      expense,
    });
  } catch (error) {
    console.error("Create expense error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to save expense.",
    });
  }
}
