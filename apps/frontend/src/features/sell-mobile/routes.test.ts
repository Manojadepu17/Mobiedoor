import { describe, expect, it } from "vitest";
import { matchPath } from "react-router-dom";
import { SELL_MOBILE_ADMIN_ROUTE, SELL_MOBILE_ROUTE } from "./routes";

describe("Sell Mobile route isolation", () => {
  it("matches the dedicated Sell Mobile path without claiming existing routes", () => {
    expect(matchPath({ path: SELL_MOBILE_ROUTE, end: true }, "/sell-mobile")).not.toBeNull();
    expect(matchPath({ path: SELL_MOBILE_ROUTE, end: true }, "/trade-in")).toBeNull();
    expect(matchPath({ path: SELL_MOBILE_ROUTE, end: true }, "/products")).toBeNull();
    expect(matchPath({ path: SELL_MOBILE_ROUTE, end: true }, "/")).toBeNull();
  });

  it("keeps the admin console under its own isolated route", () => {
    expect(matchPath({ path: SELL_MOBILE_ADMIN_ROUTE, end: true }, "/admin/sell-mobile")).not.toBeNull();
    expect(matchPath({ path: SELL_MOBILE_ADMIN_ROUTE, end: true }, "/admin")).toBeNull();
    expect(matchPath({ path: SELL_MOBILE_ADMIN_ROUTE, end: true }, "/admin/products")).toBeNull();
  });
});
