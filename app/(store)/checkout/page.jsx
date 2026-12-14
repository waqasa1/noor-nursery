"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CatalogImage } from "@/components/catalog/CatalogImage";
import { useCartStore } from "@/store/cart";
import { formatPKR } from "@/lib/utils/currency";
import { Truck, AlertCircle } from "lucide-react";
import { OTHER_CITY_VALUE } from "@/lib/delivery-defaults";
import {
  mapCheckoutFieldErrors,
  toCheckoutCartItem,
  validateCheckoutForm,
} from "@/lib/validation/checkout";
import { isCodCity } from "@/lib/payments/methods";
import { cartLineKey, isBundleLine } from "@/lib/cart/line-key";
import {
  CheckoutCitySelect,
  resolveCheckoutCity,
} from "@/components/store/CheckoutCitySelect";

const COD_FALLBACK = [
  {
    id: "cod",
    labelEn: "Cash on Delivery",
    labelUr: "کیش آن ڈیلیوری",
  },
];

const CONTACT_FIELDS = [
  { id: "name", label: "Full Name", type: "text" },
  { id: "email", label: "Email Address", type: "email" },
  { id: "phone", label: "Phone / WhatsApp", type: "tel", placeholder: "03492849062" },
];

const ADDRESS_FIELDS = [
  { id: "addressLine1", label: "Address Line 1", span: 2 },
  { id: "addressLine2", label: "Address Line 2 (Optional)", span: 2 },
  { id: "area", label: "Area / Colony" },
  { id: "province", label: "Province" },
  { id: "postalCode", label: "Postal Code" },
];

function parseSubmitError(data) {
  if (Array.isArray(data.errors)) return data.errors[0];
  if (typeof data.errors === "string") return data.errors;
  return data.message || "Unable to place order. Please try again.";
}

function FieldError({ message }) {
  if (!message) return null;
  return <p className="mt-1.5 text-xs text-destructive">{message}</p>;
}

function inputClass(hasError) {
  return `mt-2 w-full rounded-2xl border bg-surface-low px-4 py-3 text-sm outline-none transition focus:ring-1 ${
    hasError
      ? "border-destructive focus:border-destructive focus:ring-destructive/30"
      : "focus:border-secondary focus:ring-secondary"
  }`;
}

