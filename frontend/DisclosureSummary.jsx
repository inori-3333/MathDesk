import React from "react";
import { IconChevronRight } from "@douyinfe/semi-icons";

// Keep native details semantics and keyboard activation; only replace the marker.
export function DisclosureSummary({ children }) {
  return <summary className="disclosure-summary">
    <span className="disclosure-label">{children}</span>
    <IconChevronRight className="disclosure-chevron" aria-hidden="true" />
  </summary>;
}
