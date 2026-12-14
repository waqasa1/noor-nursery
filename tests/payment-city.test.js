import { describe, it, expect } from "vitest";
import { checkoutSchema } from "@/lib/validation/checkout";

const order = (city, paymentMethod) => ({
  items: [{ productId: "p1", variantId: "v1", quantity: 1 }],
  customer: { name: "Test Buyer", email: "buyer@example.com", phone: "03001234567" },
  shippingAddress: {
    fullName: "Test Buyer",
    email: "buyer@example.com",
    phone: "03001234567",
    addressLine1: "House 1, Street 2",
    area: "Block 3",
    city,
    province: "Sindh",
  },
  paymentMethod,
  agreeToTerms: true,
});

describe("payment method by city", () => {
  it("allows COD and online payment in Karachi", () => {
    expect(checkoutSchema.safeParse(order("Karachi", "cod")).success).toBe(true);
    expect(checkoutSchema.safeParse(order(" karachi ", "cod")).success).toBe(true);
    expect(checkoutSchema.safeParse(order("Karachi", "jazzcash")).success).toBe(true);
  });

  it("allows only online payment elsewhere", () => {
    expect(checkoutSchema.safeParse(order("Lahore", "cod")).success).toBe(false);
    expect(checkoutSchema.safeParse(order("Lahore", "jazzcash")).success).toBe(true);
  });
});
