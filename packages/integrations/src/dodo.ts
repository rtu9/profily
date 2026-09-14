import type DodoPayments from "dodopayments";
import type { CheckoutSessionRequest, Product, Refund } from "dodopayments/resources";

import type {
  CreateCheckoutInput,
  CreateDiscountInput,
  CreateProductInput,
  CreateRefundInput,
  DodoIntegration,
} from "./types";

export function createDodoIntegration(client: DodoPayments): DodoIntegration {
  return {
    async checkout(input: CreateCheckoutInput) {
      const result = await client.checkoutSessions.create({
        customer: {
          email: input.customerEmail,
          name: input.customerName ?? null,
        },
        product_cart: input.items.map((item) => ({
          product_id: item.productId,
          quantity: item.quantity,
          name: item.name ?? null,
          description: item.description ?? null,
        })),
      } as CheckoutSessionRequest);

      return {
        sessionId: result.session_id,
        checkoutUrl: result.checkout_url ?? "",
      };
    },

    async createProduct(input: CreateProductInput) {
      const result: Product = await client.products.create({
        name: input.name,
        description: input.description ?? null,
        price: input.price,
        currency: input.currency,
        metadata: input.metadata ?? {},
      });

      return {
        productId: result.product_id,
      };
    },

    async createDiscount(input: CreateDiscountInput) {
      await client.discounts.create({
        code: input.code,
        type: input.type,
        amount: input.amount,
        metadata: input.metadata ?? {},
      });

      return {
        code: input.code,
      };
    },

    async createRefund(input: CreateRefundInput) {
      const result: Refund = await client.refunds.create({
        payment_id: input.paymentId,
        amount: input.amountMinor,
        metadata: input.metadata ?? {},
      });

      return {
        refundId: result.refund_id,
        amountMinor: result.amountMinor ?? null,
      };
    },

    async listProducts() {
      const result = await client.products.list();

      return result.items.map((item) => ({
        id: item.product_id,
        name: item.name ?? null,
        description: item.description ?? null,
      }));
    },
  };
}
