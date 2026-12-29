"use client";

import { useEffect, useState } from "react";
import AppError from "../app/error";

export default function Preview() {
  const [failure, setFailure] = useState<Error>();
  useEffect(() => {
    if (performance.getEntriesByType("navigation").some(entry => (entry as PerformanceNavigationTiming).type === "reload")) {
      window.location.replace("/app");
      return;
    }
    try {
      throw new Error("Local preview of messenger load failure");
    } catch (error) {
      if (error instanceof Error) setFailure(error);
    }
  }, []);
  return failure ? <AppError error={failure} /> : null;
}