export default function CheckoutPage() {
  const [isMounted, setIsMounted] = useState(false);
  const { items, getSubtotal, clearCart } = useCartStore();
  const [paymentMethods, setPaymentMethods] = useState(COD_FALLBACK);
  const [deliveryCities, setDeliveryCities] = useState([]);
  const [defaultDeliveryFee, setDefaultDeliveryFee] = useState(250);
  const [freeThreshold, setFreeThreshold] = useState(2500);
  const [cityKey, setCityKey] = useState("lahore");
  const [otherCity, setOtherCity] = useState("");
  const [validatedItems, setValidatedItems] = useState([]);
  const [cartValid, setCartValid] = useState(true);
  const [cartErrors, setCartErrors] = useState([]);
  const [totals, setTotals] = useState({ subtotal: 0, deliveryFee: 0, discount: 0, total: 0 });
  const [promoCode, setPromoCode] = useState("");
  const [appliedPromo, setAppliedPromo] = useState(null);
  const [promoError, setPromoError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  /** Keeps checkout UI from flashing "empty cart" after clearCart + before navigation */
  const [orderRedirect, setOrderRedirect] = useState(null);
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    fullName: "",
    addressLine1: "",
    addressLine2: "",
    area: "",
    city: "Lahore",
    province: "Punjab",
    postalCode: "",
    deliveryInstructions: "",
    paymentMethod: "cod",
    customerNote: "",
    agreeToTerms: false,
  });

  useEffect(() => {
    setIsMounted(true);
    fetch("/api/checkout")
      .then((r) => r.json())
      .then((data) => {
        const methods = data.paymentMethods?.length ? data.paymentMethods : COD_FALLBACK;
        setPaymentMethods(methods);
        const defaultMethod = methods.find((m) => m.id === "cod")?.id || methods[0]?.id || "cod";

        const cities = Array.isArray(data.delivery?.cities) ? data.delivery.cities : [];
        setDeliveryCities(cities);
        if (typeof data.delivery?.defaultFee === "number") {
          setDefaultDeliveryFee(data.delivery.defaultFee);
        }
        if (typeof data.delivery?.freeThreshold === "number") {
          setFreeThreshold(data.delivery.freeThreshold);
        }

        const preferred =
          cities.find((c) => c.value === "lahore")?.value || cities[0]?.value || OTHER_CITY_VALUE;
        const cityLabel = resolveCheckoutCity(preferred, "", cities) || "Lahore";
        setCityKey(preferred);
        setForm((f) => ({ ...f, paymentMethod: defaultMethod, city: cityLabel }));
      })
      .catch(() => {
        setPaymentMethods(COD_FALLBACK);
        setForm((f) => ({ ...f, paymentMethod: "cod" }));
      });
  }, []);

  useEffect(() => {
    if (!isMounted || items.length === 0 || orderRedirect) return;
    fetch("/api/cart/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: items.map(toCheckoutCartItem),
        city: form.city,
        promoCode: appliedPromo || undefined,
      }),
    })
      .then((r) => r.json())
      .then((data) => {
        if (data.items) setValidatedItems(data.items);
        if (data.totals) setTotals(data.totals);
        setCartValid(data.valid !== false);
        setCartErrors(data.errors || []);
      });
  }, [items, form.city, appliedPromo, isMounted, orderRedirect]);

  const applyPromo = async () => {
    setPromoError("");
    const res = await fetch("/api/cart/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: items.map(toCheckoutCartItem),
        city: form.city,
        promoCode,
      }),
    });
    const data = await res.json();
    if (data.promo?.error) {
      setPromoError(data.promo.error);
      setAppliedPromo(null);
      return;
    }
    if (data.promo?.code) {
      setAppliedPromo(data.promo.code);
      setPromoError("");
    }
  };

  const codAllowed = isCodCity(form.city);
  const cityMethods = paymentMethods.filter((m) => m.id !== "cod" || codAllowed);
  const selectedMethod = cityMethods.some((m) => m.id === form.paymentMethod)
    ? form.paymentMethod
    : cityMethods[0]?.id || "";

  const update = (field, value) => {
    setForm((f) => ({ ...f, [field]: value }));
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
    setSubmitError("");
  };

  const handleCityKeyChange = (nextKey) => {
    setCityKey(nextKey);
    const city = resolveCheckoutCity(nextKey, otherCity, deliveryCities);
    update("city", city);
  };

  const handleOtherCityChange = (value) => {
    setOtherCity(value);
    update("city", value.trim());
  };

  const scrollToFirstError = (errors) => {
    const firstField = Object.keys(errors)[0];
    if (!firstField) return;
    const el = document.getElementById(firstField === "agreeToTerms" ? "agreeToTerms" : firstField);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    el?.focus?.();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setFieldErrors({});
    setSubmitError("");

    const resolvedCity = resolveCheckoutCity(cityKey, otherCity, deliveryCities);
    if (cityKey === OTHER_CITY_VALUE && resolvedCity.length < 2) {
      const errors = { city: "Enter your city name" };
      setFieldErrors(errors);
      scrollToFirstError(errors);
      return;
    }
    const formForSubmit = { ...form, city: resolvedCity, paymentMethod: selectedMethod };
    if (form.city !== resolvedCity) {
      setForm((f) => ({ ...f, city: resolvedCity }));
    }

    if (!cartValid) {
      setSubmitError(
        cartErrors[0] || "Your cart has invalid items. Remove them and add products from the shop."
      );
      return;
    }

    const validation = validateCheckoutForm(formForSubmit, items, appliedPromo);
    if (!validation.valid) {
      setFieldErrors(validation.fieldErrors);
      scrollToFirstError(validation.fieldErrors);
      return;
    }

    setSubmitting(true);

    const res = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(validation.payload),
    });

    const data = await res.json();
    setSubmitting(false);

    if (!data.success) {
      if (data.errors && typeof data.errors === "object" && !Array.isArray(data.errors)) {
        const mapped = mapCheckoutFieldErrors(data.errors);
        if (Object.keys(mapped).length > 0) {
          setFieldErrors(mapped);
          scrollToFirstError(mapped);
          return;
        }
      }
      setSubmitError(parseSubmitError(data));
      return;
    }

    if (data.payment?.formAction && data.payment?.formParams) {
      const formEl = document.createElement("form");
      formEl.method = "POST";
      formEl.action = data.payment.formAction;
      formEl.acceptCharset = "UTF-8";
      Object.entries(data.payment.formParams).forEach(([k, v]) => {
        if (v === undefined || v === null) return;
        const input = document.createElement("input");
        input.type = "hidden";
        input.name = k;
        input.value = String(v);
        formEl.appendChild(input);
      });
      document.body.appendChild(formEl);
      setOrderRedirect({ url: data.payment.formAction, orderNumber: data.order?.orderNumber });
      clearCart();
      formEl.submit();
      return;
    }

    const token = data.order?.accessToken;
    const fallback = token
      ? `/order-success/${data.order.orderNumber}?t=${encodeURIComponent(token)}`
      : data.order?.orderNumber
        ? `/order-success/${data.order.orderNumber}`
        : "/track-order";
    const nextUrl = data.payment?.redirectUrl || fallback;
    setOrderRedirect({ url: nextUrl, orderNumber: data.order?.orderNumber });
    clearCart();
    // Hard navigation avoids a React re-render of the empty-cart checkout screen
    window.location.assign(nextUrl);
  };

  const displayItems = isMounted ? items : [];
  const jazzcashMethod = paymentMethods.find((m) => m.id === "jazzcash");
  const jazzcashAccount = {
    accountTitle: jazzcashMethod?.accountTitle || "",
    accountNumber: jazzcashMethod?.accountNumber || "",
  };

  const subtotalDisplay = totals.subtotal || (isMounted ? getSubtotal() : 0);
  const shippingDisplay = useMemo(() => {
    if (subtotalDisplay >= freeThreshold) return 0;
    if (cityKey === OTHER_CITY_VALUE) return defaultDeliveryFee;
    const match = deliveryCities.find((c) => c.value === cityKey);
    return match != null ? Number(match.fee) || 0 : defaultDeliveryFee;
  }, [cityKey, deliveryCities, defaultDeliveryFee, freeThreshold, subtotalDisplay]);
  const discountDisplay = totals.discount || 0;
  const totalDisplay = Math.max(0, subtotalDisplay + shippingDisplay - discountDisplay);

  if (orderRedirect) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center">
        <div className="mx-auto mb-6 flex h-24 w-24 items-center justify-center rounded-full bg-leaf/20 text-leaf">
          <Truck className="h-12 w-12" />
        </div>
        <h2 className="font-display text-2xl font-bold text-primary">Order placed</h2>
        <p className="mt-2 text-muted-foreground">
          {orderRedirect.orderNumber
            ? `Order ${orderRedirect.orderNumber} — taking you to confirmation…`
            : "Taking you to your order confirmation…"}
        </p>
      </div>
    );
  }

  if (isMounted && displayItems.length === 0) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center">
          <div className="mx-auto mb-6 flex h-24 w-24 items-center justify-center rounded-full bg-surface-low text-muted-foreground">
            <Truck className="h-12 w-12" />
          </div>
          <h2 className="font-display text-2xl font-bold">Your cart is empty</h2>
          <p className="mt-2 text-muted-foreground">Add plants from the shop, then return here to checkout.</p>
          <Link href="/shop" className="mt-8 inline-block rounded-full bg-primary px-8 py-4 text-sm font-bold text-primary-foreground hover:bg-forest">
            Continue Shopping
          </Link>
        </div>
    );
  }

  if (!isMounted) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 lg:py-20 text-center">
          <div className="h-64 animate-pulse rounded-3xl bg-surface-low" />
        </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 lg:py-20">
        <div className="mb-10 text-center lg:text-left">
          <h1 className="font-display text-3xl font-bold tracking-tight text-primary sm:text-4xl">Secure Checkout</h1>
          <p className="text-urdu mt-2 text-lg text-secondary" dir="rtl" lang="ur">محفوظ چیک آؤٹ</p>
        </div>

        {!cartValid && cartErrors.length > 0 && (
          <div className="mb-6 rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
            <p className="font-semibold">Cart needs attention</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {cartErrors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
            <Link href="/shop" className="mt-3 inline-block font-semibold underline">Browse shop</Link>
          </div>
        )}

        <form noValidate onSubmit={handleSubmit} className="grid gap-10 lg:grid-cols-12">
          <div className="space-y-8 lg:col-span-7 xl:col-span-8">
            <section className="rounded-3xl border bg-card p-6 shadow-sm sm:p-8">
              <h2 className="font-display text-xl font-bold text-foreground">1. Contact Information</h2>
              <div className="mt-6 grid gap-5 sm:grid-cols-2">
                {CONTACT_FIELDS.map((f) => (
                  <div key={f.id} className={f.id === "name" ? "sm:col-span-2" : ""}>
                    <label htmlFor={f.id} className="block text-sm font-medium text-foreground">{f.label}</label>
                    <input
                      id={f.id}
                      type={f.type}
                      placeholder={f.placeholder}
                      value={form[f.id]}
                      onChange={(e) => update(f.id, e.target.value)}
                      aria-invalid={!!fieldErrors[f.id]}
                      aria-describedby={fieldErrors[f.id] ? `${f.id}-error` : undefined}
                      className={inputClass(!!fieldErrors[f.id])}
                    />
                    <FieldError message={fieldErrors[f.id]} />
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-3xl border bg-card p-6 shadow-sm sm:p-8">
              <h2 className="font-display text-xl font-bold text-foreground">2. Delivery Address</h2>
              <div className="mt-6 grid gap-5 sm:grid-cols-2">
                {ADDRESS_FIELDS.map((f) => (
                  <div key={f.id} className={f.span === 2 ? "sm:col-span-2" : ""}>
                    <label htmlFor={f.id} className="block text-sm font-medium text-foreground">{f.label}</label>
                    <input
                      id={f.id}
                      value={form[f.id]}
                      onChange={(e) => update(f.id, e.target.value)}
                      aria-invalid={!!fieldErrors[f.id]}
                      aria-describedby={fieldErrors[f.id] ? `${f.id}-error` : undefined}
                      className={inputClass(!!fieldErrors[f.id])}
                    />
                    <FieldError message={fieldErrors[f.id]} />
                  </div>
                ))}
                <CheckoutCitySelect
                  cities={deliveryCities}
                  cityKey={cityKey}
                  otherCity={otherCity}
                  onCityKeyChange={handleCityKeyChange}
                  onOtherCityChange={handleOtherCityChange}
                  error={fieldErrors.city}
                  inputClassName={inputClass(!!fieldErrors.city)}
                />
                <div className="sm:col-span-2">
                  <label htmlFor="deliveryInstructions" className="block text-sm font-medium text-foreground">Delivery Instructions (Optional)</label>
                  <textarea
                    id="deliveryInstructions"
                    rows={3}
                    value={form.deliveryInstructions}
                    onChange={(e) => update("deliveryInstructions", e.target.value)}
                    className={inputClass(!!fieldErrors.deliveryInstructions)}
                  />
                  <FieldError message={fieldErrors.deliveryInstructions} />
                </div>
              </div>
            </section>

            <section className="rounded-3xl border bg-card p-6 shadow-sm sm:p-8">
              <h2 className="font-display text-xl font-bold text-foreground">3. Payment Method</h2>
              <div className="mt-6 space-y-3" role="radiogroup" aria-label="Payment method">
                {cityMethods.map((m) => (
                  <label
                    key={m.id}
                    className={`flex cursor-pointer items-center gap-4 rounded-2xl border p-4 transition-all ${
                      selectedMethod === m.id ? "border-secondary bg-surface-low shadow-sm" : "hover:border-primary/30"
                    }`}
                  >
                    <div className={`flex h-5 w-5 items-center justify-center rounded-full border ${selectedMethod === m.id ? "border-secondary" : "border-muted-foreground"}`}>
                      {selectedMethod === m.id && <div className="h-2.5 w-2.5 rounded-full bg-secondary" />}
                    </div>
                    <input
                      type="radio"
                      name="paymentMethod"
                      value={m.id}
                      autoComplete="off"
                      checked={selectedMethod === m.id}
                      onChange={() => update("paymentMethod", m.id)}
                      className="hidden"
                    />
                    <div className="flex flex-1 items-center justify-between">
                      <span className="font-medium text-foreground">{m.labelEn}</span>
                      <span className="text-urdu text-sm text-secondary" dir="rtl" lang="ur">{m.labelUr}</span>
                    </div>
                  </label>
                ))}
              </div>
              {selectedMethod === "cod" && (
                <p className="mt-4 rounded-xl bg-surface-low p-4 text-sm text-muted-foreground">
                  Pay the courier in cash when your plants arrive. We may call or WhatsApp to confirm before dispatch.
                </p>
              )}
              {selectedMethod === "jazzcash" && (
                <div className="mt-4 rounded-2xl border border-secondary/40 bg-surface-low p-4 sm:p-5">
                  <p className="text-sm font-bold text-foreground">Send money first — we ship after verifying it</p>
                  <div className="mt-3 space-y-2 rounded-xl border bg-card p-4 text-sm">
                    <div className="flex justify-between gap-4">
                      <span className="text-muted-foreground">Account Title</span>
                      <span className="font-semibold text-foreground">{jazzcashAccount.accountTitle}</span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-muted-foreground">JazzCash Number</span>
                      <span className="font-mono font-semibold text-foreground">{jazzcashAccount.accountNumber}</span>
                    </div>
                    <div className="flex justify-between gap-4 border-t pt-2">
                      <span className="text-muted-foreground">Amount to send</span>
                      <span className="font-bold text-primary">{formatPKR(totalDisplay)}</span>
                    </div>
                  </div>
                  <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-xs leading-relaxed text-muted-foreground">
                    <li>Place your order below — nothing is charged on this page.</li>
                    <li>
                      Open JazzCash (app or <strong className="text-foreground">*786#</strong>) →{" "}
                      <strong className="text-foreground">Send Money</strong> → send the exact amount above to the
                      number shown.
                    </li>
                    <li>
                      Copy the <strong className="text-foreground">TID / TrxID</strong> from the confirmation SMS and
                      paste it on the order confirmation page.
                    </li>
                    <li>
                      We check the transfer in our JazzCash account, mark your order{" "}
                      <strong className="text-foreground">Payment received</strong> and ship it.
                    </li>
                  </ol>
                </div>
              )}
              {!codAllowed && (
                <p className="mt-4 text-sm text-muted-foreground">
                  {cityMethods.length > 0
                    ? "Cash on Delivery is available in Karachi only."
                    : "Online payment is currently unavailable for your city. Please contact us to place your order."}
                </p>
              )}
              <FieldError message={fieldErrors.paymentMethod} />
            </section>
          </div>

          <div className="lg:col-span-5 xl:col-span-4">
            <div className="sticky top-24 space-y-6">
              <div className="rounded-3xl border bg-card p-6 shadow-sm sm:p-8">
                <h2 className="font-display text-xl font-bold text-foreground">Order Summary</h2>

                <ul className="mt-6 space-y-4 border-b border-border pb-6">
                  {(validatedItems.length ? validatedItems : displayItems).map((item) => (
                    <li key={cartLineKey(item)} className="flex gap-4">
                      {item.image && (
                        <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-surface-low">
                          <CatalogImage
                            src={item.image}
                            alt={item.nameEn || ""}
                            className="rounded-xl object-cover"
                            sizes="64px"
                          />
                        </div>
                      )}
                      <div className="flex flex-1 flex-col justify-center">
                        <p className="text-sm font-semibold text-foreground">{item.nameEn}</p>
                        {isBundleLine(item) ? (
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            Bundle
                            {item.bundleContents?.length
                              ? ` · ${item.bundleContents.length} items`
                              : item.contents?.length
                                ? ` · ${item.contents.length} items`
                                : ""}
                          </p>
                        ) : item.sizeLabelEn ? (
                          <p className="mt-0.5 text-xs text-muted-foreground">{item.sizeLabelEn}</p>
                        ) : null}
                        <div className="mt-1 flex justify-between text-sm text-muted-foreground">
                          <span>Qty: {item.quantity}</span>
                          <span className="font-medium text-foreground">{formatPKR((item.unitPrice || 0) * item.quantity)}</span>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>

                <div className="mt-6 space-y-3">
                  <label className="block text-sm font-medium text-foreground">Promo Code (optional)</label>
                  <div className="flex gap-2">
                    <input
                      value={promoCode}
                      onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                      placeholder="Promo code"
                      className="flex-1 rounded-xl border bg-surface-low px-3 py-2 text-sm uppercase"
                    />
                    <button
                      type="button"
                      onClick={applyPromo}
                      className="rounded-xl bg-secondary px-4 py-2 text-sm font-bold text-secondary-foreground"
                    >
                      Apply
                    </button>
                  </div>
                  {appliedPromo && <p className="text-xs font-medium text-leaf">Code {appliedPromo} applied</p>}
                  {promoError && <p className="text-xs text-destructive">{promoError}</p>}
                </div>

                <div className="mt-6 space-y-3 text-sm">
                  <div className="flex justify-between text-muted-foreground">
                    <span>Subtotal</span>
                    <span className="font-medium text-foreground">{formatPKR(subtotalDisplay)}</span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>Shipping</span>
                    <span className="font-medium text-foreground">
                      {shippingDisplay === 0 ? "Free" : formatPKR(shippingDisplay)}
                    </span>
                  </div>
                  {discountDisplay > 0 && (
                    <div className="flex justify-between text-leaf">
                      <span>Discount</span>
                      <span className="font-medium">−{formatPKR(discountDisplay)}</span>
                    </div>
                  )}
                  <div className="flex justify-between pt-4 font-display text-xl font-bold text-primary">
                    <span>Total</span>
                    <span>{formatPKR(totalDisplay)}</span>
                  </div>
                </div>

                <div className="mt-8">
                  <label
                    className={`flex items-start gap-3 rounded-xl p-4 text-sm ${
                      fieldErrors.agreeToTerms ? "bg-destructive/10" : "bg-surface-low"
                    }`}
                  >
                    <input
                      id="agreeToTerms"
                      type="checkbox"
                      checked={form.agreeToTerms}
                      onChange={(e) => update("agreeToTerms", e.target.checked)}
                      aria-invalid={!!fieldErrors.agreeToTerms}
                      className="mt-0.5 rounded"
                    />
                    <span className="text-muted-foreground">
                      I agree to the <Link href="/terms" className="font-medium text-secondary hover:underline">Terms</Link> &amp; <Link href="/return-policy" className="font-medium text-secondary hover:underline">Return Policy</Link>.
                    </span>
                  </label>
                  <FieldError message={fieldErrors.agreeToTerms} />
                </div>

                {submitError && (
                  <div className="mt-6 flex items-start gap-2 rounded-xl bg-destructive/10 p-4 text-sm text-destructive">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <p>{submitError}</p>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || !cartValid || !selectedMethod}
                  aria-live="polite"
                  className="mt-6 w-full rounded-full bg-primary py-4 font-bold text-primary-foreground transition hover:bg-forest disabled:pointer-events-none disabled:opacity-70"
                >
                  {submitting
                    ? "Placing order…"
                    : selectedMethod === "cod"
                      ? "Place COD Order"
                      : "Place Order & Get JazzCash Details"}
                </button>
              </div>
            </div>
          </div>
        </form>
      </div>
  );
}
