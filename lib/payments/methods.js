/** Manual JazzCash Send Money + TID (checkout prepaid method). */
export const MANUAL_WALLET_METHODS = new Set(["jazzcash"]);

export function isManualWalletPayment(method) {
  return method === "jazzcash";
}

/** Cash on Delivery is offered in Karachi only; other cities pay online. */
export function isCodCity(city) {
  return String(city || "").trim().toLowerCase() === "karachi";
}

export const COD_CITY_MESSAGE =
  "Cash on Delivery is available in Karachi only. Please pay online.";

/** Customer-facing payment label. */
export function paymentMethodLabel(method) {
  if (method === "cod") return "Cash on Delivery";
  if (method === "jazzcash") return "JazzCash (Send Money)";
  return method || "—";
}
