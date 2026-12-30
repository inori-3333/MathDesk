import React, { forwardRef } from "react";
import { Select as SemiSelect } from "@douyinfe/semi-ui";

// Keep the same tap-to-toggle behavior across filters and editable selects.
export const Select = forwardRef(function Select(props, ref) {
  return <SemiSelect clickToHide {...props} ref={ref} />;
});
