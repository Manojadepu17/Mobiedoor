import { Children, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AuthStatusUnavailable } from "./auth-status";

describe("unavailable account status", () => {
  it("offers a user-triggered retry and disables it while a request is active", () => {
    const onRetry = vi.fn();
    const element = AuthStatusUnavailable({ isRetrying: false, onRetry });
    const button = Children.toArray(element.props.children)[1] as ReactElement<{
      onClick: () => void;
      disabled: boolean;
    }>;

    expect(renderToStaticMarkup(element)).toContain("Try again");
    expect(button.props.disabled).toBe(false);
    button.props.onClick();
    expect(onRetry).toHaveBeenCalledOnce();

    const retrying = renderToStaticMarkup(AuthStatusUnavailable({ isRetrying: true, onRetry }));
    expect(retrying).toContain("Checking...");
    expect(retrying).toContain('disabled=""');
  });
});
