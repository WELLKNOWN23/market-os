
import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware";

import {
  listSales,
  createSale,
  listProducts,
  createProduct,
  listCustomers,
  createCustomer,
  listExpenses,
  createExpense,
} from "../controllers/business.controller";

const router = Router();

router.use(authenticate);

router.get("/sales", listSales);
router.post("/sales", createSale);

router.get("/products", listProducts);
router.post("/products", createProduct);

router.get("/customers", listCustomers);
router.post("/customers", createCustomer);

router.get("/expenses", listExpenses);
router.post("/expenses", createExpense);

export default router;
